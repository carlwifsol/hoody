"""Helius historical Pump.fun reserve-price replay provider."""

from __future__ import annotations

import base64
import json
import logging
import os
import struct
import time
from typing import Any, Dict, Iterable, List, Optional, Sequence, Set
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from src.network.position_reconciler import (
    HistoricalPriceEvent,
)

logger = logging.getLogger("helius_historical_price_provider")

LAMPORTS_PER_SOL = 1_000_000_000.0
PUMP_TOKEN_BASE_UNITS = 1_000_000.0
B58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"


def b58encode(value: bytes) -> str:
    number = int.from_bytes(value, "big")
    encoded: List[str] = []

    while number > 0:
        number, remainder = divmod(number, 58)
        encoded.append(B58_ALPHABET[remainder])

    leading_zeroes = 0
    for byte in value:
        if byte != 0:
            break
        leading_zeroes += 1

    return ("1" * leading_zeroes) + "".join(reversed(encoded))


class HeliusHistoricalPriceProvider:
    """
    Fetches post-shutdown Pump.fun trade events from Helius archival RPC.

    Each event price is derived from the Pump TradeEvent post-trade virtual
    reserve snapshot, not from aggregate trade volume.
    """

    def __init__(
        self,
        rpc_url: Optional[str] = None,
        timeout_seconds: float = 20.0,
        max_signature_pages: int = 20,
    ) -> None:
        self.rpc_url = self._resolve_rpc_url(rpc_url)
        self.timeout_seconds = float(timeout_seconds)
        self.max_signature_pages = int(max_signature_pages)
        self._request_id = 0

    @staticmethod
    def _resolve_rpc_url(
        rpc_url: Optional[str],
    ) -> str:
        raw_url = (
            rpc_url
            or os.getenv("HELIUS_RPC_URL")
            or os.getenv("SOLANA_RPC_URL")
            or os.getenv("SOLANA_WS_URL")
            or os.getenv("HELIUS_WS_URL")
            or ""
        ).strip()

        if raw_url.startswith("wss://"):
            raw_url = raw_url.replace(
                "wss://",
                "https://",
                1,
            )
        elif raw_url.startswith("ws://"):
            raw_url = raw_url.replace(
                "ws://",
                "http://",
                1,
            )

        return raw_url.rstrip("/")

    def _rpc(
        self,
        method: str,
        params: List[Any],
    ) -> Any:
        if not self.rpc_url:
            raise RuntimeError(
                "No Helius HTTP RPC endpoint configured. "
                "Set HELIUS_RPC_URL or SOLANA_RPC_URL."
            )

        self._request_id += 1

        payload = {
            "jsonrpc": "2.0",
            "id": self._request_id,
            "method": method,
            "params": params,
        }

        request = Request(
            self.rpc_url,
            data=json.dumps(payload).encode("utf-8"),
            headers={
                "Content-Type": "application/json",
            },
            method="POST",
        )

        max_attempts = 4
        backoff_base = 2.0
        response_payload: Optional[Dict[str, Any]] = None

        for attempt in range(1, max_attempts + 1):
            try:
                with urlopen(
                    request,
                    timeout=self.timeout_seconds,
                ) as response:
                    response_payload = json.loads(
                        response.read().decode("utf-8")
                    )
                break
            except HTTPError as error:
                if error.code == 429 and attempt < max_attempts:
                    retry_after = None
                    try:
                        header_val = error.headers.get("Retry-After")
                        if header_val:
                            retry_after = float(header_val)
                    except Exception:
                        pass

                    sleep_seconds = (
                        retry_after
                        if retry_after is not None
                        else (backoff_base ** (attempt - 1))
                    )

                    logger.warning(
                        "[HELIUS_RATE_LIMIT] HTTP 429 during %s (attempt %d/%d). Retrying in %.1fs...",
                        method,
                        attempt,
                        max_attempts,
                        sleep_seconds,
                    )
                    time.sleep(sleep_seconds)
                    continue

                raise RuntimeError(
                    f"Helius HTTP {error.code} during {method}"
                ) from error
            except URLError as error:
                raise RuntimeError(
                    f"Helius transport failure during {method}: {error}"
                ) from error

        if not isinstance(response_payload, dict):
            raise RuntimeError(
                f"Helius RPC {method} failed: Invalid or empty response payload."
            )

        if "error" in response_payload:
            raise RuntimeError(
                f"Helius RPC {method} failed: "
                f"{response_payload['error']}"
            )

        return response_payload.get("result")

    def _fetch_signatures_since(
        self,
        mint: str,
        since_timestamp: float,
    ) -> List[Dict[str, Any]]:
        signatures: List[Dict[str, Any]] = []
        before_signature: Optional[str] = None

        for _ in range(self.max_signature_pages):
            options: Dict[str, Any] = {
                "limit": 1000,
            }

            if before_signature:
                options["before"] = before_signature

            page = self._rpc(
                "getSignaturesForAddress",
                [
                    mint,
                    options,
                ],
            )

            if not page:
                break

            oldest_timestamp: Optional[float] = None

            for row in page:
                block_time = row.get("blockTime")

                if block_time is None:
                    continue

                event_timestamp = float(block_time)

                if oldest_timestamp is None:
                    oldest_timestamp = event_timestamp
                else:
                    oldest_timestamp = min(
                        oldest_timestamp,
                        event_timestamp,
                    )

                if event_timestamp >= since_timestamp:
                    signatures.append(row)

            before_signature = page[-1].get("signature")

            if not before_signature:
                break

            if (
                oldest_timestamp is not None
                and oldest_timestamp < since_timestamp
            ):
                break

        return signatures

    def _fetch_transaction(
        self,
        signature: str,
    ) -> Optional[Dict[str, Any]]:
        result = self._rpc(
            "getTransaction",
            [
                signature,
                {
                    "encoding": "json",
                    "commitment": "confirmed",
                    "maxSupportedTransactionVersion": 0,
                },
            ],
        )

        return result if isinstance(result, dict) else None

    @staticmethod
    def _decode_matching_trade_events(
        transaction: Dict[str, Any],
        expected_mints: Set[str],
        fallback_timestamp: float,
    ) -> Iterable[HistoricalPriceEvent]:
        metadata = transaction.get("meta") or {}
        logs = metadata.get("logMessages") or []

        transaction_timestamp = float(
            transaction.get(
                "blockTime",
                fallback_timestamp,
            )
            or fallback_timestamp
        )

        for log in logs:
            if not isinstance(log, str):
                continue

            if not log.startswith("Program data: "):
                continue

            try:
                encoded = log[len("Program data: "):].strip()
                event_bytes = base64.b64decode(encoded)

                # TradeEvent minimum:
                # discriminator(8), mint(32), SOL amount(8), token amount(8),
                # is_buy(1), user(32), timestamp(8), virtual SOL(8),
                # virtual token(8)
                if len(event_bytes) < 113:
                    continue

                mint = b58encode(
                    event_bytes[8:40]
                )

                if mint not in expected_mints:
                    continue

                is_buy = event_bytes[56]
                if is_buy not in (0, 1):
                    continue

                event_timestamp = struct.unpack(
                    "<q",
                    event_bytes[89:97],
                )[0]

                virtual_sol_lamports = struct.unpack(
                    "<Q",
                    event_bytes[97:105],
                )[0]

                virtual_token_base_units = struct.unpack(
                    "<Q",
                    event_bytes[105:113],
                )[0]

                if (
                    virtual_sol_lamports <= 0
                    or virtual_token_base_units <= 0
                ):
                    continue

                price_sol = (
                    (virtual_sol_lamports / LAMPORTS_PER_SOL)
                    / (
                        virtual_token_base_units
                        / PUMP_TOKEN_BASE_UNITS
                    )
                )

                if price_sol <= 0.0:
                    continue

                yield HistoricalPriceEvent(
                    timestamp=(
                        float(event_timestamp)
                        if event_timestamp > 0
                        else transaction_timestamp
                    ),
                    mint=mint,
                    price=price_sol,
                    virtual_sol_reserves=(
                        virtual_sol_lamports
                        / LAMPORTS_PER_SOL
                    ),
                    source="HELIUS_PUMP_TRADE_EVENT",
                )

            except (
                ValueError,
                struct.error,
                TypeError,
            ):
                continue

    def fetch_price_events(
        self,
        mints: Sequence[str],
        since_timestamp: float,
    ) -> Iterable[HistoricalPriceEvent]:
        expected_mints = {
            str(mint)
            for mint in mints
            if str(mint)
        }

        if not expected_mints:
            return []

        signatures: Dict[str, Dict[str, Any]] = {}

        for mint in sorted(expected_mints):
            mint_signatures = self._fetch_signatures_since(
                mint=mint,
                since_timestamp=float(since_timestamp),
            )

            for row in mint_signatures:
                signature = row.get("signature")

                if signature:
                    signatures[str(signature)] = row

        events: List[HistoricalPriceEvent] = []

        for signature, signature_row in signatures.items():
            transaction = self._fetch_transaction(
                signature
            )

            if transaction is None:
                raise RuntimeError(
                    f"Helius returned no transaction for {signature}"
                )

            fallback_timestamp = float(
                signature_row.get(
                    "blockTime",
                    since_timestamp,
                )
                or since_timestamp
            )

            events.extend(
                self._decode_matching_trade_events(
                    transaction=transaction,
                    expected_mints=expected_mints,
                    fallback_timestamp=fallback_timestamp,
                )
            )

            time.sleep(1.0)  # Avoid Helius rate limits

        events.sort(
            key=lambda event: (
                float(event.timestamp),
                event.mint,
            )
        )

        logger.info(
            "[HELIUS_HISTORY] Reconstructed %d Pump reserve-price "
            "events for %d restored mints.",
            len(events),
            len(expected_mints),
        )

        return events