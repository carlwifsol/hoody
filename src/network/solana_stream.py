"""Confirmed Pump.fun graduation monitor.

Research-only post-graduation collector:
- detects confirmed Pump.fun migrations;
- resolves supported PumpSwap/Raydium pools;
- records pool swaps from graduation through the first 32 seconds;
- captures subscription readiness and backfills the blind interval;
- keeps per-candidate collection-audit telemetry;
- emits full-universe research telemetry and CandidateObserver labels.

This module does not trigger execution.
"""

from __future__ import annotations

import asyncio
import json
import logging
import math
import os
import statistics
import time
import urllib.request
import urllib.parse
from typing import Any, Awaitable, Callable, Dict, List, Mapping, Optional, Sequence, Set

try:
    import requests
except ImportError:
    class RequestsShim:
        class HTTPError(Exception): pass
        class Response:
            def __init__(self, status_code: int, content: bytes):
                self.status_code = status_code
                self.content = content
                self.text = content.decode('utf-8', errors='ignore')
            def json(self): return json.loads(self.text)
            def raise_for_status(self):
                if self.status_code >= 400: raise RequestsShim.HTTPError(f"HTTP {self.status_code}")
        @staticmethod
        def get(url: str, headers: Optional[dict] = None, timeout: float = 12):
            req = urllib.request.Request(url, headers=headers or {})
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return RequestsShim.Response(resp.status, resp.read())
        @staticmethod
        def post(url: str, json: Optional[dict] = None, headers: Optional[dict] = None, timeout: float = 12):
            data = json.dumps(json).encode('utf-8') if json is not None else None
            req = urllib.request.Request(url, data=data, headers=headers or {'Content-Type': 'application/json'})
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return RequestsShim.Response(resp.status, resp.read())
    requests = RequestsShim()  # type: ignore

try:
    import websockets
except ImportError:
    websockets = None  # type: ignore

from src.research.candidate_observer import CandidateObserver


logger = logging.getLogger("solana_stream")

PUMP_FUN_PROGRAM_ID = "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P"
PUMP_MIGRATION_WRAPPER = "39azUYFWPz3VHgKCf3VChUwbpURdCHRxjWVowf5jUJjg"
PUMPSWAP_PROGRAM_ID = "pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA"
RAYDIUM_V4_PROGRAM_ID = "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8"
RAYDIUM_CPMM_PROGRAM_ID = "CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C"
WSOL_MINT = "So11111111111111111111111111111111111111112"

WINDOW_SECONDS = 32.0


def _as_ws(url: str) -> str:
    if url.startswith("https://"):
        return "wss://" + url[8:]
    if url.startswith("http://"):
        return "ws://" + url[7:]
    if url.startswith(("ws://", "wss://")):
        return url
    return "wss://" + url


def _as_http(url: str) -> str:
    if url.startswith("wss://"):
        return "https://" + url[6:]
    if url.startswith("ws://"):
        return "http://" + url[5:]
    if url.startswith(("http://", "https://")):
        return url
    return "https://" + url


def _pubkey(key: Any) -> str:
    return str(key.get("pubkey") or "") if isinstance(key, dict) else str(key or "")


def _finite_positive(value: Any) -> float:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return 0.0
    return number if math.isfinite(number) and number > 0.0 else 0.0


class PostGraduationTracker:
    def __init__(
        self,
        graduated_at: float,
        initial_quote_liquidity_sol: float = 0.0,
    ) -> None:
        self.graduated_at = float(graduated_at)
        self.initial_quote_liquidity_sol = float(initial_quote_liquidity_sol)
        self.ticks: List[Dict[str, Any]] = []

    def add_swap(
        self,
        timestamp: float,
        side: str,
        quote_sol: float,
        base_amount: float,
        wallet: str,
        signature: str,
        source: str,
    ) -> bool:
        quote_sol = _finite_positive(quote_sol)
        base_amount = _finite_positive(base_amount)

        if quote_sol <= 0.0 or base_amount <= 0.0:
            return False

        self.ticks.append(
            {
                "timestamp": float(timestamp),
                "side": str(side),
                "quote_sol": quote_sol,
                "base_amount": base_amount,
                "wallet": str(wallet or ""),
                "signature": str(signature or ""),
                "source": str(source),
                "price": quote_sol / base_amount,
            }
        )
        return True

    @property
    def timestamps(self) -> List[float]:
        return [
            float(tick["timestamp"])
            for tick in self.ticks
            if tick.get("timestamp") is not None
        ]

    @property
    def prices(self) -> List[float]:
        return [
            float(tick["price"])
            for tick in self.ticks
            if _finite_positive(tick.get("price")) > 0.0
        ]

    def aggregate(self) -> Dict[str, Any]:
        end = self.graduated_at + WINDOW_SECONDS
        ticks = [
            tick
            for tick in self.ticks
            if self.graduated_at <= float(tick["timestamp"]) <= end
        ]

        buys = [tick for tick in ticks if tick["side"] == "buy"]
        sells = [tick for tick in ticks if tick["side"] == "sell"]
        buy_values = [float(tick["quote_sol"]) for tick in buys]

        early_cutoff = self.graduated_at + (WINDOW_SECONDS / 2.0)
        early = sum(
            float(tick["quote_sol"])
            for tick in buys
            if float(tick["timestamp"]) <= early_cutoff
        )
        late = sum(
            float(tick["quote_sol"])
            for tick in buys
            if float(tick["timestamp"]) > early_cutoff
        )

        prices = [float(tick["price"]) for tick in ticks]
        initial_price = prices[0] if prices else 0.0
        current_price = prices[-1] if prices else 0.0
        peak_price = max(prices) if prices else 0.0

        wallet_count = len(
            {
                str(tick.get("wallet") or "")
                for tick in ticks
                if tick.get("wallet")
            }
        )

        return {
            "n_amm_swaps_post_grad": len(ticks),
            "n_buys_30s": len(buys),
            "buy_count": len(buys),
            "n_sells_30s": len(sells),
            "buy_sol_total_30s": sum(buy_values),
            "buy_sol_median_30s": (
                statistics.median(buy_values) if buy_values else 0.0
            ),
            "buy_sol_avg_30s": (
                sum(buy_values) / len(buy_values) if buy_values else 0.0
            ),
            "buy_sol_max_30s": max(buy_values) if buy_values else 0.0,
            "n_distinct_wallets_30s": wallet_count,
            "unique_wallets_count": wallet_count,
            "acceleration_ratio": (
                late / early if early > 0.0 else (late / 0.1 if late else 0.0)
            ),
            "current_price": current_price,
            "initial_price": initial_price,
            "price_change_pct": (
                ((current_price - initial_price) / initial_price) * 100.0
                if initial_price > 0.0
                else 0.0
            ),
            "is_dump": bool(
                peak_price > 0.0 and current_price < (peak_price * 0.70)
            ),
            "initial_pool_liquidity_sol": self.initial_quote_liquidity_sol,
            "total_recorded_ticks": len(ticks),
        }


class SolanaNetworkStream:
    """Confirmed Pump.fun graduation detector and post-graduation monitor."""

    def __init__(
        self,
        check_interval_seconds: float = 1.0,
        ws_endpoint: Optional[str] = None,
    ) -> None:
        raw = (
            ws_endpoint
            or os.getenv("SOLANA_WS_URL")
            or os.getenv("HELIUS_WS_URL")
        )

        if not raw:
            raise RuntimeError("Set SOLANA_WS_URL or HELIUS_WS_URL")

        self.ws_endpoint = _as_ws(raw)
        self.rpc_endpoint = _as_http(os.getenv("SOLANA_RPC_URL") or raw)
        self.check_interval_seconds = check_interval_seconds
        self.is_running = False

        self.telemetry_queue: asyncio.Queue[Dict[str, Any]] = asyncio.Queue()

        self.pool_tasks: Dict[str, asyncio.Task[Any]] = {}
        self.window_tasks: Dict[str, asyncio.Task[Any]] = {}
        self.observation_tasks: Dict[str, asyncio.Task[Any]] = {}
        self.catchup_tasks: Dict[str, asyncio.Task[Any]] = {}

        self.migrations: Dict[str, Dict[str, Any]] = {}
        self.trackers: Dict[str, PostGraduationTracker] = {}
        self.momentum_registry: Dict[str, Any] = {}

        self.seen_signatures: Set[str] = set()
        self.seen_swap_signatures: Set[str] = set()
        self.subscribed_tokens: Set[str] = set()
        self.completed_windows: Set[str] = set()

        self.candidate_observer = CandidateObserver()

        self._rpc_request_lock = asyncio.Lock()
        self._next_rpc_request_at = 0.0
        self._rpc_min_interval_seconds = 0.40

        self._latest_dex_boosts: Optional[List[Dict[str, Any]]] = None
        self._latest_dex_boosts_loaded_at = 0.0

    async def connect_websocket(self) -> bool:
        return bool(websockets and self.ws_endpoint and self.rpc_endpoint)

    async def _rpc(self, method: str, params: List[Any]) -> Any:
        payload = {
            "jsonrpc": "2.0",
            "id": 1,
            "method": method,
            "params": params,
        }

        def post_request() -> Any:
            response = requests.post(
                self.rpc_endpoint,
                json=payload,
                timeout=20,
            )
            response.raise_for_status()
            body = response.json()
            if body.get("error"):
                raise RuntimeError(body["error"])
            return body.get("result")

        for attempt in range(7):
            try:
                async with self._rpc_request_lock:
                    wait_seconds = max(
                        0.0,
                        self._next_rpc_request_at - time.monotonic(),
                    )
                    if wait_seconds:
                        await asyncio.sleep(wait_seconds)
                    self._next_rpc_request_at = (
                        time.monotonic() + self._rpc_min_interval_seconds
                    )

                return await asyncio.to_thread(post_request)

            except requests.HTTPError as error:
                response = error.response
                status_code = response.status_code if response is not None else 0

                if status_code != 429:
                    logger.warning("[RPC] %s failed: %s", method, error)
                    return None

                retry_after = 0.0
                if response is not None:
                    retry_after = float(
                        response.headers.get("Retry-After", 0) or 0
                    )

                backoff_seconds = max(
                    retry_after,
                    min(30.0, 2.0 ** attempt),
                )

                logger.warning(
                    "[RPC_429] %s rate-limited. Retrying in %.1fs (%s/7)",
                    method,
                    backoff_seconds,
                    attempt + 1,
                )
                await asyncio.sleep(backoff_seconds)

            except Exception as error:
                logger.warning("[RPC] %s failed: %s", method, error)
                return None

        logger.error("[RPC] %s abandoned after rate-limit retries", method)
        return None

    async def _subscribe(
        self,
        mention: str,
        source: str,
        on_ready: Optional[Callable[[], Awaitable[None]]] = None,
    ) -> None:
        request = {
            "jsonrpc": "2.0",
            "id": 1,
            "method": "logsSubscribe",
            "params": [
                {"mentions": [mention]},
                {"commitment": "confirmed"},
            ],
        }

        ready_announced = False

        while self.is_running:
            try:
                async with websockets.connect(
                    self.ws_endpoint,
                    ping_interval=20,
                    ping_timeout=20,
                    close_timeout=2,
                ) as websocket:
                    await websocket.send(json.dumps(request))
                    acknowledgement = json.loads(await websocket.recv())

                    if acknowledgement.get("error"):
                        raise RuntimeError(acknowledgement["error"])

                    if not ready_announced:
                        ready_announced = True
                        if on_ready is not None:
                            await on_ready()

                    while self.is_running:
                        raw = json.loads(await websocket.recv())
                        value = (
                            raw.get("params", {})
                            .get("result", {})
                            .get("value", {})
                        )

                        if value and value.get("err") is None:
                            await self.telemetry_queue.put(
                                {
                                    "source": source,
                                    "mention": mention,
                                    "value": value,
                                }
                            )

            except asyncio.CancelledError:
                raise

            except Exception as error:
                logger.warning("[%s] websocket retry: %s", source, error)
                await asyncio.sleep(2.0)

    async def _get_transaction(
        self,
        signature: str,
    ) -> Optional[Dict[str, Any]]:
        for _ in range(8):
            tx = await self._rpc(
                "getTransaction",
                [
                    signature,
                    {
                        "encoding": "jsonParsed",
                        "commitment": "confirmed",
                        "maxSupportedTransactionVersion": 0,
                    },
                ],
            )
            if tx:
                return tx
            await asyncio.sleep(0.35)
        return None

    async def _backfill_recent_graduations(
        self,
        on_trade: Optional[Callable[..., Any]],
        lookback_hours: float = 12.0,
    ) -> None:
        cutoff = time.time() - (lookback_hours * 3600.0)
        before: Optional[str] = None
        discovered = 0

        logger.info(
            "[BACKFILL] Starting %.1fh Pump.fun graduation scan",
            lookback_hours,
        )

        while self.is_running:
            params: Dict[str, Any] = {
                "limit": 1000,
                "commitment": "confirmed",
            }
            if before:
                params["before"] = before

            signatures = await self._rpc(
                "getSignaturesForAddress",
                [PUMP_MIGRATION_WRAPPER, params],
            )

            if not signatures:
                break

            reached_cutoff = False

            for row in signatures:
                signature = str(row.get("signature") or "")
                block_time = float(row.get("blockTime") or 0.0)

                if block_time and block_time < cutoff:
                    reached_cutoff = True
                    break

                if not signature or signature in self.seen_signatures:
                    continue

                migration = await self._resolve_backfill_migration(
                    signature=signature,
                    expected_block_time=block_time,
                )

                if not migration:
                    continue

                mint = str(migration["mint"])
                if mint in self.migrations:
                    continue

                self.seen_signatures.add(signature)
                self.migrations[mint] = migration
                discovered += 1

                logger.info(
                    "[BACKFILL_SKIP_FORWARD_LABEL] mint=%s | "
                    "not registered for forward-path labeling",
                    mint,
                )

                await asyncio.sleep(0.50)

            if reached_cutoff:
                break

            before = str(signatures[-1].get("signature") or "")
            if not before or len(signatures) < 1000:
                break

        logger.info(
            "[BACKFILL] Completed. Graduations discovered: %s",
            discovered,
        )

    async def _resolve_backfill_migration(
        self,
        signature: str,
        expected_block_time: float,
    ) -> Optional[Dict[str, Any]]:
        tx = await self._get_transaction(signature)

        if not tx or (tx.get("meta") or {}).get("err") is not None:
            return None

        message = (tx.get("transaction") or {}).get("message") or {}
        account_keys = [_pubkey(key) for key in message.get("accountKeys", [])]

        if PUMP_FUN_PROGRAM_ID not in account_keys:
            return None

        pool_info = await self._find_pool(account_keys)
        if not pool_info:
            return None

        token_rows = self._token_rows(tx)
        token_mints = [
            row["mint"]
            for row in token_rows
            if row.get("mint") and row["mint"] != WSOL_MINT
        ]

        if not token_mints:
            return None

        mint = max(set(token_mints), key=token_mints.count)
        quote_liquidity = sum(
            abs(float(row.get("delta") or 0.0))
            for row in token_rows
            if row.get("mint") == WSOL_MINT
        )

        return {
            "event_type": "PUMP_FUN_GRADUATION_BACKFILL",
            "research_only": True,
            "mint": mint,
            "pool": pool_info["pool"],
            "destination": pool_info["destination"],
            "signature": signature,
            "slot": tx.get("slot"),
            "graduated_at": float(
                tx.get("blockTime") or expected_block_time or time.time()
            ),
            "detected_at": time.time(),
            "initial_quote_liquidity_sol": quote_liquidity,
            "is_confirmed": True,
        }

    async def _dexscreener_get(self, path: str) -> Any:
        url = f"https://api.dexscreener.com{path}"

        def fetch() -> Any:
            response = requests.get(url, timeout=12)
            response.raise_for_status()
            return response.json()

        try:
            return await asyncio.to_thread(fetch)
        except Exception as error:
            logger.debug("[DEXSCREENER] Request failed %s: %s", path, error)
            return None

    async def _get_exact_dex_pair(
        self,
        mint: str,
        destination: str,
        pool: str,
    ) -> tuple[Optional[Dict[str, Any]], bool]:
        pairs = await self._dexscreener_get(
            f"/token-pairs/v1/solana/{mint}"
        )

        if not isinstance(pairs, list):
            return None, False

        expected_dex = "pumpswap" if destination == "PUMPSWAP" else "raydium"

        destination_pairs = [
            pair
            for pair in pairs
            if str(pair.get("dexId") or "").lower() == expected_dex
        ]

        if not destination_pairs:
            return None, False

        exact_pair = next(
            (
                pair
                for pair in destination_pairs
                if str(pair.get("pairAddress") or "") == pool
            ),
            None,
        )

        return exact_pair, bool(destination_pairs)

    async def _get_paid_dex_evidence(self, mint: str) -> Dict[str, Any]:
        orders = await self._dexscreener_get(f"/orders/v1/solana/{mint}")
        paid_order = False

        if isinstance(orders, list):
            paid_order = any(
                str(order.get("status") or "").lower()
                in {"approved", "paid", "active", "completed"}
                for order in orders
            )

        now = time.time()

        if (
            self._latest_dex_boosts is None
            or now - self._latest_dex_boosts_loaded_at > 300.0
        ):
            boosts = await self._dexscreener_get(
                "/token-boosts/latest/v1"
            )
            self._latest_dex_boosts = (
                boosts if isinstance(boosts, list) else []
            )
            self._latest_dex_boosts_loaded_at = now

        active_boosts = sum(
            1
            for boost in self._latest_dex_boosts or []
            if boost.get("chainId") == "solana"
            and boost.get("tokenAddress") == mint
        )

        return {
            "dexscreener_order_paid": int(paid_order),
            "dexscreener_paid_checked_at": now,
            "active_boosts": active_boosts,
        }

    @staticmethod
    def _clamp(value: float) -> float:
        return max(0.0, min(1.0, value))

    async def _enrich_live_post_grad_telemetry(
        self,
        telemetry: Dict[str, Any],
    ) -> Dict[str, Any]:
        mint = str(telemetry.get("mint") or "")
        destination = str(telemetry.get("destination") or "")
        pool = str(telemetry.get("pool") or "")

        if not mint or not destination or not pool:
            return telemetry

        pair, destination_pair_exists = await self._get_exact_dex_pair(
            mint=mint,
            destination=destination,
            pool=pool,
        )

        if pair is None:
            telemetry.update(
                {
                    "dexscreener_pair_address": None,
                    "dexscreener_pair_url": None,
                    "dexscreener_pair_match": 0,
                    "candidate_setup": "NONE",
                    "candidate_score": None,
                    "continuation_score": None,
                    "flush_reclaim_score": None,
                    "dexscreener_order_paid": None,
                    "active_boosts": None,
                    "current_market_cap_usd": None,
                    "current_price_usd": None,
                    "current_liquidity_usd": None,
                    "volume_m5_usd": None,
                    "volume_h1_usd": None,
                    "buys_m5": None,
                    "sells_m5": None,
                    "price_change_m5_pct": None,
                    "price_change_h1_pct": None,
                    "price_change_h6_pct": None,
                    "relative_volume_m5": None,
                    "live_flow_score": None,
                    "candidate_checked_at": time.time(),
                }
            )

            if destination_pair_exists:
                logger.warning(
                    "[PAIR_MISMATCH] mint=%s resolved_pool=%s "
                    "no DexScreener %s pair matched exact pairAddress",
                    mint,
                    pool,
                    destination,
                )
            else:
                logger.info(
                    "[PAIR_UNAVAILABLE] mint=%s resolved_pool=%s "
                    "no DexScreener %s pair available",
                    mint,
                    pool,
                    destination,
                )

            return telemetry

        liquidity = pair.get("liquidity") or {}
        volume = pair.get("volume") or {}
        txns = pair.get("txns") or {}
        price_change = pair.get("priceChange") or {}
        m5_txns = txns.get("m5") or {}

        buys_m5 = int(m5_txns.get("buys") or 0)
        sells_m5 = int(m5_txns.get("sells") or 0)
        volume_m5_usd = float(volume.get("m5") or 0.0)
        volume_h1_usd = float(volume.get("h1") or 0.0)
        price_change_m5_pct = float(price_change.get("m5") or 0.0)
        price_change_h1_pct = float(price_change.get("h1") or 0.0)
        price_change_h6_pct = float(price_change.get("h6") or 0.0)

        relative_volume_m5 = volume_m5_usd / max(
            1.0,
            volume_h1_usd / 12.0,
        )

        buy_sell_imbalance = (
            (buys_m5 - sells_m5) / max(1, buys_m5 + sells_m5)
        )

        order_evidence = await self._get_paid_dex_evidence(mint)

        continuation_score = (
            0.30 * self._clamp(price_change_m5_pct / 8.0)
            + 0.25 * self._clamp(price_change_h1_pct / 25.0)
            + 0.25 * self._clamp(buy_sell_imbalance)
            + 0.20 * self._clamp(relative_volume_m5 / 2.0)
        )

        live_buy_volume_sol = float(
            telemetry.get("buy_sol_total_30s") or 0.0
        )
        live_buy_count = int(telemetry.get("n_buys_30s") or 0)
        live_wallets = int(
            telemetry.get("n_distinct_wallets_30s") or 0
        )

        live_flow_score = (
            0.50 * self._clamp(live_buy_volume_sol / 3.0)
            + 0.25 * self._clamp(live_buy_count / 12.0)
            + 0.25 * self._clamp(live_wallets / 12.0)
        )

        candidate_score = (
            0.40 * continuation_score
            + 0.25 * live_flow_score
            + 0.15 * self._clamp(relative_volume_m5 / 2.0)
            + 0.10
            * self._clamp(float(liquidity.get("usd") or 0.0) / 25_000.0)
            + 0.10 * float(order_evidence["dexscreener_order_paid"])
        )

        telemetry.update(
            {
                **order_evidence,
                "dexscreener_pair_address": pair.get("pairAddress"),
                "dexscreener_pair_url": pair.get("url"),
                "dexscreener_pair_match": 1,
                "current_market_cap_usd": float(
                    pair.get("marketCap") or pair.get("fdv") or 0.0
                ),
                "current_price_usd": float(pair.get("priceUsd") or 0.0),
                "current_liquidity_usd": float(
                    liquidity.get("usd") or 0.0
                ),
                "volume_m5_usd": volume_m5_usd,
                "volume_h1_usd": volume_h1_usd,
                "buys_m5": buys_m5,
                "sells_m5": sells_m5,
                "price_change_m5_pct": price_change_m5_pct,
                "price_change_h1_pct": price_change_h1_pct,
                "price_change_h6_pct": price_change_h6_pct,
                "relative_volume_m5": relative_volume_m5,
                "live_flow_score": live_flow_score,
                "continuation_score": continuation_score,
                "flush_reclaim_score": 0.0,
                "candidate_score": candidate_score,
                "candidate_setup": "CONTINUATION",
                "candidate_checked_at": time.time(),
            }
        )

        logger.info(
            "[LIVE_POST_GRAD_ENRICHED] mint=%s pair=%s score=%.4f "
            "continuation=%.4f live_flow=%.4f paid=%s mc=$%.0f "
            "m5_volume=$%.0f",
            mint,
            pair.get("pairAddress"),
            candidate_score,
            continuation_score,
            live_flow_score,
            order_evidence["dexscreener_order_paid"],
            telemetry["current_market_cap_usd"],
            volume_m5_usd,
        )

        return telemetry

    async def _find_pool(
        self,
        account_keys: List[str],
    ) -> Optional[Dict[str, str]]:
        infos = await self._rpc(
            "getMultipleAccounts",
            [
                account_keys,
                {"encoding": "base64", "commitment": "confirmed"},
            ],
        )

        values = (infos or {}).get("value", [])

        for key, info in zip(account_keys, values):
            owner = (info or {}).get("owner", "")

            if owner == PUMPSWAP_PROGRAM_ID:
                return {"pool": key, "destination": "PUMPSWAP"}

            if owner in {
                RAYDIUM_V4_PROGRAM_ID,
                RAYDIUM_CPMM_PROGRAM_ID,
            }:
                return {"pool": key, "destination": "RAYDIUM"}

        return None

    @staticmethod
    def _token_rows(tx: Dict[str, Any]) -> List[Dict[str, Any]]:
        meta = tx.get("meta") or {}

        pre = {
            (row.get("accountIndex"), row.get("mint")): row
            for row in meta.get("preTokenBalances", [])
        }
        post = {
            (row.get("accountIndex"), row.get("mint")): row
            for row in meta.get("postTokenBalances", [])
        }

        rows: List[Dict[str, Any]] = []

        for key in set(pre) | set(post):
            before = pre.get(key, {})
            after = post.get(key, {})

            ui_before = float(
                (before.get("uiTokenAmount") or {}).get("uiAmount") or 0.0
            )
            ui_after = float(
                (after.get("uiTokenAmount") or {}).get("uiAmount") or 0.0
            )

            rows.append(
                {
                    "account_index": key[0],
                    "mint": key[1],
                    "owner": (
                        after.get("owner")
                        or before.get("owner")
                        or ""
                    ),
                    "delta": ui_after - ui_before,
                }
            )

        return rows

    @staticmethod
    def _signer(tx: Dict[str, Any]) -> str:
        message = (tx.get("transaction") or {}).get("message") or {}

        return next(
            (
                _pubkey(key)
                for key in message.get("accountKeys", [])
                if isinstance(key, dict) and key.get("signer")
            ),
            "",
        )

    def _record_rejection(
        self,
        mint: str,
        reason: str,
        signature: str,
    ) -> None:
        record = self.migrations.get(mint)

        if record is None:
            return

        audit = record["collection_audit"]
        audit["rejected_transaction_count"] += 1

        reasons = audit["rejected_reasons"]
        reasons[reason] = int(reasons.get(reason, 0)) + 1

        logger.debug(
            "[POOL_DECODE_REJECT] mint=%s signature=%s reason=%s",
            mint,
            signature,
            reason,
        )

    def _resolve_quote_sol(
        self,
        tx: Dict[str, Any],
        rows: Sequence[Dict[str, Any]],
        wallet: str,
    ) -> float:
        wallet_wsol_delta = sum(
            abs(float(row["delta"]))
            for row in rows
            if row["mint"] == WSOL_MINT
            and row.get("owner") == wallet
        )

        if wallet_wsol_delta > 0.0:
            return wallet_wsol_delta

        message = (tx.get("transaction") or {}).get("message") or {}
        account_keys = message.get("accountKeys", [])

        wallet_index = next(
            (
                index
                for index, key in enumerate(account_keys)
                if _pubkey(key) == wallet
            ),
            None,
        )

        if wallet_index is None:
            return 0.0

        meta = tx.get("meta") or {}
        pre_balances = meta.get("preBalances") or []
        post_balances = meta.get("postBalances") or []

        if (
            wallet_index >= len(pre_balances)
            or wallet_index >= len(post_balances)
        ):
            return 0.0

        fee = float(meta.get("fee") or 0.0) / 1e9
        native_delta = abs(
            (float(pre_balances[wallet_index]) - float(post_balances[wallet_index]))
            / 1e9
        )

        return max(0.0, native_delta - fee)

    def _classify_swap(
        self,
        mint: str,
        tx: Dict[str, Any],
    ) -> Optional[Dict[str, Any]]:
        rows = self._token_rows(tx)
        signer = self._signer(tx)

        base_rows = [
            row
            for row in rows
            if row.get("mint") == mint
            and abs(float(row.get("delta") or 0.0)) > 0.0
        ]

        if not base_rows:
            return None

        signer_base_rows = [
            row
            for row in base_rows
            if signer and row.get("owner") == signer
        ]

        attribution = "SIGNER_OWNER"

        if signer_base_rows:
            selected_base = max(
                signer_base_rows,
                key=lambda row: abs(float(row["delta"])),
            )
            wallet = signer
        else:
            selected_base = max(
                base_rows,
                key=lambda row: abs(float(row["delta"])),
            )
            wallet = str(selected_base.get("owner") or signer or "")
            attribution = "LARGEST_TOKEN_DELTA_FALLBACK"

        base_delta = float(selected_base["delta"])
        base_amount = abs(base_delta)

        if base_amount <= 0.0:
            return None

        quote_sol = self._resolve_quote_sol(tx, rows, wallet)

        if quote_sol <= 0.0 and signer and signer != wallet:
            quote_sol = self._resolve_quote_sol(tx, rows, signer)
            if quote_sol > 0.0:
                wallet = signer
                attribution = (
                    f"{attribution}_SIGNER_NATIVE_QUOTE"
                )

        if quote_sol <= 0.0:
            return {
                "rejected_reason": "NO_QUOTE_DELTA",
                "wallet": wallet,
                "attribution": attribution,
            }

        return {
            "side": "buy" if base_delta > 0.0 else "sell",
            "quote_sol": quote_sol,
            "base_amount": base_amount,
            "wallet": wallet,
            "attribution": attribution,
        }

    async def _process_pool_signature(
        self,
        mint: str,
        signature: str,
        source: str,
    ) -> None:
        tracker = self.trackers.get(mint)
        record = self.migrations.get(mint)

        if (
            not signature
            or tracker is None
            or record is None
            or signature in self.seen_swap_signatures
        ):
            return

        self.seen_swap_signatures.add(signature)

        tx = await self._get_transaction(signature)

        if not tx:
            self._record_rejection(mint, "TRANSACTION_UNAVAILABLE", signature)
            return

        if (tx.get("meta") or {}).get("err") is not None:
            self._record_rejection(mint, "TRANSACTION_ERROR", signature)
            return

        keys = [
            _pubkey(key)
            for key in (
                (tx.get("transaction") or {})
                .get("message")
                or {}
            ).get("accountKeys", [])
        ]

        destination = record["destination"]

        if (
            destination == "PUMPSWAP"
            and PUMPSWAP_PROGRAM_ID not in keys
        ):
            self._record_rejection(
                mint,
                "PUMPSWAP_PROGRAM_MISSING",
                signature,
            )
            return

        if (
            destination == "RAYDIUM"
            and not (
                {
                    RAYDIUM_V4_PROGRAM_ID,
                    RAYDIUM_CPMM_PROGRAM_ID,
                }
                & set(keys)
            )
        ):
            self._record_rejection(
                mint,
                "RAYDIUM_PROGRAM_MISSING",
                signature,
            )
            return

        classified = self._classify_swap(mint, tx)

        if classified is None:
            self._record_rejection(mint, "TOKEN_DELTA_MISSING", signature)
            return

        if "rejected_reason" in classified:
            self._record_rejection(
                mint,
                str(classified["rejected_reason"]),
                signature,
            )
            return

        added = tracker.add_swap(
            timestamp=float(tx.get("blockTime") or time.time()),
            side=str(classified["side"]),
            quote_sol=float(classified["quote_sol"]),
            base_amount=float(classified["base_amount"]),
            wallet=str(classified["wallet"]),
            signature=signature,
            source=source,
        )

        if not added:
            self._record_rejection(
                mint,
                "NON_POSITIVE_SWAP_VALUES",
                signature,
            )
            return

        audit = record["collection_audit"]

        if source == "catchup":
            audit["catchup_swap_count"] += 1
        else:
            audit["live_swap_count"] += 1

        attribution = str(classified["attribution"])
        audit["attribution_counts"][attribution] = (
            int(audit["attribution_counts"].get(attribution, 0)) + 1
        )

    async def _backfill_pool_gap(
        self,
        mint: str,
        subscription_ready_at: float,
    ) -> None:
        record = self.migrations.get(mint)

        if record is None:
            return

        graduation_time = float(record["graduated_at"])
        pool = str(record["pool"])

        signatures = await self._rpc(
            "getSignaturesForAddress",
            [
                pool,
                {
                    "limit": 1000,
                    "commitment": "confirmed",
                },
            ],
        )

        if not isinstance(signatures, list):
            logger.warning(
                "[COLLECTION_CATCHUP_ERROR] mint=%s pool=%s "
                "reason=SIGNATURE_QUERY_UNAVAILABLE",
                mint,
                pool,
            )
            return

        candidates: List[Dict[str, Any]] = []

        for row in signatures:
            block_time = float(row.get("blockTime") or 0.0)

            if block_time < graduation_time:
                break

            if block_time <= subscription_ready_at:
                candidates.append(row)

        for row in reversed(candidates):
            signature = str(row.get("signature") or "")
            if signature:
                await self._process_pool_signature(
                    mint=mint,
                    signature=signature,
                    source="catchup",
                )

        audit = record["collection_audit"]
        audit["catchup_completed_at"] = time.time()

        logger.info(
            "[COLLECTION_CATCHUP] mint=%s pool=%s "
            "graduation=%.3f subscription_ready=%.3f "
            "candidate_signatures=%s accepted_swaps=%s",
            mint,
            pool,
            graduation_time,
            subscription_ready_at,
            len(candidates),
            audit["catchup_swap_count"],
        )

    async def _mark_pool_subscription_ready(self, mint: str) -> None:
        record = self.migrations.get(mint)

        if record is None:
            return

        audit = record["collection_audit"]

        if audit.get("subscription_ready_at") is not None:
            return

        ready_at = time.time()
        audit["subscription_ready_at"] = ready_at

        logger.info(
            "[POOL_SUBSCRIPTION_READY] mint=%s pool=%s "
            "graduation=%.3f ready=%.3f latency=%.3fs",
            mint,
            record["pool"],
            record["graduated_at"],
            ready_at,
            max(0.0, ready_at - float(record["graduated_at"])),
        )

        self.catchup_tasks[mint] = asyncio.create_task(
            self._backfill_pool_gap(mint, ready_at)
        )

    async def _handle_migration(self, value: Dict[str, Any]) -> None:
        signature = str(value.get("signature") or "")
        logs = value.get("logs") or []
        log_blob = " ".join(logs).lower()

        if not signature or signature in self.seen_signatures:
            return

        if "migrat" not in log_blob:
            return

        self.seen_signatures.add(signature)

        tx = await self._get_transaction(signature)

        if not tx or (tx.get("meta") or {}).get("err") is not None:
            return

        message = (tx.get("transaction") or {}).get("message") or {}
        keys = [_pubkey(key) for key in message.get("accountKeys", [])]

        if PUMP_FUN_PROGRAM_ID not in keys:
            return

        pool_info = await self._find_pool(keys)

        if not pool_info:
            logger.info(
                "[GRAD] %s has no supported PumpSwap/Raydium pool",
                signature,
            )
            return

        rows = self._token_rows(tx)
        mints = [
            row["mint"]
            for row in rows
            if row.get("mint") and row["mint"] != WSOL_MINT
        ]

        if not mints:
            return

        mint = max(set(mints), key=mints.count)

        if mint in self.migrations:
            return

        graduated_at = float(tx.get("blockTime") or time.time())
        quote_liquidity = sum(
            abs(float(row["delta"]))
            for row in rows
            if row.get("mint") == WSOL_MINT
        )

        record = {
            "event_type": "PUMP_FUN_GRADUATION",
            "mint": mint,
            "pool": pool_info["pool"],
            "destination": pool_info["destination"],
            "signature": signature,
            "slot": tx.get("slot"),
            "graduated_at": graduated_at,
            "detected_at": time.time(),
            "initial_quote_liquidity_sol": quote_liquidity,
            "is_confirmed": True,
            "collection_audit": {
                "graduated_at": graduated_at,
                "pool": pool_info["pool"],
                "destination": pool_info["destination"],
                "subscription_ready_at": None,
                "catchup_completed_at": None,
                "collection_finalization_reason": None,
                "collection_catchup_task_done": False,
                "catchup_swap_count": 0,
                "live_swap_count": 0,
                "rejected_transaction_count": 0,
                "rejected_reasons": {},
                "attribution_counts": {},
                "dexscreener_pair_address": None,
                "dexscreener_pair_match": None,
            },
        }

        self.migrations[mint] = record
        self.trackers[mint] = PostGraduationTracker(
            graduated_at=graduated_at,
            initial_quote_liquidity_sol=quote_liquidity,
        )

        self.pool_tasks[mint] = asyncio.create_task(
            self._subscribe(
                mention=pool_info["pool"],
                source=f"pool:{mint}",
                on_ready=lambda: self._mark_pool_subscription_ready(mint),
            )
        )

        logger.info(
            "[GRADUATED] %s -> %s %s pool=%s",
            mint,
            record["destination"],
            signature,
            record["pool"],
        )

    async def _handle_pool_swap(
        self,
        mint: str,
        value: Dict[str, Any],
    ) -> None:
        await self._process_pool_signature(
            mint=mint,
            signature=str(value.get("signature") or ""),
            source="live",
        )

    def _collection_audit_payload(
        self,
        record: Mapping[str, Any],
    ) -> Dict[str, Any]:
        audit = dict(record.get("collection_audit") or {})

        return {
            "collection_graduated_at": audit.get("graduated_at"),
            "collection_pool": audit.get("pool"),
            "collection_destination": audit.get("destination"),
            "collection_subscription_ready_at": audit.get(
                "subscription_ready_at"
            ),
            "collection_catchup_completed_at": audit.get(
                "catchup_completed_at"
            ),
            "collection_finalization_reason": audit.get(
                "collection_finalization_reason"
            ),
            "collection_catchup_task_done": bool(
                audit.get("collection_catchup_task_done", False)
            ),
            "collection_catchup_swap_count": int(
                audit.get("catchup_swap_count") or 0
            ),
            "collection_live_swap_count": int(
                audit.get("live_swap_count") or 0
            ),
            "collection_rejected_transaction_count": int(
                audit.get("rejected_transaction_count") or 0
            ),
            "collection_rejected_reasons": dict(
                audit.get("rejected_reasons") or {}
            ),
            "collection_attribution_counts": dict(
                audit.get("attribution_counts") or {}
            ),
            "collection_dexscreener_pair_address": audit.get(
                "dexscreener_pair_address"
            ),
            "collection_dexscreener_pair_match": audit.get(
                "dexscreener_pair_match"
            ),
        }

    def _cleanup_observation_state(self, mint: str) -> None:
        for mapping in (
            self.pool_tasks,
            self.catchup_tasks,
            self.window_tasks,
            self.observation_tasks,
        ):
            task = mapping.pop(mint, None)

            if task is not None and task is not asyncio.current_task():
                task.cancel()

        self.trackers.pop(mint, None)
        self.migrations.pop(mint, None)
        self.completed_windows.discard(mint)

    async def _finalize_candidate_observation(self, mint: str) -> None:
        try:
            while self.is_running:
                expiry = self.candidate_observer.next_expiry(mint)

                if expiry is None:
                    return

                remaining_seconds = expiry - time.time()

                if remaining_seconds > 0.0:
                    await asyncio.sleep(remaining_seconds)

                completed = self.candidate_observer.finalize_due(
                    self.trackers
                )

                if mint in completed:
                    self.candidate_observer.export_labeled_csv()

                    logger.info(
                        "[OBSERVER_COMPLETE] mint=%s | "
                        "forward labels finalized through 300s",
                        mint,
                    )
                    return

                await asyncio.sleep(1.0)

        except asyncio.CancelledError:
            raise

        except Exception:
            logger.exception(
                "[OBSERVER_ERROR] Failed to finalize mint=%s",
                mint,
            )

        finally:
            if mint not in self.candidate_observer.pending_mints():
                self._cleanup_observation_state(mint)

    async def _emit_window_observation(
        self,
        mint: str,
        on_trade: Optional[Callable[..., Any]],
        finalization_reason: str,
    ) -> None:
        if mint in self.completed_windows:
            return

        tracker = self.trackers.get(mint)
        record = self.migrations.get(mint)

        if tracker is None or record is None:
            logger.debug(
                "[POST_GRAD_32S] Missing stream state for mint=%s",
                mint,
            )
            return

        audit = record["collection_audit"]
        catchup_task = self.catchup_tasks.get(mint)

        audit["collection_finalization_reason"] = finalization_reason
        audit["collection_catchup_task_done"] = bool(
            catchup_task is None or catchup_task.done()
        )

        logger.info(
            "[COLLECTION_FINALIZE_AUDIT] mint=%s reason=%s "
            "catchup_done=%s catchup_completed_at=%s "
            "catchup_swaps=%s live_swaps=%s rejected=%s "
            "rejected_reasons=%s",
            mint,
            finalization_reason,
            audit["collection_catchup_task_done"],
            audit.get("catchup_completed_at"),
            audit["catchup_swap_count"],
            audit["live_swap_count"],
            audit["rejected_transaction_count"],
            audit["rejected_reasons"],
        )

        self.completed_windows.add(mint)

        stats = tracker.aggregate()
        wallets = int(stats.get("n_distinct_wallets_30s") or 0)
        buys = int(stats.get("n_buys_30s") or 0)

        telemetry = {
            **record,
            **stats,
            **self._collection_audit_payload(record),
            "event_type": "POST_GRAD_32S_COMPLETE",
            "research_only": False,
            "token_age_seconds": WINDOW_SECONDS,
            "wallet_dispersion": wallets / buys if buys else 0.0,
            "wallet_to_buy_ratio_30s": (
                wallets / buys if buys else 0.0
            ),
            "capital_density_sol": (
                float(stats.get("buy_sol_total_30s") or 0.0) / wallets
                if wallets
                else 0.0
            ),
            "market_cap_usd": None,
            "is_verified_sig": True,
        }

        telemetry = await self._enrich_live_post_grad_telemetry(
            telemetry
        )

        audit["dexscreener_pair_address"] = telemetry.get(
            "dexscreener_pair_address"
        )
        audit["dexscreener_pair_match"] = telemetry.get(
            "dexscreener_pair_match"
        )

        telemetry.update(self._collection_audit_payload(record))
        telemetry["market_cap_usd"] = telemetry.get(
            "current_market_cap_usd"
        )

        logger.info(
            "[COLLECTION_AUDIT] mint=%s pool=%s graduation=%.3f "
            "subscription_ready=%s catchup_swaps=%s live_swaps=%s "
            "rejected=%s pair=%s pair_match=%s",
            mint,
            record["pool"],
            record["graduated_at"],
            audit.get("subscription_ready_at"),
            audit["catchup_swap_count"],
            audit["live_swap_count"],
            audit["rejected_transaction_count"],
            audit.get("dexscreener_pair_address"),
            audit.get("dexscreener_pair_match"),
        )

        logger.info(
            "[POST_GRAD_32S] mint=%s destination=%s pool=%s "
            "graduated_at=%s signature=%s swaps=%s buys=%s sells=%s "
            "volume=%.4f SOL wallets=%s candidate=%s score=%s paid=%s mc=%s",
            mint,
            record["destination"],
            record["pool"],
            record["graduated_at"],
            record["signature"],
            stats["n_amm_swaps_post_grad"],
            stats["n_buys_30s"],
            stats["n_sells_30s"],
            float(stats["buy_sol_total_30s"]),
            wallets,
            telemetry.get("candidate_setup", "NONE"),
            telemetry.get("candidate_score"),
            telemetry.get("dexscreener_order_paid"),
            telemetry.get("current_market_cap_usd"),
        )

        decision: Dict[str, Any] = {
            "ml_probability": 0.0,
            "alpha_selected": False,
            "position_opened": False,
            "decision_reason": "ON_TRADE_CALLBACK_UNAVAILABLE",
        }

        if on_trade:
            result = on_trade(
                mint,
                0,
                [],
                float(telemetry["wallet_to_buy_ratio_30s"]),
                float(telemetry["capital_density_sol"]),
                float(telemetry.get("acceleration_ratio") or 0.0),
                telemetry,
            )

            if asyncio.iscoroutine(result):
                result = await result

            if isinstance(result, dict):
                decision = {
                    "ml_probability": float(
                        result.get("ml_probability") or 0.0
                    ),
                    "alpha_selected": bool(
                        result.get("alpha_selected", False)
                    ),
                    "position_opened": bool(
                        result.get("position_opened", False)
                    ),
                    "decision_reason": str(
                        result.get(
                            "decision_reason",
                            result.get("reason", ""),
                        )
                        or ""
                    ),
                }

        registered = self.candidate_observer.register_candidate(
            telemetry=telemetry,
            decision=decision,
            snapshot_timestamp=time.time(),
        )

        if not registered:
            logger.warning("[OBSERVER_REGISTER_FAILED] mint=%s", mint)
            self._cleanup_observation_state(mint)
            return

        self.observation_tasks[mint] = asyncio.create_task(
            self._finalize_candidate_observation(mint)
        )

        logger.info(
            "[OBSERVER_REGISTERED] mint=%s | horizon=%.0fs",
            mint,
            self.candidate_observer.config.horizon_seconds,
        )

    async def _defer_window_finalization(
        self,
        mint: str,
        on_trade: Optional[Callable[..., Any]],
        catchup_task: asyncio.Task[Any],
    ) -> None:
        try:
            await asyncio.wait_for(
                asyncio.shield(catchup_task),
                timeout=30.0,
            )

            await self._emit_window_observation(
                mint=mint,
                on_trade=on_trade,
                finalization_reason="CATCHUP_COMPLETED",
            )

        except asyncio.TimeoutError:
            await self._emit_window_observation(
                mint=mint,
                on_trade=on_trade,
                finalization_reason="CATCHUP_DEFER_TIMEOUT",
            )

        except asyncio.CancelledError:
            raise

        except Exception:
            logger.exception(
                "[COLLECTION_DEFER_ERROR] Failed to finalize mint=%s",
                mint,
            )

        finally:
            self.window_tasks.pop(mint, None)                

    async def _finish_window(
        self,
        mint: str,
        on_trade: Optional[Callable[..., Any]],
    ) -> None:
        try:
            await asyncio.sleep(WINDOW_SECONDS)

            if not self.is_running or mint in self.completed_windows:
                return

            tracker = self.trackers.get(mint)
            record = self.migrations.get(mint)

            if tracker is None or record is None:
                logger.debug(
                    "[POST_GRAD_32S] Missing stream state for mint=%s",
                    mint,
                )
                return

            catchup_task = self.catchup_tasks.get(mint)

            if catchup_task is not None and not catchup_task.done():
                logger.warning(
                    "[COLLECTION_CATCHUP_PENDING] mint=%s "
                    "deferring final 32s observation until catch-up "
                    "completes or 30s defer limit expires",
                    mint,
                )

                self.window_tasks[mint] = asyncio.create_task(
                    self._defer_window_finalization(
                        mint=mint,
                        on_trade=on_trade,
                        catchup_task=catchup_task,
                    )
                )

                return

            await self._emit_window_observation(
                mint=mint,
                on_trade=on_trade,
                finalization_reason="CATCHUP_COMPLETED",
            )

        except asyncio.CancelledError:
            raise

        except Exception:
            logger.exception(
                "[POST_GRAD_32S_ERROR] Failed to finalize mint=%s",
                mint,
            )

        finally:
            current_task = asyncio.current_task()

            if self.window_tasks.get(mint) is current_task:
                self.window_tasks.pop(mint, None)

    async def _processor(
        self,
        on_trade: Optional[Callable[..., Any]],
    ) -> None:
        while self.is_running:
            item = await self.telemetry_queue.get()
            source = item["source"]
            value = item["value"]

            if source == "migration":
                before = set(self.migrations)
                await self._handle_migration(value)

                for mint in set(self.migrations) - before:
                    if mint not in self.window_tasks:
                        self.window_tasks[mint] = asyncio.create_task(
                            self._finish_window(mint, on_trade)
                        )

            elif source.startswith("pool:"):
                await self._handle_pool_swap(
                    source.split(":", 1)[1],
                    value,
                )

    async def start_filtering(
        self,
        on_trade: Optional[Callable[..., Any]] = None,
        on_price_tick: Optional[Callable[..., Any]] = None,
    ) -> None:
        self.is_running = True

        logger.info("[STREAM] Starting live graduation monitor immediately")

        processor_task = asyncio.create_task(self._processor(on_trade))
        migration_task = asyncio.create_task(
            self._subscribe(
                PUMP_MIGRATION_WRAPPER,
                "migration",
            )
        )
        backfill_task = asyncio.create_task(
            self._backfill_recent_graduations(
                on_trade=on_trade,
                lookback_hours=12.0,
            )
        )

        try:
            await asyncio.gather(processor_task, migration_task)

        finally:
            for task in (
                processor_task,
                migration_task,
                backfill_task,
                *self.pool_tasks.values(),
                *self.catchup_tasks.values(),
                *self.window_tasks.values(),
                *self.observation_tasks.values(),
            ):
                task.cancel()

    def subscribe_token(self, token_mint: str) -> None:
        self.subscribed_tokens.add(token_mint)

    def unsubscribe_token(self, token_mint: str) -> None:
        self.subscribed_tokens.discard(token_mint)

    async def close(self, timeout: float = 5.0) -> None:
        self.is_running = False

        for task in (
            *self.pool_tasks.values(),
            *self.catchup_tasks.values(),
            *self.window_tasks.values(),
            *self.observation_tasks.values(),
        ):
            task.cancel()

    def disconnect(self) -> None:
        self.is_running = False