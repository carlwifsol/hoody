"""
HOODY Production Architecture - Module 1: Live Ingestion & WebSocket Streamer
=============================================================================
Description:
  Asynchronously connects to Solana mainnet WebSocket RPC (Helius, QuickNode, or public RPC).
  Streams and parses live Pump.fun program transactions in real-time.
  Extracts signatures, mint creation events, trade instructions (Buy/Sell), and log traces.
  Features automatic reconnect with exponential backoff and structured event queues.

Requirements:
  pip install websockets aiohttp
"""

import asyncio
import base64
import json
import logging
import os
import sys
import struct
import time
import urllib.error
import urllib.request
from itertools import cycle
from typing import Optional, Callable, Dict, Any, Union, Awaitable, Iterable

from dotenv import load_dotenv

load_dotenv()

try:
    import websockets
    from websockets.exceptions import ConnectionClosedError, ConnectionClosedOK
except ImportError:
    print("[ERROR] 'websockets' library is required. Run: pip install websockets")
    sys.exit(1)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    datefmt="%H:%M:%S"
)
logger = logging.getLogger("IngestionStreamer")

PUMP_FUN_PROGRAM_ID = "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P"
PUMP_TRADE_EVENT_MIN_BYTES = 129
PUMP_CREATE_EVENT_MIN_BYTES = 8 + 12 + 128 + 8 + 32
LAMPORTS_PER_SOL = 1_000_000_000
DEFAULT_WS_URL = (
    os.getenv("HELIUS_WS_URL")
    or os.getenv("SOLANA_WS_URL")
    or "wss://api.mainnet-beta.solana.com"
)
DEFAULT_SUPPLEMENTARY_RPC_URLS = (
    "https://api.mainnet-beta.solana.com",
    "https://solana-rpc.publicnode.com",
    "https://rpc.polkachu.com/solana",
)
PUBLIC_RPC_USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36"
)
READ_ONLY_RPC_METHODS = frozenset({
    "getAccountInfo",
    "getBalance",
    "getMultipleAccounts",
    "getTokenAccountBalance",
    "getTokenSupply",
})

EventCallbackType = Union[
    Callable[[Dict[str, Any]], None],
    Callable[[Dict[str, Any]], Awaitable[None]]
]


def _base58_encode(value: bytes) -> str:
    alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"
    number = int.from_bytes(value, "big")
    encoded = ""
    while number:
        number, remainder = divmod(number, 58)
        encoded = alphabet[remainder] + encoded
    leading_zeroes = len(value) - len(value.lstrip(b"\x00"))
    return ("1" * leading_zeroes) + (encoded or "")


def decode_pump_trade_event(raw_logs: Any) -> Optional[Dict[str, Any]]:
    """Decode the stable leading fields of Pump.fun's Anchor TradeEvent."""
    if not isinstance(raw_logs, list):
        return None

    for log in raw_logs:
        if not isinstance(log, str) or not log.startswith("Program data: "):
            continue
        try:
            event_bytes = base64.b64decode(
                log[len("Program data: "):].strip(),
                validate=True,
            )
        except (ValueError, TypeError):
            continue

        if len(event_bytes) < PUMP_TRADE_EVENT_MIN_BYTES:
            continue
        is_buy = event_bytes[56]
        if is_buy not in (0, 1):
            continue

        sol_amount_lamports = struct.unpack_from("<Q", event_bytes, 40)[0]
        token_amount_raw = struct.unpack_from("<Q", event_bytes, 48)[0]
        virtual_sol_reserves = struct.unpack_from("<Q", event_bytes, 97)[0]
        virtual_token_reserves = struct.unpack_from("<Q", event_bytes, 105)[0]
        if (
            sol_amount_lamports <= 0
            or token_amount_raw <= 0
            or virtual_sol_reserves <= 0
            or virtual_token_reserves <= 0
        ):
            continue

        return {
            "mint": _base58_encode(event_bytes[8:40]),
            "sol_amount": sol_amount_lamports / LAMPORTS_PER_SOL,
            "token_amount_raw": token_amount_raw,
            "is_buy": bool(is_buy),
            "wallet": _base58_encode(event_bytes[57:89]),
            "trade_timestamp": struct.unpack_from("<q", event_bytes, 89)[0],
            "virtual_sol_reserves": virtual_sol_reserves,
            "virtual_token_reserves": virtual_token_reserves,
            "real_sol_reserves": struct.unpack_from("<Q", event_bytes, 113)[0],
            "real_token_reserves": struct.unpack_from("<Q", event_bytes, 121)[0],
            "price_sol_per_raw_token": (
                virtual_sol_reserves
                / (virtual_token_reserves * LAMPORTS_PER_SOL)
            ),
        }
    return None


def decode_pump_create_event(raw_logs: Any) -> Optional[Dict[str, Any]]:
    """Decode the mint and creation time from Pump.fun's Anchor CreateEvent."""
    if not isinstance(raw_logs, list):
        return None

    for log in raw_logs:
        if not isinstance(log, str) or not log.startswith("Program data: "):
            continue
        try:
            event_bytes = base64.b64decode(
                log[len("Program data: "):].strip(),
                validate=True,
            )
        except (ValueError, TypeError):
            continue
        if len(event_bytes) < PUMP_CREATE_EVENT_MIN_BYTES:
            continue

        offset = 8
        try:
            for _ in range(3):
                length = struct.unpack_from("<I", event_bytes, offset)[0]
                offset += 4 + length
            if offset + 128 + 8 > len(event_bytes):
                continue
            mint = _base58_encode(event_bytes[offset:offset + 32])
            bonding_curve = _base58_encode(event_bytes[offset + 32:offset + 64])
            created_at = struct.unpack_from("<q", event_bytes, offset + 128)[0]
        except struct.error:
            continue
        if created_at <= 0:
            continue
        return {
            "mint": mint,
            "bonding_curve": bonding_curve,
            "created_at": created_at,
        }
    return None


class SupplementaryRpcPool:
    """Failing-over public RPC pool used only for non-streaming read calls."""

    def __init__(
        self,
        endpoints: Optional[Iterable[str]] = None,
        timeout_seconds: float = 8.0,
        min_request_interval_seconds: float = 1.0,
    ) -> None:
        configured_endpoints = list(endpoints or self._configured_endpoints())
        self.endpoints = tuple(
            endpoint.rstrip("/")
            for endpoint in configured_endpoints
            if endpoint and "helius" not in endpoint.lower()
        )
        if not self.endpoints:
            raise ValueError("Supplementary RPC pool requires a non-Helius endpoint")
        self.timeout_seconds = timeout_seconds
        self.min_request_interval_seconds = min_request_interval_seconds
        self._endpoint_cycle = cycle(self.endpoints)
        self._request_id = 0
        self._read_lock = asyncio.Lock()
        self._next_request_at = 0.0
        self._endpoint_retry_at = {
            endpoint: 0.0
            for endpoint in self.endpoints
        }

    @staticmethod
    def _configured_endpoints() -> tuple[str, ...]:
        configured = os.getenv("SUPPLEMENTARY_SOLANA_RPC_URLS", "")
        additional_endpoints = tuple(
            endpoint.strip()
            for endpoint in configured.split(",")
            if endpoint.strip()
        )
        return DEFAULT_SUPPLEMENTARY_RPC_URLS + additional_endpoints

    async def read(self, method: str, params: list[Any]) -> Any:
        if method not in READ_ONLY_RPC_METHODS:
            raise ValueError(f"RPC method is not permitted in supplementary pool: {method}")

        async with self._read_lock:
            failures = []
            for _ in self.endpoints:
                endpoint = next(self._endpoint_cycle)
                retry_at = self._endpoint_retry_at[endpoint]
                if retry_at > time.monotonic():
                    failures.append(f"{endpoint}: cooling down")
                    continue

                delay = self._next_request_at - time.monotonic()
                if delay > 0:
                    await asyncio.sleep(delay)
                self._next_request_at = (
                    time.monotonic() + self.min_request_interval_seconds
                )

                self._request_id += 1
                payload = {
                    "jsonrpc": "2.0",
                    "id": self._request_id,
                    "method": method,
                    "params": params,
                }
                try:
                    response = await asyncio.to_thread(
                        self._post_json,
                        endpoint,
                        payload,
                    )
                    if "error" in response:
                        raise RuntimeError(response["error"])
                    return response.get("result")
                except urllib.error.HTTPError as error:
                    cooldown = self._http_error_cooldown_seconds(error)
                    self._endpoint_retry_at[endpoint] = time.monotonic() + cooldown
                    failures.append(
                        f"{endpoint}: HTTP {error.code}; cooling down for {cooldown:.0f}s"
                    )
                except (OSError, RuntimeError, urllib.error.URLError) as error:
                    self._endpoint_retry_at[endpoint] = time.monotonic() + 10.0
                    failures.append(f"{endpoint}: {error}; cooling down for 10s")

        raise ConnectionError(
            "All supplementary Solana RPC endpoints failed: " + "; ".join(failures)
        )

    @staticmethod
    def _http_error_cooldown_seconds(error: urllib.error.HTTPError) -> float:
        if error.code != 429:
            return 10.0
        retry_after = error.headers.get("Retry-After") if error.headers else None
        try:
            return max(15.0, float(retry_after))
        except (TypeError, ValueError):
            return 30.0

    def _post_json(self, endpoint: str, payload: Dict[str, Any]) -> Dict[str, Any]:
        request = urllib.request.Request(
            endpoint,
            data=json.dumps(payload).encode("utf-8"),
            headers={
                "Content-Type": "application/json",
                "User-Agent": PUBLIC_RPC_USER_AGENT,
            },
            method="POST",
        )
        with urllib.request.urlopen(request, timeout=self.timeout_seconds) as response:
            decoded = json.loads(response.read().decode("utf-8"))
        if not isinstance(decoded, dict):
            raise RuntimeError("Invalid JSON-RPC response")
        return decoded

    async def get_token_metadata(self, mint: str) -> Any:
        return await self.read(
            "getAccountInfo",
            [mint, {"encoding": "jsonParsed", "commitment": "processed"}],
        )

    async def get_account_balance(self, account: str) -> Any:
        return await self.read(
            "getBalance",
            [account, {"commitment": "processed"}],
        )

    async def get_token_supply(self, mint: str) -> Any:
        return await self.read(
            "getTokenSupply",
            [mint, {"commitment": "processed"}],
        )

    async def get_bonding_curve_reserves(self, bonding_curve_account: str) -> Any:
        return await self.read(
            "getAccountInfo",
            [bonding_curve_account, {"encoding": "base64", "commitment": "processed"}],
        )


class PumpFunIngestionStreamer:
    def __init__(
        self,
        ws_url: str = DEFAULT_WS_URL,
        on_event_callback: Optional[EventCallbackType] = None,
        verbose_console: bool = False  # Quiet by default to keep Cockpit HUD clean
    ):
        self.ws_url = ws_url
        self.on_event_callback = on_event_callback
        self.verbose_console = verbose_console
        self.is_running = False
        self.reconnect_delay = 2
        self.max_reconnect_delay = 30
        self.events_processed = 0
        self.launches_detected = 0
        self.trades_detected = 0

    async def connect_and_stream(self):
        """
        Main streaming loop with auto-reconnection and exponential backoff.
        """
        self.is_running = True
        logger.info(f"Connecting to Solana WebSocket endpoint: {self.ws_url}")

        while self.is_running:
            try:
                async with websockets.connect(
                    self.ws_url,
                    ping_interval=20,
                    ping_timeout=20,
                    max_size=10_000_000
                ) as ws:
                    self.reconnect_delay = 2

                    subscription_request = {
                        "jsonrpc": "2.0",
                        "id": 1,
                        "method": "logsSubscribe",
                        "params": [
                            {"mentions": [PUMP_FUN_PROGRAM_ID]},
                            {"commitment": "processed"}
                        ]
                    }

                    await ws.send(json.dumps(subscription_request))
                    await ws.recv()

                    while self.is_running:
                        message = await ws.recv()
                        await self._handle_raw_message(message)

            except (ConnectionClosedError, ConnectionClosedOK) as e:
                logger.warning(f"WebSocket connection dropped: {e}. Reconnecting in {self.reconnect_delay}s...")
                await asyncio.sleep(self.reconnect_delay)
                self.reconnect_delay = min(self.reconnect_delay * 2, self.max_reconnect_delay)
            except Exception as e:
                logger.error(f"Unexpected streaming error: {e}. Retrying in {self.reconnect_delay}s...")
                await asyncio.sleep(self.reconnect_delay)
                self.reconnect_delay = min(self.reconnect_delay * 2, self.max_reconnect_delay)

    async def _handle_raw_message(self, raw_message: Union[str, bytes]):
        """
        Parses incoming JSON-RPC log notifications and extracts token activity.
        """
        try:
            if isinstance(raw_message, bytes):
                raw_message = raw_message.decode("utf-8")

            data = json.loads(raw_message)
            if "params" not in data or "result" not in data["params"]:
                return

            result = data["params"]["result"]
            value = result.get("value", {})
            signature = value.get("signature", "UNKNOWN")
            logs = value.get("logs", [])
            err = value.get("err")

            if err is not None:
                return

            self.events_processed += 1
            is_create = False
            is_buy = False
            is_sell = False

            for log in logs:
                if "Instruction: Create" in log or "Instruction: InitializeMint" in log:
                    is_create = True
                elif "Instruction: Buy" in log:
                    is_buy = True
                elif "Instruction: Sell" in log:
                    is_sell = True

            if is_create:
                event_type = "TOKEN_CREATION"
                self.launches_detected += 1
            elif is_buy:
                event_type = "BUY"
                self.trades_detected += 1
            elif is_sell:
                event_type = "SELL"
                self.trades_detected += 1
            else:
                event_type = "OTHER_TRADE"

            parsed_event: Dict[str, Any] = {
                "source": "pump.fun",
                "timestamp": time.time(),
                "formatted_time": time.strftime("%H:%M:%S", time.localtime()),
                "event_type": event_type,
                "signature": signature,
                "logs_count": len(logs),
                "raw_logs": logs
            }
            trade_event = decode_pump_trade_event(logs)
            if trade_event is not None:
                parsed_event["pump_trade"] = trade_event
            create_event = decode_pump_create_event(logs)
            if create_event is not None:
                parsed_event["pump_create"] = create_event

            if self.verbose_console:
                print(f"[{parsed_event['formatted_time']}] [{event_type:<14}] Sig: {signature[:20]}... | Total: {self.events_processed}")

            if self.on_event_callback:
                if asyncio.iscoroutinefunction(self.on_event_callback):
                    await self.on_event_callback(parsed_event)
                else:
                    self.on_event_callback(parsed_event)

        except Exception as e:
            logger.debug(f"Error parsing log message: {e}")

    def stop(self):
        self.is_running = False
        logger.info("Stopping Ingestion Streamer.")