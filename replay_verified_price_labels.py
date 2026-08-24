from __future__ import annotations

import argparse
import csv
import hashlib
import json
import math
import os
import sqlite3
import sys
import threading
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Sequence, Tuple

import dotenv
import requests


PROJECT_ROOT = Path(__file__).resolve().parent
STORAGE_DIR = PROJECT_ROOT / "storage"
REPORT_DIR = STORAGE_DIR / "research_reports"
DB_PATH = STORAGE_DIR / "candidate_observations.db"

OFFICIAL_IDL_PATH = (
    PROJECT_ROOT
    / "vendor"
    / "pump-public-docs"
    / "idl"
    / "pump_amm.json"
)

OFFICIAL_DOCS_REPOSITORY = (
    PROJECT_ROOT
    / "vendor"
    / "pump-public-docs"
)

PUMP_AMM_PROGRAM_ID = "pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA"
WSOL_MINT = "So11111111111111111111111111111111111111112"

RAYDIUM_V4_PROGRAM_ID = "675kPX9MHTjS2zt1qfr1NYHuzefQ9XWkZ5r1kV6C77Q"
RAYDIUM_CPMM_PROGRAM_ID = "CPMMoo8L3F4NbTegBCKVN8Gv9bW7qjmT5qV6hKQfP1"

RPC_TIMEOUT_SECONDS = 25
RPC_REQUESTS_PER_SECOND = 5.0
RPC_MAX_RETRIES = 6
POOL_SIGNATURE_PAGE_LIMIT = 1_000
MAX_SIGNATURE_PAGES_PER_POOL = 4
DEFAULT_WORKERS = 4

RESULT_FIELDS = [
    "mint",
    "pool",
    "destination",
    "snapshot_timestamp",
    "snapshot_utc",
    "window_end_timestamp",
    "window_end_utc",
    "graduated_at",
    "stored_entry_price",
    "stored_peak_multiple_300s",
    "reported_hit_200x_300s",
    "classification",
    "classification_reason",
    "pool_signature_count",
    "transaction_count",
    "exact_pumpswap_instruction_count",
    "exact_price_point_count",
    "verified_entry_price",
    "verified_entry_signature",
    "verified_entry_timestamp",
    "verified_entry_utc",
    "verified_peak_price_300s",
    "verified_peak_signature",
    "verified_peak_timestamp",
    "verified_peak_utc",
    "verified_peak_multiple_300s",
    "verified_hit_125x_300s",
    "verified_hit_150x_300s",
    "verified_hit_200x_300s",
    "verified_hit_300x_300s",
    "verified_hit_500x_300s",
    "idl_program_address",
    "idl_commit",
    "idl_sha256",
    "rejected_reason_counts",
]

POINT_FIELDS = [
    "mint",
    "pool",
    "destination",
    "snapshot_timestamp",
    "signature",
    "timestamp",
    "timestamp_utc",
    "instruction_name",
    "side",
    "pool_base_vault",
    "pool_quote_vault",
    "base_vault_delta_tokens",
    "quote_vault_delta_sol",
    "price_sol_per_token",
    "idl_commit",
    "idl_sha256",
]


def as_http(url: str) -> str:
    if url.startswith("wss://"):
        return "https://" + url[6:]
    if url.startswith("ws://"):
        return "http://" + url[5:]
    if url.startswith(("https://", "http://")):
        return url
    return "https://" + url


def utc(value: Any) -> Optional[str]:
    try:
        timestamp = float(value)
    except (TypeError, ValueError):
        return None

    if not math.isfinite(timestamp) or timestamp <= 0.0:
        return None

    return datetime.fromtimestamp(
        timestamp,
        tz=timezone.utc,
    ).isoformat()


def finite(value: Any) -> Optional[float]:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None

    if not math.isfinite(number):
        return None

    return number


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()

    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(block)

    return digest.hexdigest()


def git_commit(repository: Path) -> Optional[str]:
    head = repository / ".git" / "shallow"

    try:
        import subprocess

        result = subprocess.run(
            ["git", "-C", str(repository), "rev-parse", "HEAD"],
            check=False,
            capture_output=True,
            text=True,
            timeout=15,
        )

        if result.returncode == 0:
            commit = result.stdout.strip()
            return commit or None
    except Exception:
        pass

    if head.exists():
        try:
            return head.read_text(encoding="utf-8").strip() or None
        except Exception:
            return None

    return None


def pubkey(value: Any) -> str:
    if isinstance(value, dict):
        return str(value.get("pubkey") or "")
    return str(value or "")


class RpcClient:
    def __init__(self, endpoint: str) -> None:
        self.endpoint = endpoint
        self._next_request_at = 0.0
        self._rate_lock = threading.Lock()
        self._transaction_cache: Dict[str, Optional[Dict[str, Any]]] = {}
        self._cache_lock = threading.Lock()

    def _wait_turn(self) -> None:
        with self._rate_lock:
            interval = 1.0 / RPC_REQUESTS_PER_SECOND
            now = time.monotonic()
            wait_seconds = max(0.0, self._next_request_at - now)

            if wait_seconds > 0.0:
                time.sleep(wait_seconds)

            self._next_request_at = time.monotonic() + interval

    def request(self, method: str, params: List[Any]) -> Any:
        payload = {
            "jsonrpc": "2.0",
            "id": 1,
            "method": method,
            "params": params,
        }

        for attempt in range(RPC_MAX_RETRIES):
            self._wait_turn()

            try:
                response = requests.post(
                    self.endpoint,
                    json=payload,
                    timeout=RPC_TIMEOUT_SECONDS,
                )

                if response.status_code == 429:
                    retry_after = finite(
                        response.headers.get("Retry-After")
                    ) or 0.0

                    time.sleep(
                        max(
                            retry_after,
                            min(30.0, 1.5 ** (attempt + 1)),
                        )
                    )
                    continue

                response.raise_for_status()
                body = response.json()

                if body.get("error"):
                    return None

                return body.get("result")

            except Exception:
                if attempt == RPC_MAX_RETRIES - 1:
                    return None

                time.sleep(min(15.0, 1.5 ** (attempt + 1)))

        return None

    def get_transaction(
        self,
        signature: str,
    ) -> Optional[Dict[str, Any]]:
        with self._cache_lock:
            if signature in self._transaction_cache:
                return self._transaction_cache[signature]

        result = self.request(
            "getTransaction",
            [
                signature,
                {
                    "encoding": "jsonParsed",
                    "commitment": "finalized",
                    "maxSupportedTransactionVersion": 0,
                },
            ],
        )

        transaction = result if isinstance(result, dict) else None

        with self._cache_lock:
            self._transaction_cache[signature] = transaction

        return transaction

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
                "limit": POOL_SIGNATURE_PAGE_LIMIT,
                "commitment": "finalized",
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

            reached_start = False

            for row in result:
                block_time = finite(row.get("blockTime"))

                if block_time is None:
                    continue

                if block_time < start_timestamp:
                    reached_start = True
                    break

                if start_timestamp <= block_time <= end_timestamp:
                    selected.append(row)

            if reached_start or len(result) < POOL_SIGNATURE_PAGE_LIMIT:
                break

            before = str(result[-1].get("signature") or "")

            if not before:
                break

        return selected, None


class OfficialPumpAmmIdl:
    def __init__(
        self,
        path: Path,
        commit: Optional[str],
    ) -> None:
        self.path = path
        self.commit = commit
        self.sha256 = sha256_file(path)

        with path.open("r", encoding="utf-8") as handle:
            self.raw = json.load(handle)

        self.address = str(self.raw.get("address") or "")

        if self.address != PUMP_AMM_PROGRAM_ID:
            raise RuntimeError(
                "Pinned pump_amm.json program address does not match "
                f"expected PumpSwap program: {self.address}"
            )

        self.instructions_by_discriminator: Dict[
            Tuple[int, ...],
            Dict[str, Any],
        ] = {}

        for instruction in self.raw.get("instructions") or []:
            discriminator = instruction.get("discriminator") or []

            if len(discriminator) != 8:
                continue

            self.instructions_by_discriminator[
                tuple(int(byte) for byte in discriminator)
            ] = instruction

    @staticmethod
    def b58decode(value: str) -> bytes:
        alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"
        index = {character: position for position, character in enumerate(alphabet)}

        number = 0

        for character in value:
            if character not in index:
                raise ValueError("Invalid base58 instruction data")

            number = number * 58 + index[character]

        raw = number.to_bytes(
            max(1, (number.bit_length() + 7) // 8),
            "big",
        )

        padding = len(value) - len(value.lstrip("1"))
        return b"\x00" * padding + raw

    @staticmethod
    def flatten_accounts(
        accounts: Sequence[Dict[str, Any]],
        prefix: str = "",
    ) -> List[Dict[str, Any]]:
        output: List[Dict[str, Any]] = []

        for account in accounts:
            name = str(account.get("name") or "")
            qualified_name = f"{prefix}.{name}" if prefix else name

            nested = account.get("accounts")

            if isinstance(nested, list):
                output.extend(
                    OfficialPumpAmmIdl.flatten_accounts(
                        nested,
                        qualified_name,
                    )
                )
            else:
                output.append(
                    {
                        "name": qualified_name,
                        "writable": account.get("writable"),
                        "signer": account.get("signer"),
                    }
                )

        return output

    def instruction_from_data(
        self,
        encoded_data: str,
    ) -> Optional[Dict[str, Any]]:
        try:
            discriminator = tuple(
                self.b58decode(encoded_data)[:8]
            )
        except (TypeError, ValueError):
            return None

        return self.instructions_by_discriminator.get(discriminator)

    def named_instruction_accounts(
        self,
        instruction: Dict[str, Any],
        resolved_accounts: Sequence[str],
    ) -> Optional[Dict[str, str]]:
        idl_accounts = self.flatten_accounts(
            instruction.get("accounts") or []
        )

        if len(resolved_accounts) < len(idl_accounts):
            return None

        return {
            str(idl_account["name"]): str(resolved_accounts[index])
            for index, idl_account in enumerate(idl_accounts)
        }


def full_account_keys(tx: Dict[str, Any]) -> List[str]:
    message = (tx.get("transaction") or {}).get("message") or {}

    keys = [
        pubkey(key)
        for key in message.get("accountKeys") or []
    ]

    loaded = (tx.get("meta") or {}).get("loadedAddresses") or {}

    keys.extend(str(key) for key in loaded.get("writable") or [])
    keys.extend(str(key) for key in loaded.get("readonly") or [])

    return keys


def resolve_instruction_accounts(
    instruction: Dict[str, Any],
    keys: Sequence[str],
) -> List[str]:
    raw_accounts = instruction.get("accounts") or []
    resolved: List[str] = []

    for account in raw_accounts:
        if isinstance(account, int):
            if 0 <= account < len(keys):
                resolved.append(keys[account])
            else:
                return []
        else:
            resolved.append(str(account))

    return resolved


def instruction_program_id(
    instruction: Dict[str, Any],
    keys: Sequence[str],
) -> str:
    explicit = instruction.get("programId")

    if explicit:
        return str(explicit)

    program_index = instruction.get("programIdIndex")

    if isinstance(program_index, int) and 0 <= program_index < len(keys):
        return keys[program_index]

    return ""


def top_level_instructions(
    tx: Dict[str, Any],
) -> Iterable[Dict[str, Any]]:
    message = (tx.get("transaction") or {}).get("message") or {}

    for instruction in message.get("instructions") or []:
        yield instruction


def token_balance_map(
    tx: Dict[str, Any],
) -> Dict[int, Dict[str, Any]]:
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

    for account_index in set(pre) | set(post):
        before = pre.get(account_index) or {}
        after = post.get(account_index) or {}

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

        result[account_index] = {
            "mint": str(after.get("mint") or before.get("mint") or ""),
            "before_raw": before_amount,
            "after_raw": after_amount,
            "delta_raw": after_amount - before_amount,
            "decimals": decimals,
        }

    return result


def exact_pumpswap_price_points(
    tx: Dict[str, Any],
    candidate: Dict[str, Any],
    idl: OfficialPumpAmmIdl,
    signature: str,
) -> Tuple[List[Dict[str, Any]], Counter[str]]:
    points: List[Dict[str, Any]] = []
    rejected: Counter[str] = Counter()

    pool = str(candidate["pool"])
    mint = str(candidate["mint"])

    keys = full_account_keys(tx)
    balances = token_balance_map(tx)
    block_time = finite(tx.get("blockTime"))

    if block_time is None:
        rejected["BLOCK_TIME_MISSING"] += 1
        return points, rejected

    for instruction in top_level_instructions(tx):
        if instruction_program_id(instruction, keys) != PUMP_AMM_PROGRAM_ID:
            continue

        encoded_data = str(instruction.get("data") or "")

        if not encoded_data:
            rejected["PUMP_INSTRUCTION_DATA_MISSING"] += 1
            continue

        idl_instruction = idl.instruction_from_data(encoded_data)

        if idl_instruction is None:
            rejected["PUMP_INSTRUCTION_NOT_IN_PINNED_IDL"] += 1
            continue

        instruction_name = str(idl_instruction.get("name") or "")

        if instruction_name not in {
            "buy",
            "sell",
            "buyExactQuoteIn",
            "buyExactQuoteOut",
            "sellExactBaseIn",
            "sellExactBaseOut",
        }:
            rejected["PUMP_NON_SWAP_INSTRUCTION"] += 1
            continue

        resolved_accounts = resolve_instruction_accounts(
            instruction,
            keys,
        )

        named = idl.named_instruction_accounts(
            idl_instruction,
            resolved_accounts,
        )

        if named is None:
            rejected["IDL_ACCOUNT_LAYOUT_UNRESOLVED"] += 1
            continue

        required = {
            "pool",
            "base_mint",
            "quote_mint",
            "pool_base_token_account",
            "pool_quote_token_account",
        }

        if not required.issubset(named):
            rejected["IDL_REQUIRED_ACCOUNT_NAME_MISSING"] += 1
            continue

        if named["pool"] != pool:
            rejected["POOL_MISMATCH"] += 1
            continue

        if named["base_mint"] != mint:
            rejected["BASE_MINT_MISMATCH"] += 1
            continue

        if named["quote_mint"] != WSOL_MINT:
            rejected["QUOTE_MINT_NOT_WSOL"] += 1
            continue

        try:
            base_vault_index = keys.index(
                named["pool_base_token_account"]
            )
            quote_vault_index = keys.index(
                named["pool_quote_token_account"]
            )
        except ValueError:
            rejected["POOL_VAULT_INDEX_MISSING"] += 1
            continue

        base_vault = balances.get(base_vault_index)
        quote_vault = balances.get(quote_vault_index)

        if base_vault is None or quote_vault is None:
            rejected["POOL_VAULT_BALANCE_MISSING"] += 1
            continue

        if base_vault["mint"] != mint:
            rejected["BASE_VAULT_MINT_MISMATCH"] += 1
            continue

        if quote_vault["mint"] != WSOL_MINT:
            rejected["QUOTE_VAULT_MINT_MISMATCH"] += 1
            continue

        base_delta_raw = int(base_vault["delta_raw"])
        quote_delta_raw = int(quote_vault["delta_raw"])

        side = (
            "sell"
            if instruction_name.lower().startswith("sell")
            else "buy"
        )

        if side == "buy":
            valid_direction = (
                base_delta_raw < 0
                and quote_delta_raw > 0
            )
        else:
            valid_direction = (
                base_delta_raw > 0
                and quote_delta_raw < 0
            )

        if not valid_direction:
            rejected["POOL_VAULT_DIRECTION_MISMATCH"] += 1
            continue

        base_delta_tokens = (
            abs(base_delta_raw)
            / (10 ** int(base_vault["decimals"]))
        )
        quote_delta_sol = (
            abs(quote_delta_raw)
            / (10 ** int(quote_vault["decimals"]))
        )

        if base_delta_tokens <= 0.0 or quote_delta_sol <= 0.0:
            rejected["NON_POSITIVE_POOL_VAULT_DELTA"] += 1
            continue

        points.append(
            {
                "mint": mint,
                "pool": pool,
                "destination": candidate["destination"],
                "snapshot_timestamp": candidate["snapshot_timestamp"],
                "signature": signature,
                "timestamp": block_time,
                "timestamp_utc": utc(block_time),
                "instruction_name": instruction_name,
                "side": side,
                "pool_base_vault": named["pool_base_token_account"],
                "pool_quote_vault": named["pool_quote_token_account"],
                "base_vault_delta_tokens": base_delta_tokens,
                "quote_vault_delta_sol": quote_delta_sol,
                "price_sol_per_token": (
                    quote_delta_sol / base_delta_tokens
                ),
                "idl_commit": idl.commit,
                "idl_sha256": idl.sha256,
            }
        )

    return points, rejected


def load_candidates() -> List[Dict[str, Any]]:
    db_uri = f"file:{DB_PATH.as_posix()}?mode=ro"

    with sqlite3.connect(db_uri, uri=True) as connection:
        connection.row_factory = sqlite3.Row

        rows = connection.execute(
            """
            SELECT
                mint,
                snapshot_timestamp,
                entry_price,
                peak_multiple_300s,
                hit_200x_300s,
                raw_telemetry_json
            FROM candidate_observations
            WHERE observation_status = 'LABELED'
                AND price_300s IS NOT NULL
                AND hit_200x_300s = 1
                AND raw_telemetry_json
                    LIKE '%collection_subscription_ready_at%'
            ORDER BY snapshot_timestamp
            """
        ).fetchall()

    candidates: List[Dict[str, Any]] = []

    for row in rows:
        item = dict(row)

        try:
            telemetry = json.loads(
                item["raw_telemetry_json"] or "{}"
            )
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
        graduation = finite(
            telemetry.get("collection_graduated_at")
            or telemetry.get("graduated_at")
        )

        snapshot = float(item["snapshot_timestamp"])

        candidates.append(
            {
                "mint": str(item["mint"]),
                "pool": pool,
                "destination": destination,
                "graduated_at": graduation,
                "snapshot_timestamp": snapshot,
                "stored_entry_price": finite(item["entry_price"]),
                "stored_peak_multiple_300s": finite(
                    item["peak_multiple_300s"]
                ),
                "reported_hit_200x_300s": int(
                    item["hit_200x_300s"] or 0
                ),
            }
        )

    return candidates


def result_paths() -> Dict[str, Path]:
    REPORT_DIR.mkdir(parents=True, exist_ok=True)

    return {
        "checkpoint": REPORT_DIR / "verified_price_replay_checkpoint.jsonl",
        "rows": REPORT_DIR / "verified_price_replay_rows.csv",
        "points": REPORT_DIR / "verified_price_points.csv",
        "summary": REPORT_DIR / "verified_price_replay_summary.json",
    }


def completed_candidates(checkpoint_path: Path) -> set[Tuple[str, float]]:
    completed: set[Tuple[str, float]] = set()

    if not checkpoint_path.exists():
        return completed

    with checkpoint_path.open("r", encoding="utf-8") as handle:
        for line in handle:
            try:
                checkpoint = json.loads(line)
            except json.JSONDecodeError:
                continue

            item = checkpoint.get("result", checkpoint)

            if not isinstance(item, dict):
                continue

            mint = str(item.get("mint") or "")
            snapshot = finite(item.get("snapshot_timestamp"))

            if mint and snapshot is not None:
                completed.add((mint, snapshot))

    return completed

def append_checkpoint(
    checkpoint_path: Path,
    result: Dict[str, Any],
    points: List[Dict[str, Any]],
) -> None:
    payload = {
        "result": result,
        "points": points,
    }

    with checkpoint_path.open(
        "a",
        encoding="utf-8",
    ) as handle:
        handle.write(json.dumps(payload) + "\n")


def read_checkpoint(
    checkpoint_path: Path,
) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    results: List[Dict[str, Any]] = []
    points: List[Dict[str, Any]] = []

    if not checkpoint_path.exists():
        return results, points

    with checkpoint_path.open("r", encoding="utf-8") as handle:
        for line in handle:
            try:
                item = json.loads(line)
            except json.JSONDecodeError:
                continue

            result = item.get("result")

            if isinstance(result, dict):
                results.append(result)

            item_points = item.get("points")

            if isinstance(item_points, list):
                points.extend(
                    point
                    for point in item_points
                    if isinstance(point, dict)
                )

    return results, points


def replay_candidate(
    candidate: Dict[str, Any],
    rpc: RpcClient,
    idl: OfficialPumpAmmIdl,
) -> Tuple[Dict[str, Any], List[Dict[str, Any]]]:
    print(
    "\n[START] "
    f"mint={candidate['mint']} | "
    f"pool={candidate['pool']} | "
    f"snapshot={utc(candidate['snapshot_timestamp'])}",
    flush=True,
)
    snapshot = float(candidate["snapshot_timestamp"])
    end_timestamp = snapshot + 300.0
    start_timestamp = finite(candidate["graduated_at"])

    result: Dict[str, Any] = {
        **candidate,
        "snapshot_utc": utc(snapshot),
        "window_end_timestamp": end_timestamp,
        "window_end_utc": utc(end_timestamp),
        "classification": None,
        "classification_reason": None,
        "pool_signature_count": 0,
        "transaction_count": 0,
        "exact_pumpswap_instruction_count": 0,
        "exact_price_point_count": 0,
        "verified_entry_price": None,
        "verified_entry_signature": None,
        "verified_entry_timestamp": None,
        "verified_entry_utc": None,
        "verified_peak_price_300s": None,
        "verified_peak_signature": None,
        "verified_peak_timestamp": None,
        "verified_peak_utc": None,
        "verified_peak_multiple_300s": None,
        "verified_hit_125x_300s": None,
        "verified_hit_150x_300s": None,
        "verified_hit_200x_300s": None,
        "verified_hit_300x_300s": None,
        "verified_hit_500x_300s": None,
        "idl_program_address": idl.address,
        "idl_commit": idl.commit,
        "idl_sha256": idl.sha256,
        "rejected_reason_counts": {},
    }

    if not candidate["pool"]:
        result["classification"] = "UNRESOLVED_PRICE_PATH"
        result["classification_reason"] = "POOL_MISSING_FROM_TELEMETRY"
        return result, []

    if candidate["destination"] != "PUMPSWAP":
        result["classification"] = "UNRESOLVED_PRICE_PATH"
        result["classification_reason"] = (
            "RAYDIUM_DECODER_NOT_INCLUDED_IN_PUMPSWAP_REPLAY"
        )
        return result, []

    if start_timestamp is None:
        result["classification"] = "UNRESOLVED_PRICE_PATH"
        result["classification_reason"] = "GRADUATION_TIMESTAMP_MISSING"
        return result, []

    signatures, signature_error = rpc.pool_signatures(
        pool=str(candidate["pool"]),
        start_timestamp=start_timestamp,
        end_timestamp=end_timestamp,
    )

    if signature_error:
        result["classification"] = "UNRESOLVED_PRICE_PATH"
        result["classification_reason"] = signature_error
        return result, []

    result["pool_signature_count"] = len(signatures)
    print(
        f"[POOL] {candidate['mint']} | "
        f"historical signatures inside replay window: {len(signatures)}",
        flush=True,
    )    

    all_points: List[Dict[str, Any]] = []
    rejected: Counter[str] = Counter()

    for transaction_number, signature_row in enumerate(
        reversed(signatures),
        start=1,
    ):
        signature = str(signature_row.get("signature") or "")
        if transaction_number == 1 or transaction_number % 25 == 0:
            print(
                f"[RPC] {candidate['mint']} | "
                f"transaction {transaction_number}/{len(signatures)}",
                flush=True,
            )
        if not signature:
            rejected["SIGNATURE_MISSING"] += 1
            continue

        transaction = rpc.get_transaction(signature)

        if transaction is None:
            rejected["TRANSACTION_UNAVAILABLE"] += 1
            continue

        result["transaction_count"] += 1

        if (transaction.get("meta") or {}).get("err") is not None:
            rejected["TRANSACTION_ERROR"] += 1
            continue

        points, point_rejections = exact_pumpswap_price_points(
            tx=transaction,
            candidate=candidate,
            idl=idl,
            signature=signature,
        )

        rejected.update(point_rejections)
        result["exact_pumpswap_instruction_count"] += len(points)
        all_points.extend(points)

    result["exact_price_point_count"] = len(all_points)
    result["rejected_reason_counts"] = dict(rejected)

    anchor_points = [
        point
        for point in all_points
        if point["timestamp"] <= snapshot
    ]

    forward_points = [
        point
        for point in all_points
        if snapshot <= point["timestamp"] <= end_timestamp
    ]

    if not anchor_points:
        result["classification"] = "UNRESOLVED_PRICE_PATH"
        result["classification_reason"] = (
            "NO_EXACT_POOL_VAULT_PRICE_AT_OR_BEFORE_32S_SNAPSHOT"
        )
        return result, all_points

    if not forward_points:
        result["classification"] = "UNRESOLVED_PRICE_PATH"
        result["classification_reason"] = (
            "NO_EXACT_POOL_VAULT_PRICE_AFTER_32S_SNAPSHOT"
        )
        return result, all_points

    entry = max(
        anchor_points,
        key=lambda point: float(point["timestamp"]),
    )
    peak = max(
        forward_points,
        key=lambda point: float(point["price_sol_per_token"]),
    )

    verified_entry = float(entry["price_sol_per_token"])
    verified_peak = float(peak["price_sol_per_token"])
    verified_multiple = verified_peak / verified_entry

    result.update(
        {
            "verified_entry_price": verified_entry,
            "verified_entry_signature": entry["signature"],
            "verified_entry_timestamp": entry["timestamp"],
            "verified_entry_utc": entry["timestamp_utc"],
            "verified_peak_price_300s": verified_peak,
            "verified_peak_signature": peak["signature"],
            "verified_peak_timestamp": peak["timestamp"],
            "verified_peak_utc": peak["timestamp_utc"],
            "verified_peak_multiple_300s": verified_multiple,
            "verified_hit_125x_300s": int(
                verified_multiple >= 1.25
            ),
            "verified_hit_150x_300s": int(
                verified_multiple >= 1.50
            ),
            "verified_hit_200x_300s": int(
                verified_multiple >= 2.00
            ),
            "verified_hit_300x_300s": int(
                verified_multiple >= 3.00
            ),
            "verified_hit_500x_300s": int(
                verified_multiple >= 5.00
            ),
        }
    )

    result["classification"] = "VERIFIED_PRICE_PATH"
    result["classification_reason"] = "EXACT_PINNED_IDL_POOL_VAULT_PATH"

    return result, all_points


def write_csv(
    path: Path,
    rows: Sequence[Dict[str, Any]],
    fieldnames: Sequence[str],
) -> None:
    with path.open(
        "w",
        newline="",
        encoding="utf-8",
    ) as handle:
        writer = csv.DictWriter(
            handle,
            fieldnames=list(fieldnames),
        )
        writer.writeheader()

        for item in rows:
            row = {
                field: item.get(field)
                for field in fieldnames
            }

            for field, value in row.items():
                if isinstance(value, (dict, list)):
                    row[field] = json.dumps(
                        value,
                        sort_keys=True,
                    )

            writer.writerow(row)


def write_summary(
    path: Path,
    results: Sequence[Dict[str, Any]],
    idl: OfficialPumpAmmIdl,
) -> None:
    total = len(results)

    verified = [
        result
        for result in results
        if result.get("classification") == "VERIFIED_PRICE_PATH"
    ]

    unresolved = [
        result
        for result in results
        if result.get("classification") == "UNRESOLVED_PRICE_PATH"
    ]

    verified_2x = [
        result
        for result in verified
        if int(result.get("verified_hit_200x_300s") or 0) == 1
    ]

    reported_2x = sum(
        int(result.get("reported_hit_200x_300s") or 0)
        for result in results
    )

    classification_counts = Counter(
        str(result.get("classification") or "UNKNOWN")
        for result in results
    )

    reason_counts = Counter()

    for result in results:
        reason_counts.update(
            result.get("rejected_reason_counts") or {}
        )

    top_verified = sorted(
        verified,
        key=lambda result: float(
            result.get("verified_peak_multiple_300s") or 0.0
        ),
        reverse=True,
    )[:50]

    summary = {
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "source_database": str(DB_PATH),
        "official_idl": {
            "path": str(OFFICIAL_IDL_PATH),
            "program_address": idl.address,
            "docs_commit": idl.commit,
            "sha256": idl.sha256,
        },
        "candidate_counts": {
            "total_audited_completed_300s_rows": total,
            "verified_price_path_rows": len(verified),
            "unresolved_price_path_rows": len(unresolved),
            "reported_hit_200x_300s_rows": reported_2x,
            "verified_hit_200x_300s_rows": len(verified_2x),
            "verified_hit_200x_300s_rate": (
                len(verified_2x) / len(verified)
                if verified
                else None
            ),
        },
        "classification_counts": dict(classification_counts),
        "aggregate_rejected_reasons": dict(
            reason_counts.most_common()
        ),
        "top_verified_multipliers": [
            {
                "mint": item["mint"],
                "pool": item["pool"],
                "stored_peak_multiple_300s": item.get(
                    "stored_peak_multiple_300s"
                ),
                "verified_peak_multiple_300s": item.get(
                    "verified_peak_multiple_300s"
                ),
                "verified_entry_price": item.get(
                    "verified_entry_price"
                ),
                "verified_peak_price_300s": item.get(
                    "verified_peak_price_300s"
                ),
                "verified_entry_signature": item.get(
                    "verified_entry_signature"
                ),
                "verified_peak_signature": item.get(
                    "verified_peak_signature"
                ),
                "verified_peak_utc": item.get(
                    "verified_peak_utc"
                ),
                "verified_hit_200x_300s": item.get(
                    "verified_hit_200x_300s"
                ),
            }
            for item in top_verified
        ],
    }

    with path.open("w", encoding="utf-8") as handle:
        json.dump(summary, handle, indent=2)


def parse_arguments() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description=(
            "Read-only replay of audited CandidateObserver rows using "
            "the pinned official PumpSwap AMM IDL."
        )
    )

    parser.add_argument(
        "--workers",
        type=int,
        default=DEFAULT_WORKERS,
        help=f"Concurrent candidate workers. Default: {DEFAULT_WORKERS}",
    )

    parser.add_argument(
        "--limit",
        type=int,
        default=0,
        help="Optional maximum number of unfinished candidates to replay.",
    )

    parser.add_argument(
        "--reset",
        action="store_true",
        help=(
            "Delete only the replay checkpoint/report artifacts and "
            "restart the read-only replay from the first candidate."
        ),
    )

    return parser.parse_args()


def main() -> int:
    arguments = parse_arguments()

    dotenv.load_dotenv(PROJECT_ROOT / ".env")

    raw_rpc = (
        os.getenv("SOLANA_RPC_URL")
        or os.getenv("HELIUS_RPC_URL")
        or os.getenv("SOLANA_WS_URL")
        or os.getenv("HELIUS_WS_URL")
        or os.getenv("HELIUS_URL")
        or ""
    ).strip().strip('"').strip("'").lstrip("=")

    rpc_endpoint = as_http(raw_rpc) if raw_rpc else ""

    if not rpc_endpoint:
        print(
            "Missing RPC endpoint. Set SOLANA_RPC_URL, HELIUS_RPC_URL, "
            "SOLANA_WS_URL, or HELIUS_WS_URL in .env."
        )
        return 1

    if not DB_PATH.exists():
        print(f"Missing CandidateObserver database: {DB_PATH}")
        return 1

    if not OFFICIAL_IDL_PATH.exists():
        print(
            "Missing official PumpSwap IDL: "
            f"{OFFICIAL_IDL_PATH}"
        )
        return 1

    idl = OfficialPumpAmmIdl(
        path=OFFICIAL_IDL_PATH,
        commit=git_commit(OFFICIAL_DOCS_REPOSITORY),
    )

    paths = result_paths()

    if arguments.reset:
        for path in paths.values():
            if path.exists():
                path.unlink()

    candidates = load_candidates()
    completed = completed_candidates(paths["checkpoint"])

    pending = [
        candidate
        for candidate in candidates
        if (
            candidate["mint"],
            float(candidate["snapshot_timestamp"]),
        )
        not in completed
    ]

    if arguments.limit > 0:
        pending = pending[:arguments.limit]

    prior_results, _ = read_checkpoint(paths["checkpoint"])

    print("=== PINNED OFFICIAL PUMPSWAP REPLAY ===")
    print(
        {
            "official_idl": str(OFFICIAL_IDL_PATH),
            "idl_program_address": idl.address,
            "idl_commit": idl.commit,
            "idl_sha256": idl.sha256,
            "total_audited_rows": len(candidates),
            "previously_completed": len(prior_results),
            "remaining_this_run": len(pending),
            "rpc_endpoint_host": (
                rpc_endpoint.split("://", 1)[-1].split("/", 1)[0]
            ),
        }
    )

    if not pending:
        all_results, all_points = read_checkpoint(paths["checkpoint"])
        write_csv(paths["rows"], all_results, RESULT_FIELDS)
        write_csv(paths["points"], all_points, POINT_FIELDS)
        write_summary(paths["summary"], all_results, idl)

        print("No unfinished candidates remain.")
        print(f"Rows report: {paths['rows']}")
        print(f"Points report: {paths['points']}")
        print(f"Summary report: {paths['summary']}")
        return 0

    rpc = RpcClient(rpc_endpoint)
    checkpoint_lock = threading.Lock()

    with ThreadPoolExecutor(
        max_workers=max(1, arguments.workers),
    ) as executor:
        futures = {
            executor.submit(
                replay_candidate,
                candidate,
                rpc,
                idl,
            ): candidate
            for candidate in pending
        }

        processed = 0

        for future in as_completed(futures):
            candidate = futures[future]
            processed += 1

            try:
                result, points = future.result()
            except Exception as error:
                result = {
                    **candidate,
                    "snapshot_utc": utc(
                        candidate["snapshot_timestamp"]
                    ),
                    "window_end_timestamp": (
                        float(candidate["snapshot_timestamp"]) + 300.0
                    ),
                    "window_end_utc": utc(
                        float(candidate["snapshot_timestamp"]) + 300.0
                    ),
                    "classification": "UNRESOLVED_PRICE_PATH",
                    "classification_reason": (
                        f"REPLAY_EXCEPTION:{type(error).__name__}:{error}"
                    ),
                    "pool_signature_count": 0,
                    "transaction_count": 0,
                    "exact_pumpswap_instruction_count": 0,
                    "exact_price_point_count": 0,
                    "verified_entry_price": None,
                    "verified_entry_signature": None,
                    "verified_entry_timestamp": None,
                    "verified_entry_utc": None,
                    "verified_peak_price_300s": None,
                    "verified_peak_signature": None,
                    "verified_peak_timestamp": None,
                    "verified_peak_utc": None,
                    "verified_peak_multiple_300s": None,
                    "verified_hit_125x_300s": None,
                    "verified_hit_150x_300s": None,
                    "verified_hit_200x_300s": None,
                    "verified_hit_300x_300s": None,
                    "verified_hit_500x_300s": None,
                    "idl_program_address": idl.address,
                    "idl_commit": idl.commit,
                    "idl_sha256": idl.sha256,
                    "rejected_reason_counts": {},
                }
                points = []

            with checkpoint_lock:
                append_checkpoint(
                    paths["checkpoint"],
                    result,
                    points,
                )

            print(
                f"[{processed}/{len(pending)}] "
                f"{candidate['mint']} | "
                f"{result['classification']} | "
                f"peak={result.get('verified_peak_multiple_300s')} | "
                f"points={result.get('exact_price_point_count')}"
            )

    all_results, all_points = read_checkpoint(paths["checkpoint"])

    deduplicated_results: Dict[Tuple[str, float], Dict[str, Any]] = {}

    for result in all_results:
        key = (
            str(result.get("mint") or ""),
            float(result.get("snapshot_timestamp") or 0.0),
        )
        deduplicated_results[key] = result

    deduplicated_points: Dict[
        Tuple[str, str, float],
        Dict[str, Any],
    ] = {}

    for point in all_points:
        key = (
            str(point.get("mint") or ""),
            str(point.get("signature") or ""),
            float(point.get("snapshot_timestamp") or 0.0),
        )
        deduplicated_points[key] = point

    final_results = sorted(
        deduplicated_results.values(),
        key=lambda item: float(item.get("snapshot_timestamp") or 0.0),
    )

    final_points = sorted(
        deduplicated_points.values(),
        key=lambda item: (
            str(item.get("mint") or ""),
            float(item.get("timestamp") or 0.0),
        ),
    )

    write_csv(paths["rows"], final_results, RESULT_FIELDS)
    write_csv(paths["points"], final_points, POINT_FIELDS)
    write_summary(paths["summary"], final_results, idl)

    print()
    print("=== REPLAY COMPLETE ===")
    print(f"Rows report: {paths['rows']}")
    print(f"Points report: {paths['points']}")
    print(f"Summary report: {paths['summary']}")

    return 0


if __name__ == "__main__":
    sys.exit(main())