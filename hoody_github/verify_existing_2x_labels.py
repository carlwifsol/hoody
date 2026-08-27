from __future__ import annotations

import csv
import json
import os
import sqlite3
import sys
import time
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Tuple

import requests
import dotenv

PROJECT_ROOT = Path(__file__).resolve().parent
STORAGE_DIR = PROJECT_ROOT / "storage"
REPORT_DIR = STORAGE_DIR / "research_reports"
DB_PATH = STORAGE_DIR / "candidate_observations.db"

PUMP_AMM_PROGRAM_ID = "pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA"
RAYDIUM_V4_PROGRAM_ID = "675kPX9MHTjS2zt1qfr1NYHuzefQ9XWkZ5r1kV6C77Q"
RAYDIUM_CPMM_PROGRAM_ID = "CPMMoo8L3F4NbTegBCKVN8Gv9bW7qjmT5qV6hKQfP1"
WSOL_MINT = "So11111111111111111111111111111111111111112"

PUMP_BUY = bytes([102, 6, 61, 18, 1, 218, 235, 234])
PUMP_SELL = bytes([51, 230, 133, 164, 1, 127, 131, 173])
PUMP_BUY_EXACT_QUOTE_IN = bytes([198, 46, 21, 82, 180, 217, 232, 112])

B58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"
B58_INDEX = {character: index for index, character in enumerate(B58_ALPHABET)}

dotenv.load_dotenv(PROJECT_ROOT / ".env")

def as_http(url: str) -> str:
    if url.startswith("wss://"):
        return "https://" + url[6:]
    if url.startswith("ws://"):
        return "http://" + url[5:]
    if url.startswith(("https://", "http://")):
        return url
    return "https://" + url

RAW_RPC_URL = (
    os.getenv("SOLANA_RPC_URL")
    or os.getenv("HELIUS_RPC_URL")
    or os.getenv("SOLANA_WS_URL")
    or os.getenv("HELIUS_WS_URL")
    or os.getenv("HELIUS_URL")
    or ""
).strip().strip('"').strip("'").lstrip("=")

RPC_URL = as_http(RAW_RPC_URL) if RAW_RPC_URL else ""
RPC_MIN_INTERVAL_SECONDS = 0.42
RPC_TIMEOUT_SECONDS = 25
MAX_SIGNATURE_PAGES_PER_POOL = 8


def utc_timestamp(value: Optional[float]) -> Optional[str]:
    if value is None:
        return None

    try:
        return datetime.fromtimestamp(
            float(value),
            tz=timezone.utc,
        ).isoformat()
    except (TypeError, ValueError, OSError):
        return None


def numeric(value: Any) -> Optional[float]:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None

    if number != number:
        return None

    if number in (float("inf"), float("-inf")):
        return None

    return number


def b58decode(value: str) -> bytes:
    integer = 0

    for character in value:
        if character not in B58_INDEX:
            raise ValueError(f"Invalid base58 character: {character!r}")
        integer = integer * 58 + B58_INDEX[character]

    raw = integer.to_bytes(
        max(1, (integer.bit_length() + 7) // 8),
        "big",
    )

    padding = len(value) - len(value.lstrip("1"))
    return b"\x00" * padding + raw


def pubkey(key: Any) -> str:
    if isinstance(key, dict):
        return str(key.get("pubkey") or "")
    return str(key or "")


def account_keys(tx: Dict[str, Any]) -> List[str]:
    message = (tx.get("transaction") or {}).get("message") or {}
    keys = [pubkey(key) for key in message.get("accountKeys") or []]

    meta = tx.get("meta") or {}
    loaded = meta.get("loadedAddresses") or {}

    keys.extend(str(key) for key in loaded.get("writable") or [])
    keys.extend(str(key) for key in loaded.get("readonly") or [])

    return keys


def token_balance_map(tx: Dict[str, Any]) -> Dict[int, Dict[str, Any]]:
    meta = tx.get("meta") or {}
    pre = {
        int(row.get("accountIndex")): row
        for row in meta.get("preTokenBalances") or []
        if row.get("accountIndex") is not None
    }
    post = {
        int(row.get("accountIndex")): row
        for row in meta.get("postTokenBalances") or []
        if row.get("accountIndex") is not None
    }

    result: Dict[int, Dict[str, Any]] = {}

    for index in set(pre) | set(post):
        before = pre.get(index) or {}
        after = post.get(index) or {}
        mint = str(after.get("mint") or before.get("mint") or "")

        before_amount = int(
            ((before.get("uiTokenAmount") or {}).get("amount")) or 0
        )
        after_amount = int(
            ((after.get("uiTokenAmount") or {}).get("amount")) or 0
        )
        decimals = int(
            ((after.get("uiTokenAmount") or {}).get("decimals"))
            or ((before.get("uiTokenAmount") or {}).get("decimals"))
            or 0
        )

        result[index] = {
            "mint": mint,
            "owner": str(after.get("owner") or before.get("owner") or ""),
            "before_raw": before_amount,
            "after_raw": after_amount,
            "delta_raw": after_amount - before_amount,
            "decimals": decimals,
        }

    return result


def flattened_instructions(tx: Dict[str, Any]) -> Iterable[Dict[str, Any]]:
    message = (tx.get("transaction") or {}).get("message") or {}

    for instruction in message.get("instructions") or []:
        yield instruction

    meta = tx.get("meta") or {}

    for inner_group in meta.get("innerInstructions") or []:
        for instruction in inner_group.get("instructions") or []:
            yield instruction


def partially_decoded_pump_instruction(
    tx: Dict[str, Any],
    pool: str,
    mint: str,
) -> Optional[Dict[str, Any]]:
    for instruction in flattened_instructions(tx):
        if str(instruction.get("programId") or "") != PUMP_AMM_PROGRAM_ID:
            continue

        accounts = [str(account) for account in instruction.get("accounts") or []]
        encoded_data = str(instruction.get("data") or "")

        if len(accounts) < 9 or not encoded_data:
            continue

        try:
            discriminator = b58decode(encoded_data)[:8]
        except ValueError:
            continue

        if discriminator not in {
            PUMP_BUY,
            PUMP_SELL,
            PUMP_BUY_EXACT_QUOTE_IN,
        }:
            continue

        if accounts[0] != pool:
            continue

        if accounts[3] != mint:
            continue

        if accounts[4] != WSOL_MINT:
            continue

        return {
            "side": (
                "sell"
                if discriminator == PUMP_SELL
                else "buy"
            ),
            "pool": accounts[0],
            "base_mint": accounts[3],
            "quote_mint": accounts[4],
            "pool_base_vault": accounts[7],
            "pool_quote_vault": accounts[8],
            "instruction": (
                "sell"
                if discriminator == PUMP_SELL
                else (
                    "buy_exact_quote_in"
                    if discriminator == PUMP_BUY_EXACT_QUOTE_IN
                    else "buy"
                )
            ),
        }

    return None


def exact_pumpswap_price_point(
    tx: Dict[str, Any],
    pool: str,
    mint: str,
    signature: str,
) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
    instruction = partially_decoded_pump_instruction(tx, pool, mint)

    if instruction is None:
        return None, "NO_EXACT_PUMPSWAP_SWAP_INSTRUCTION"

    keys = account_keys(tx)

    try:
        base_vault_index = keys.index(instruction["pool_base_vault"])
        quote_vault_index = keys.index(instruction["pool_quote_vault"])
    except ValueError:
        return None, "POOL_VAULT_ACCOUNT_INDEX_MISSING"

    balances = token_balance_map(tx)
    base = balances.get(base_vault_index)
    quote = balances.get(quote_vault_index)

    if base is None or quote is None:
        return None, "POOL_VAULT_BALANCE_MISSING"

    if base["mint"] != mint:
        return None, "POOL_BASE_VAULT_MINT_MISMATCH"

    if quote["mint"] != WSOL_MINT:
        return None, "POOL_QUOTE_VAULT_MINT_MISMATCH"

    base_delta_raw = int(base["delta_raw"])
    quote_delta_raw = int(quote["delta_raw"])

    if instruction["side"] == "buy":
        expected_direction = (
            base_delta_raw < 0
            and quote_delta_raw > 0
        )
    else:
        expected_direction = (
            base_delta_raw > 0
            and quote_delta_raw < 0
        )

    if not expected_direction:
        return None, "POOL_VAULT_DIRECTION_MISMATCH"

    base_tokens = abs(base_delta_raw) / (10 ** int(base["decimals"]))
    quote_sol = abs(quote_delta_raw) / (10 ** int(quote["decimals"]))

    if base_tokens <= 0.0 or quote_sol <= 0.0:
        return None, "NON_POSITIVE_POOL_VAULT_DELTA"

    block_time = numeric(tx.get("blockTime"))

    if block_time is None:
        return None, "BLOCK_TIME_MISSING"

    return {
        "signature": signature,
        "timestamp": block_time,
        "side": instruction["side"],
        "instruction": instruction["instruction"],
        "pool_base_vault": instruction["pool_base_vault"],
        "pool_quote_vault": instruction["pool_quote_vault"],
        "base_delta_tokens": base_tokens,
        "quote_delta_sol": quote_sol,
        "price_sol_per_token": quote_sol / base_tokens,
        "price_source": "PUMPSWAP_EXACT_POOL_VAULT_DELTA",
    }, None


class RpcClient:
    def __init__(self, url: str) -> None:
        self.url = url
        self.last_request_at = 0.0
        self.transaction_cache: Dict[str, Optional[Dict[str, Any]]] = {}

    def request(self, method: str, params: List[Any]) -> Any:
        if not self.url:
            raise RuntimeError(
                "SOLANA_RPC_URL or HELIUS_RPC_URL is not set."
            )

        elapsed = time.monotonic() - self.last_request_at
        wait_seconds = RPC_MIN_INTERVAL_SECONDS - elapsed

        if wait_seconds > 0.0:
            time.sleep(wait_seconds)

        payload = {
            "jsonrpc": "2.0",
            "id": 1,
            "method": method,
            "params": params,
        }

        for attempt in range(7):
            try:
                self.last_request_at = time.monotonic()

                response = requests.post(
                    self.url,
                    json=payload,
                    timeout=RPC_TIMEOUT_SECONDS,
                )

                if response.status_code == 429:
                    retry_after = float(
                        response.headers.get("Retry-After", 0) or 0
                    )
                    time.sleep(max(retry_after, min(30.0, 2.0 ** attempt)))
                    continue

                response.raise_for_status()
                body = response.json()

                if body.get("error"):
                    raise RuntimeError(body["error"])

                return body.get("result")

            except Exception:
                if attempt == 6:
                    return None
                time.sleep(min(15.0, 1.5 ** attempt))

        return None

    def get_transaction(
        self,
        signature: str,
    ) -> Optional[Dict[str, Any]]:
        if signature in self.transaction_cache:
            return self.transaction_cache[signature]

        result = self.request(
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

        self.transaction_cache[signature] = (
            result if isinstance(result, dict) else None
        )

        return self.transaction_cache[signature]

    def pool_signatures(
        self,
        pool: str,
        start_timestamp: float,
        end_timestamp: float,
    ) -> Tuple[List[Dict[str, Any]], Optional[str]]:
        before: Optional[str] = None
        selected: List[Dict[str, Any]] = []

        for _ in range(MAX_SIGNATURE_PAGES_PER_POOL):
            options: Dict[str, Any] = {
                "limit": 1000,
                "commitment": "confirmed",
            }

            if before:
                options["before"] = before

            result = self.request(
                "getSignaturesForAddress",
                [pool, options],
            )

            if not isinstance(result, list):
                return [], "POOL_SIGNATURE_QUERY_UNAVAILABLE"

            if not result:
                break

            reached_before_window = False

            for row in result:
                block_time = numeric(row.get("blockTime"))

                if block_time is None:
                    continue

                if block_time < start_timestamp:
                    reached_before_window = True
                    break

                if start_timestamp <= block_time <= end_timestamp:
                    selected.append(row)

            if reached_before_window or len(result) < 1000:
                break

            before = str(result[-1].get("signature") or "")

            if not before:
                break

        return selected, None


def load_reported_positives() -> List[Dict[str, Any]]:
    uri = f"file:{DB_PATH.as_posix()}?mode=ro"

    with sqlite3.connect(uri, uri=True) as connection:
        connection.row_factory = sqlite3.Row

        rows = connection.execute(
            """
            SELECT
                mint,
                snapshot_timestamp,
                entry_price,
                peak_multiple_300s,
                raw_telemetry_json
            FROM candidate_observations
            WHERE observation_status = 'LABELED'
              AND hit_200x_300s = 1
              AND price_300s IS NOT NULL
              AND raw_telemetry_json LIKE '%collection_subscription_ready_at%'
            ORDER BY snapshot_timestamp
            """
        ).fetchall()

    candidates: List[Dict[str, Any]] = []

    for row in rows:
        item = dict(row)

        try:
            telemetry = json.loads(item["raw_telemetry_json"] or "{}")
        except json.JSONDecodeError:
            telemetry = {}

        pool = str(
            telemetry.get("collection_pool")
            or telemetry.get("pool")
            or ""
        )
        destination = str(
            telemetry.get("collection_destination")
            or telemetry.get("destination")
            or ""
        )
        graduation_time = numeric(
            telemetry.get("collection_graduated_at")
            or telemetry.get("graduated_at")
        )

        candidates.append(
            {
                "mint": str(item["mint"]),
                "pool": pool,
                "destination": destination,
                "snapshot_timestamp": float(item["snapshot_timestamp"]),
                "graduated_at": graduation_time,
                "stored_entry_price": numeric(item["entry_price"]),
                "stored_peak_multiple_300s": numeric(
                    item["peak_multiple_300s"]
                ),
            }
        )

    return candidates


def verify_candidate(
    candidate: Dict[str, Any],
    rpc: RpcClient,
) -> Dict[str, Any]:
    mint = candidate["mint"]
    pool = candidate["pool"]
    destination = candidate["destination"]
    snapshot = float(candidate["snapshot_timestamp"])
    end_timestamp = snapshot + 300.0
    graduation = candidate["graduated_at"]

    result: Dict[str, Any] = {
        **candidate,
        "snapshot_utc": utc_timestamp(snapshot),
        "window_end_utc": utc_timestamp(end_timestamp),
        "classification": None,
        "classification_reason": None,
        "pool_signature_count": 0,
        "exact_swap_count": 0,
        "exact_price_point_count": 0,
        "rejected_reason_counts": {},
        "verified_entry_price": None,
        "verified_peak_price": None,
        "verified_peak_multiple_300s": None,
        "verified_hit_200x_300s": None,
        "verified_peak_signature": None,
        "verified_peak_timestamp_utc": None,
    }

    if not pool:
        result["classification"] = "UNRESOLVED_RPC_DATA"
        result["classification_reason"] = "POOL_MISSING_FROM_TELEMETRY"
        return result

    if destination != "PUMPSWAP":
        result["classification"] = "UNRESOLVED_RPC_DATA"
        result["classification_reason"] = (
            f"EXACT_{destination or 'UNKNOWN'}_DECODER_NOT_IMPLEMENTED"
        )
        return result

    start_for_anchor = (
        graduation
        if graduation is not None
        else snapshot - 120.0
    )

    signatures, error = rpc.pool_signatures(
        pool=pool,
        start_timestamp=float(start_for_anchor),
        end_timestamp=end_timestamp,
    )

    if error:
        result["classification"] = "UNRESOLVED_RPC_DATA"
        result["classification_reason"] = error
        return result

    result["pool_signature_count"] = len(signatures)

    points: List[Dict[str, Any]] = []
    rejection_counts: Dict[str, int] = defaultdict(int)

    for signature_row in reversed(signatures):
        signature = str(signature_row.get("signature") or "")

        if not signature:
            continue

        tx = rpc.get_transaction(signature)

        if tx is None:
            rejection_counts["TRANSACTION_UNAVAILABLE"] += 1
            continue

        if (tx.get("meta") or {}).get("err") is not None:
            rejection_counts["TRANSACTION_ERROR"] += 1
            continue

        point, reject_reason = exact_pumpswap_price_point(
            tx=tx,
            pool=pool,
            mint=mint,
            signature=signature,
        )

        if point is None:
            rejection_counts[str(reject_reason)] += 1
            continue

        result["exact_swap_count"] += 1
        points.append(point)

    result["rejected_reason_counts"] = dict(rejection_counts)
    result["exact_price_point_count"] = len(points)

    anchor_points = [
        point
        for point in points
        if point["timestamp"] <= snapshot
    ]

    forward_points = [
        point
        for point in points
        if snapshot <= point["timestamp"] <= end_timestamp
    ]

    if not anchor_points:
        result["classification"] = "UNRESOLVED_RPC_DATA"
        result["classification_reason"] = "NO_EXACT_PRICE_AT_OR_BEFORE_SNAPSHOT"
        return result

    if not forward_points:
        result["classification"] = "UNRESOLVED_RPC_DATA"
        result["classification_reason"] = "NO_EXACT_POST_SNAPSHOT_PRICE_POINT"
        return result

    entry_point = max(
        anchor_points,
        key=lambda point: point["timestamp"],
    )
    peak_point = max(
        forward_points,
        key=lambda point: point["price_sol_per_token"],
    )

    verified_entry = float(entry_point["price_sol_per_token"])
    verified_peak = float(peak_point["price_sol_per_token"])
    verified_multiple = verified_peak / verified_entry

    result.update(
        {
            "verified_entry_price": verified_entry,
            "verified_peak_price": verified_peak,
            "verified_peak_multiple_300s": verified_multiple,
            "verified_hit_200x_300s": int(
                verified_multiple >= 2.0
            ),
            "verified_peak_signature": peak_point["signature"],
            "verified_peak_timestamp_utc": utc_timestamp(
                peak_point["timestamp"]
            ),
            "verified_entry_signature": entry_point["signature"],
            "verified_entry_timestamp_utc": utc_timestamp(
                entry_point["timestamp"]
            ),
        }
    )

    if verified_multiple >= 2.0:
        result["classification"] = "VERIFIED_2X"
        result["classification_reason"] = "EXACT_POOL_VAULT_PRICE_PATH"
    else:
        result["classification"] = "NOT_VERIFIED_2X"
        result["classification_reason"] = "EXACT_POOL_VAULT_PEAK_BELOW_2X"

    return result


def write_reports(results: List[Dict[str, Any]]) -> Tuple[Path, Path]:
    REPORT_DIR.mkdir(parents=True, exist_ok=True)

    timestamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    csv_path = REPORT_DIR / f"verified_2x_labels_{timestamp}.csv"
    json_path = REPORT_DIR / f"verified_2x_summary_{timestamp}.json"

    fieldnames = [
        "mint",
        "pool",
        "destination",
        "snapshot_timestamp",
        "snapshot_utc",
        "graduated_at",
        "stored_entry_price",
        "stored_peak_multiple_300s",
        "pool_signature_count",
        "exact_swap_count",
        "exact_price_point_count",
        "verified_entry_price",
        "verified_entry_signature",
        "verified_entry_timestamp_utc",
        "verified_peak_price",
        "verified_peak_multiple_300s",
        "verified_hit_200x_300s",
        "verified_peak_signature",
        "verified_peak_timestamp_utc",
        "classification",
        "classification_reason",
        "rejected_reason_counts",
    ]

    with csv_path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=fieldnames)
        writer.writeheader()

        for result in results:
            row = {
                key: result.get(key)
                for key in fieldnames
            }
            row["rejected_reason_counts"] = json.dumps(
                row["rejected_reason_counts"] or {},
                sort_keys=True,
            )
            writer.writerow(row)

    classifications = defaultdict(int)

    for result in results:
        classifications[str(result["classification"])] += 1

    verified = [
        result
        for result in results
        if result["classification"] == "VERIFIED_2X"
    ]

    unresolved = [
        result
        for result in results
        if result["classification"] == "UNRESOLVED_RPC_DATA"
    ]

    invalid = [
        result
        for result in results
        if result["classification"] == "NOT_VERIFIED_2X"
    ]

    verified_baseline = (
        len(verified) / len(results)
        if results
        else 0.0
    )

    top_verified = sorted(
        verified,
        key=lambda item: float(
            item["verified_peak_multiple_300s"] or 0.0
        ),
        reverse=True,
    )[:25]

    summary = {
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "source_database": str(DB_PATH),
        "reported_positive_count": len(results),
        "verified_positive_count": len(verified),
        "invalid_positive_count": len(invalid),
        "unresolved_count": len(unresolved),
        "verified_hit_2x_300s_lower_bound": verified_baseline,
        "classification_counts": dict(classifications),
        "top_verified_multipliers": [
            {
                "mint": item["mint"],
                "pool": item["pool"],
                "stored_peak_multiple_300s": item[
                    "stored_peak_multiple_300s"
                ],
                "verified_peak_multiple_300s": item[
                    "verified_peak_multiple_300s"
                ],
                "verified_entry_price": item["verified_entry_price"],
                "verified_peak_price": item["verified_peak_price"],
                "verified_peak_signature": item[
                    "verified_peak_signature"
                ],
                "verified_peak_timestamp_utc": item[
                    "verified_peak_timestamp_utc"
                ],
            }
            for item in top_verified
        ],
        "reports": {
            "csv": str(csv_path),
            "json": str(json_path),
        },
    }

    with json_path.open("w", encoding="utf-8") as handle:
        json.dump(summary, handle, indent=2)

    return csv_path, json_path


def main() -> int:
    if not DB_PATH.exists():
        print(f"Database not found: {DB_PATH}")
        return 1

    if not RPC_URL:
        print(
            "Set SOLANA_RPC_URL or HELIUS_RPC_URL before running this script."
        )
        return 1

    candidates = load_reported_positives()

    if not candidates:
        print("No audited rows currently labeled hit_200x_300s = 1.")
        return 0

    print(
        f"Verifying {len(candidates)} reported 2x/300s positives "
        "using exact PumpSwap pool-vault deltas..."
    )

    rpc = RpcClient(RPC_URL)
    results: List[Dict[str, Any]] = []

    for index, candidate in enumerate(candidates, start=1):
        print(
            f"[{index}/{len(candidates)}] "
            f"{candidate['mint']} | {candidate['destination']} | "
            f"stored={candidate['stored_peak_multiple_300s']:.6f}x"
        )

        result = verify_candidate(candidate, rpc)
        results.append(result)

        print(
            f"  -> {result['classification']} | "
            f"verified_peak={result['verified_peak_multiple_300s']} | "
            f"exact_points={result['exact_price_point_count']}"
        )

    csv_path, json_path = write_reports(results)

    verified_count = sum(
        result["classification"] == "VERIFIED_2X"
        for result in results
    )
    invalid_count = sum(
        result["classification"] == "NOT_VERIFIED_2X"
        for result in results
    )
    unresolved_count = sum(
        result["classification"] == "UNRESOLVED_RPC_DATA"
        for result in results
    )

    print()
    print("=== VERIFICATION COMPLETE ===")
    print(
        {
            "reported_positive_count": len(results),
            "verified_positive_count": verified_count,
            "invalid_positive_count": invalid_count,
            "unresolved_count": unresolved_count,
            "verified_hit_2x_300s_lower_bound": (
                verified_count / len(results)
            ),
            "csv_report": str(csv_path),
            "json_summary": str(json_path),
        }
    )

    return 0


if __name__ == "__main__":
    sys.exit(main())