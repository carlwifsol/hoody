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
from collections import Counter
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Sequence, Tuple

import dotenv

from replay_verified_price_labels import (
    DB_PATH,
    DEFAULT_WORKERS,
    PUMP_AMM_PROGRAM_ID,
    RPC_REQUESTS_PER_SECOND,
    RpcClient,
    finite,
    full_account_keys,
    git_commit,
    pubkey,
    token_balance_map,
    utc,
    write_csv,
)


PROJECT_ROOT = Path(__file__).resolve().parent
REPORT_DIR = PROJECT_ROOT / "storage" / "research_reports"

WSOL_MINT = "So11111111111111111111111111111111111111112"

# Official mainnet program addresses.
RAYDIUM_AMM_V4_PROGRAM_ID = (
    "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8"
)
RAYDIUM_CPMM_PROGRAM_ID = (
    "CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C"
)

RAYDIUM_IDL_REPOSITORY = PROJECT_ROOT / "vendor" / "raydium-idl"
RAYDIUM_CPMM_IDL_PATH = (
    RAYDIUM_IDL_REPOSITORY
    / "raydium_cpmm"
    / "raydium_cp_swap.json"
)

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

BASE58_ALPHABET = (
    "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"
)
BASE58_INDEX = {
    character: index
    for index, character in enumerate(BASE58_ALPHABET)
}


def b58decode(value: str) -> bytes:
    number = 0

    for character in value:
        number = number * 58 + BASE58_INDEX[character]

    raw = number.to_bytes(
        max(1, (number.bit_length() + 7) // 8),
        "big",
    )

    return b"\x00" * (len(value) - len(value.lstrip("1"))) + raw


def file_sha256(path: Path) -> Optional[str]:
    if not path.exists():
        return None

    digest = hashlib.sha256()

    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(block)

    return digest.hexdigest()


def resolve_instruction_accounts(
    instruction: Dict[str, Any],
    account_keys: Sequence[str],
) -> List[str]:
    raw_accounts = instruction.get("accounts") or []
    resolved: List[str] = []

    for account in raw_accounts:
        if isinstance(account, int):
            if not 0 <= account < len(account_keys):
                return []
            resolved.append(account_keys[account])
        else:
            resolved.append(str(account))

    return resolved


def program_id(
    instruction: Dict[str, Any],
    account_keys: Sequence[str],
) -> str:
    if instruction.get("programId"):
        return str(instruction["programId"])

    program_index = instruction.get("programIdIndex")

    if isinstance(program_index, int):
        if 0 <= program_index < len(account_keys):
            return account_keys[program_index]

    return ""


def all_instructions(
    transaction: Dict[str, Any],
) -> Iterable[Dict[str, Any]]:
    message = (
        transaction.get("transaction") or {}
    ).get("message") or {}

    for instruction in message.get("instructions") or []:
        yield instruction

    meta = transaction.get("meta") or {}

    for group in meta.get("innerInstructions") or []:
        for instruction in group.get("instructions") or []:
            yield instruction


def flatten_idl_accounts(
    accounts: Sequence[Dict[str, Any]],
    prefix: str = "",
) -> List[str]:
    flattened: List[str] = []

    for account in accounts:
        name = str(account.get("name") or "")
        qualified = f"{prefix}.{name}" if prefix else name
        nested = account.get("accounts")

        if isinstance(nested, list):
            flattened.extend(
                flatten_idl_accounts(nested, qualified)
            )
        else:
            flattened.append(qualified)

    return flattened


class RaydiumCpmmIdl:
    def __init__(self, path: Path) -> None:
        self.path = path
        self.available = path.exists()
        self.commit = git_commit(RAYDIUM_IDL_REPOSITORY)
        self.sha256 = file_sha256(path)
        self.instructions: Dict[
            Tuple[int, ...],
            Dict[str, Any],
        ] = {}

        if not self.available:
            return

        with path.open("r", encoding="utf-8") as handle:
            raw = json.load(handle)

        for instruction in raw.get("instructions") or []:
            name = str(instruction.get("name") or "")
            discriminator = instruction.get("discriminator")

            if not discriminator:
                discriminator = list(
                    hashlib.sha256(
                        f"global:{name}".encode("utf-8")
                    ).digest()[:8]
                )

            if len(discriminator) == 8:
                self.instructions[
                    tuple(int(value) for value in discriminator)
                ] = instruction

    def decode(
        self,
        encoded_data: str,
        accounts: Sequence[str],
    ) -> Optional[Tuple[str, Dict[str, str]]]:
        if not self.available or not encoded_data:
            return None

        try:
            discriminator = tuple(b58decode(encoded_data)[:8])
        except (KeyError, ValueError):
            return None

        instruction = self.instructions.get(discriminator)

        if instruction is None:
            return None

        name = str(instruction.get("name") or "")

        if "swap" not in name.lower():
            return None

        account_names = flatten_idl_accounts(
            instruction.get("accounts") or []
        )

        if len(accounts) < len(account_names):
            return None

        return (
            name,
            {
                account_name: accounts[index]
                for index, account_name in enumerate(account_names)
            },
        )


def first_present(
    mapping: Dict[str, str],
    names: Sequence[str],
) -> Optional[str]:
    for name in names:
        value = mapping.get(name)

        if value:
            return value

    return None


def balance_for_pubkey(
    account_keys: Sequence[str],
    balances: Dict[int, Dict[str, Any]],
    account: str,
) -> Optional[Dict[str, Any]]:
    try:
        index = account_keys.index(account)
    except ValueError:
        return None

    return balances.get(index)


def exact_price_from_vaults(
    candidate: Dict[str, Any],
    signature: str,
    timestamp: float,
    instruction_name: str,
    pool_base_vault: str,
    pool_quote_vault: str,
    base_balance: Dict[str, Any],
    quote_balance: Dict[str, Any],
    idl_commit: Optional[str],
    idl_sha256: Optional[str],
) -> Optional[Dict[str, Any]]:
    mint = str(candidate["mint"])

    if base_balance.get("mint") != mint:
        return None

    if quote_balance.get("mint") != WSOL_MINT:
        return None

    base_delta_raw = int(base_balance["delta_raw"])
    quote_delta_raw = int(quote_balance["delta_raw"])

    if base_delta_raw == 0 or quote_delta_raw == 0:
        return None

    if (base_delta_raw > 0) == (quote_delta_raw > 0):
        return None

    base_tokens = (
        abs(base_delta_raw)
        / (10 ** int(base_balance["decimals"]))
    )
    quote_sol = (
        abs(quote_delta_raw)
        / (10 ** int(quote_balance["decimals"]))
    )

    if base_tokens <= 0.0 or quote_sol <= 0.0:
        return None

    side = "buy" if base_delta_raw < 0 else "sell"

    return {
        "mint": mint,
        "pool": candidate["pool"],
        "destination": "RAYDIUM",
        "snapshot_timestamp": candidate["snapshot_timestamp"],
        "signature": signature,
        "timestamp": timestamp,
        "timestamp_utc": utc(timestamp),
        "instruction_name": instruction_name,
        "side": side,
        "pool_base_vault": pool_base_vault,
        "pool_quote_vault": pool_quote_vault,
        "base_vault_delta_tokens": (
            base_delta_raw / (10 ** int(base_balance["decimals"]))
        ),
        "quote_vault_delta_sol": (
            quote_delta_raw / (10 ** int(quote_balance["decimals"]))
        ),
        "price_sol_per_token": quote_sol / base_tokens,
        "idl_commit": idl_commit,
        "idl_sha256": idl_sha256,
    }


def decode_cpmm_points(
    transaction: Dict[str, Any],
    candidate: Dict[str, Any],
    signature: str,
    cpmm_idl: RaydiumCpmmIdl,
) -> Tuple[List[Dict[str, Any]], Counter[str]]:
    points: List[Dict[str, Any]] = []
    rejected: Counter[str] = Counter()
    account_keys = full_account_keys(transaction)
    balances = token_balance_map(transaction)
    timestamp = finite(transaction.get("blockTime"))

    if timestamp is None:
        rejected["BLOCK_TIME_MISSING"] += 1
        return points, rejected

    for instruction in all_instructions(transaction):
        if program_id(instruction, account_keys) != RAYDIUM_CPMM_PROGRAM_ID:
            continue

        accounts = resolve_instruction_accounts(
            instruction,
            account_keys,
        )

        decoded = cpmm_idl.decode(
            str(instruction.get("data") or ""),
            accounts,
        )

        if decoded is None:
            rejected["CPMM_NON_SWAP_OR_IDL_UNRESOLVED"] += 1
            continue

        instruction_name, named = decoded

        pool = first_present(
            named,
            ["pool_state", "pool", "amm"],
        )

        input_vault = first_present(
            named,
            ["input_vault", "input_token_vault"],
        )
        output_vault = first_present(
            named,
            ["output_vault", "output_token_vault"],
        )

        if not pool or not input_vault or not output_vault:
            rejected["CPMM_REQUIRED_ACCOUNTS_MISSING"] += 1
            continue

        if pool != candidate["pool"]:
            rejected["CPMM_POOL_MISMATCH"] += 1
            continue

        input_balance = balance_for_pubkey(
            account_keys,
            balances,
            input_vault,
        )
        output_balance = balance_for_pubkey(
            account_keys,
            balances,
            output_vault,
        )

        if input_balance is None or output_balance is None:
            rejected["CPMM_POOL_VAULT_BALANCE_MISSING"] += 1
            continue

        mint = candidate["mint"]

        vault_by_mint = {
            str(input_balance.get("mint") or ""): (
                input_vault,
                input_balance,
            ),
            str(output_balance.get("mint") or ""): (
                output_vault,
                output_balance,
            ),
        }

        base = vault_by_mint.get(mint)
        quote = vault_by_mint.get(WSOL_MINT)

        if base is None or quote is None:
            rejected["CPMM_BASE_OR_WSOL_VAULT_MISMATCH"] += 1
            continue

        point = exact_price_from_vaults(
            candidate=candidate,
            signature=signature,
            timestamp=timestamp,
            instruction_name=f"cpmm:{instruction_name}",
            pool_base_vault=base[0],
            pool_quote_vault=quote[0],
            base_balance=base[1],
            quote_balance=quote[1],
            idl_commit=cpmm_idl.commit,
            idl_sha256=cpmm_idl.sha256,
        )

        if point is None:
            rejected["CPMM_VAULT_DELTA_INVALID"] += 1
            continue

        points.append(point)

    return points, rejected


def decode_amm_v4_points(
    transaction: Dict[str, Any],
    candidate: Dict[str, Any],
    signature: str,
) -> Tuple[List[Dict[str, Any]], Counter[str]]:
    points: List[Dict[str, Any]] = []
    rejected: Counter[str] = Counter()
    account_keys = full_account_keys(transaction)
    balances = token_balance_map(transaction)
    timestamp = finite(transaction.get("blockTime"))

    if timestamp is None:
        rejected["BLOCK_TIME_MISSING"] += 1
        return points, rejected

    # Official AMM v4 source:
    # tag 9  = SwapBaseIn
    # tag 11 = SwapBaseOut
    # tag 16 = SwapBaseInV2
    # tag 17 = SwapBaseOutV2
    #
    # Standard swap positions:
    # pool=1, coin_vault=5, pc_vault=6
    #
    # V2 swap positions:
    # pool=1, coin_vault=3, pc_vault=4

    layouts = {
        9: ("amm_v4:SwapBaseIn", 1, 5, 6),
        11: ("amm_v4:SwapBaseOut", 1, 5, 6),
        16: ("amm_v4:SwapBaseInV2", 1, 3, 4),
        17: ("amm_v4:SwapBaseOutV2", 1, 3, 4),
    }

    for instruction in all_instructions(transaction):
        if program_id(instruction, account_keys) != RAYDIUM_AMM_V4_PROGRAM_ID:
            continue

        encoded_data = str(instruction.get("data") or "")

        try:
            raw_data = b58decode(encoded_data)
        except (KeyError, ValueError):
            rejected["AMM_V4_DATA_UNDECODABLE"] += 1
            continue

        if not raw_data:
            rejected["AMM_V4_DATA_EMPTY"] += 1
            continue

        layout = layouts.get(raw_data[0])

        if layout is None:
            rejected["AMM_V4_NON_SWAP_INSTRUCTION"] += 1
            continue

        instruction_name, pool_index, coin_index, pc_index = layout
        accounts = resolve_instruction_accounts(
            instruction,
            account_keys,
        )

        if len(accounts) <= max(pool_index, coin_index, pc_index):
            rejected["AMM_V4_ACCOUNT_LAYOUT_UNRESOLVED"] += 1
            continue

        pool = accounts[pool_index]

        if pool != candidate["pool"]:
            rejected["AMM_V4_POOL_MISMATCH"] += 1
            continue

        coin_vault = accounts[coin_index]
        pc_vault = accounts[pc_index]

        coin_balance = balance_for_pubkey(
            account_keys,
            balances,
            coin_vault,
        )
        pc_balance = balance_for_pubkey(
            account_keys,
            balances,
            pc_vault,
        )

        if coin_balance is None or pc_balance is None:
            rejected["AMM_V4_POOL_VAULT_BALANCE_MISSING"] += 1
            continue

        vault_by_mint = {
            str(coin_balance.get("mint") or ""): (
                coin_vault,
                coin_balance,
            ),
            str(pc_balance.get("mint") or ""): (
                pc_vault,
                pc_balance,
            ),
        }

        base = vault_by_mint.get(candidate["mint"])
        quote = vault_by_mint.get(WSOL_MINT)

        if base is None or quote is None:
            rejected["AMM_V4_BASE_OR_WSOL_VAULT_MISMATCH"] += 1
            continue

        point = exact_price_from_vaults(
            candidate=candidate,
            signature=signature,
            timestamp=timestamp,
            instruction_name=instruction_name,
            pool_base_vault=base[0],
            pool_quote_vault=quote[0],
            base_balance=base[1],
            quote_balance=quote[1],
            idl_commit="official-raydium-amm-v4-source-layout",
            idl_sha256=None,
        )

        if point is None:
            rejected["AMM_V4_VAULT_DELTA_INVALID"] += 1
            continue

        points.append(point)

    return points, rejected


def load_raydium_candidates(
    winners_only: bool,
) -> List[Dict[str, Any]]:
    database_uri = f"file:{DB_PATH.as_posix()}?mode=ro"

    query = """
        SELECT
            mint,
            snapshot_timestamp,
            entry_price,
            peak_multiple_300s,
            hit_200x_300s,
            raw_telemetry_json
        FROM candidate_observations
        WHERE observation_status = 'LABELED'
          AND raw_telemetry_json
              LIKE '%collection_subscription_ready_at%'
    """

    if winners_only:
        query += """
          AND hit_200x_300s = 1
        """

    query += " ORDER BY snapshot_timestamp"

    with sqlite3.connect(database_uri, uri=True) as connection:
        connection.row_factory = sqlite3.Row
        rows = connection.execute(query).fetchall()

    candidates: List[Dict[str, Any]] = []

    for row in rows:
        item = dict(row)

        try:
            telemetry = json.loads(
                item.get("raw_telemetry_json") or "{}"
            )
        except json.JSONDecodeError:
            continue

        destination = str(
            telemetry.get("collection_destination")
            or telemetry.get("destination")
            or ""
        ).upper()

        if destination != "RAYDIUM":
            continue

        pool = str(
            telemetry.get("collection_pool")
            or telemetry.get("pool")
            or ""
        )

        graduated_at = finite(
            telemetry.get("collection_graduated_at")
            or telemetry.get("graduated_at")
        )

        candidates.append(
            {
                "mint": str(item["mint"]),
                "pool": pool,
                "destination": "RAYDIUM",
                "graduated_at": graduated_at,
                "snapshot_timestamp": float(
                    item["snapshot_timestamp"]
                ),
                "stored_entry_price": finite(
                    item.get("entry_price")
                ),
                "stored_peak_multiple_300s": finite(
                    item.get("peak_multiple_300s")
                ),
                "reported_hit_200x_300s": int(
                    item.get("hit_200x_300s") or 0
                ),
            }
        )

    return candidates


def paths() -> Dict[str, Path]:
    REPORT_DIR.mkdir(parents=True, exist_ok=True)

    return {
        "checkpoint": (
            REPORT_DIR
            / "verified_raydium_price_replay_checkpoint.jsonl"
        ),
        "rows": (
            REPORT_DIR
            / "verified_raydium_price_replay_rows.csv"
        ),
        "points": (
            REPORT_DIR
            / "verified_raydium_price_points.csv"
        ),
        "summary": (
            REPORT_DIR
            / "verified_raydium_price_replay_summary.json"
        ),
    }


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
                checkpoint = json.loads(line)
            except json.JSONDecodeError:
                continue

            result = checkpoint.get("result")

            if isinstance(result, dict):
                results.append(result)

            checkpoint_points = checkpoint.get("points")

            if isinstance(checkpoint_points, list):
                points.extend(
                    point
                    for point in checkpoint_points
                    if isinstance(point, dict)
                )

    return results, points


def completed_keys(
    checkpoint_path: Path,
) -> set[Tuple[str, float]]:
    results, _ = read_checkpoint(checkpoint_path)

    return {
        (
            str(result.get("mint") or ""),
            float(result.get("snapshot_timestamp") or 0.0),
        )
        for result in results
        if result.get("mint")
    }


def append_checkpoint(
    checkpoint_path: Path,
    result: Dict[str, Any],
    points: List[Dict[str, Any]],
) -> None:
    with checkpoint_path.open("a", encoding="utf-8") as handle:
        handle.write(
            json.dumps(
                {
                    "result": result,
                    "points": points,
                }
            )
            + "\n"
        )


def empty_result(
    candidate: Dict[str, Any],
    cpmm_idl: RaydiumCpmmIdl,
) -> Dict[str, Any]:
    snapshot = float(candidate["snapshot_timestamp"])

    return {
        **candidate,
        "snapshot_utc": utc(snapshot),
        "window_end_timestamp": snapshot + 300.0,
        "window_end_utc": utc(snapshot + 300.0),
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
        "idl_program_address": (
            f"{RAYDIUM_AMM_V4_PROGRAM_ID}|"
            f"{RAYDIUM_CPMM_PROGRAM_ID}"
        ),
        "idl_commit": cpmm_idl.commit,
        "idl_sha256": cpmm_idl.sha256,
        "rejected_reason_counts": {},
    }


def replay_candidate(
    candidate: Dict[str, Any],
    rpc: RpcClient,
    cpmm_idl: RaydiumCpmmIdl,
) -> Tuple[Dict[str, Any], List[Dict[str, Any]]]:
    result = empty_result(candidate, cpmm_idl)
    snapshot = float(candidate["snapshot_timestamp"])
    start = finite(candidate.get("graduated_at"))
    end = snapshot + 300.0

    print(
        f"[START] {candidate['mint']} | "
        f"pool={candidate['pool']}",
        flush=True,
    )

    if not candidate["pool"]:
        result["classification"] = "UNRESOLVED_PRICE_PATH"
        result["classification_reason"] = "POOL_MISSING_FROM_TELEMETRY"
        return result, []

    if start is None:
        result["classification"] = "UNRESOLVED_PRICE_PATH"
        result["classification_reason"] = "GRADUATION_TIMESTAMP_MISSING"
        return result, []

    signatures, error = rpc.pool_signatures(
        pool=candidate["pool"],
        start_timestamp=start,
        end_timestamp=end,
    )

    if error:
        result["classification"] = "UNRESOLVED_PRICE_PATH"
        result["classification_reason"] = error
        return result, []

    result["pool_signature_count"] = len(signatures)
    rejected: Counter[str] = Counter()
    points: List[Dict[str, Any]] = []

    print(
        f"[POOL] {candidate['mint']} | "
        f"signatures={len(signatures)}",
        flush=True,
    )

    for number, signature_row in enumerate(
        reversed(signatures),
        start=1,
    ):
        if number == 1 or number % 25 == 0:
            print(
                f"[RPC] {candidate['mint']} | "
                f"{number}/{len(signatures)}",
                flush=True,
            )

        signature = str(signature_row.get("signature") or "")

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

        amm_points, amm_rejected = decode_amm_v4_points(
            transaction,
            candidate,
            signature,
        )
        cpmm_points, cpmm_rejected = decode_cpmm_points(
            transaction,
            candidate,
            signature,
            cpmm_idl,
        )

        points.extend(amm_points)
        points.extend(cpmm_points)
        rejected.update(amm_rejected)
        rejected.update(cpmm_rejected)

    result["exact_price_point_count"] = len(points)
    result["rejected_reason_counts"] = dict(rejected)

    anchors = [
        point
        for point in points
        if float(point["timestamp"]) <= snapshot
    ]
    forward = [
        point
        for point in points
        if snapshot <= float(point["timestamp"]) <= end
    ]

    if not anchors:
        result["classification"] = "UNRESOLVED_PRICE_PATH"
        result["classification_reason"] = (
            "NO_EXACT_RAYDIUM_POOL_VAULT_PRICE_AT_OR_BEFORE_32S_SNAPSHOT"
        )
        return result, points

    if not forward:
        result["classification"] = "UNRESOLVED_PRICE_PATH"
        result["classification_reason"] = (
            "NO_EXACT_RAYDIUM_POOL_VAULT_PRICE_AFTER_32S_SNAPSHOT"
        )
        return result, points

    entry = max(
        anchors,
        key=lambda point: float(point["timestamp"]),
    )
    peak = max(
        forward,
        key=lambda point: float(point["price_sol_per_token"]),
    )

    entry_price = float(entry["price_sol_per_token"])
    peak_price = float(peak["price_sol_per_token"])
    multiple = peak_price / entry_price

    result.update(
        {
            "classification": "VERIFIED_PRICE_PATH",
            "classification_reason": (
                "EXACT_RAYDIUM_POOL_VAULT_PRICE_PATH"
            ),
            "verified_entry_price": entry_price,
            "verified_entry_signature": entry["signature"],
            "verified_entry_timestamp": entry["timestamp"],
            "verified_entry_utc": entry["timestamp_utc"],
            "verified_peak_price_300s": peak_price,
            "verified_peak_signature": peak["signature"],
            "verified_peak_timestamp": peak["timestamp"],
            "verified_peak_utc": peak["timestamp_utc"],
            "verified_peak_multiple_300s": multiple,
            "verified_hit_125x_300s": int(multiple >= 1.25),
            "verified_hit_150x_300s": int(multiple >= 1.50),
            "verified_hit_200x_300s": int(multiple >= 2.00),
            "verified_hit_300x_300s": int(multiple >= 3.00),
            "verified_hit_500x_300s": int(multiple >= 5.00),
        }
    )

    return result, points


def write_summary(
    output_path: Path,
    results: Sequence[Dict[str, Any]],
    cpmm_idl: RaydiumCpmmIdl,
) -> None:
    verified = [
        row
        for row in results
        if row.get("classification") == "VERIFIED_PRICE_PATH"
    ]

    verified_2x = [
        row
        for row in verified
        if int(row.get("verified_hit_200x_300s") or 0) == 1
    ]

    summary = {
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "decoder_scope": {
            "raydium_amm_v4": {
                "program_id": RAYDIUM_AMM_V4_PROGRAM_ID,
                "layout_source": (
                    "official Raydium AMM v4 instruction source"
                ),
                "swap_tags": [9, 11, 16, 17],
            },
            "raydium_cpmm": {
                "program_id": RAYDIUM_CPMM_PROGRAM_ID,
                "official_idl_path": str(RAYDIUM_CPMM_IDL_PATH),
                "official_idl_commit": cpmm_idl.commit,
                "official_idl_sha256": cpmm_idl.sha256,
                "idl_available": cpmm_idl.available,
            },
        },
        "candidate_counts": {
            "total_raydium_candidates": len(results),
            "verified_price_path_rows": len(verified),
            "unresolved_price_path_rows": (
                len(results) - len(verified)
            ),
            "verified_hit_200x_300s_rows": len(verified_2x),
            "verified_hit_200x_300s_rate": (
                len(verified_2x) / len(verified)
                if verified
                else None
            ),
        },
        "classification_counts": dict(
            Counter(
                str(row.get("classification") or "UNKNOWN")
                for row in results
            )
        ),
        "reason_counts": dict(
            Counter(
                str(row.get("classification_reason") or "UNKNOWN")
                for row in results
            )
        ),
        "top_verified_multipliers": sorted(
            [
                {
                    "mint": row["mint"],
                    "pool": row["pool"],
                    "verified_peak_multiple_300s": row.get(
                        "verified_peak_multiple_300s"
                    ),
                    "verified_entry_signature": row.get(
                        "verified_entry_signature"
                    ),
                    "verified_peak_signature": row.get(
                        "verified_peak_signature"
                    ),
                }
                for row in verified
            ],
            key=lambda row: float(
                row["verified_peak_multiple_300s"] or 0.0
            ),
            reverse=True,
        )[:50],
    }

    with output_path.open("w", encoding="utf-8") as handle:
        json.dump(summary, handle, indent=2)


def parse_arguments() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description=(
            "Read-only canonical Raydium AMM v4 / CPMM "
            "pool-vault price replay."
        )
    )

    parser.add_argument(
        "--workers",
        type=int,
        default=DEFAULT_WORKERS,
    )
    parser.add_argument(
        "--limit",
        type=int,
        default=0,
    )
    parser.add_argument(
        "--winners-only",
        action="store_true",
        help=(
            "Replay only legacy hit_200x_300s rows. "
            "Default: every eligible Raydium candidate."
        ),
    )
    parser.add_argument(
        "--reset",
        action="store_true",
        help="Delete only Raydium replay report artifacts.",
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
        or ""
    ).strip().strip('"').strip("'").lstrip("=")

    if not raw_rpc:
        print("Missing SOLANA_RPC_URL or HELIUS_RPC_URL.")
        return 1

    if raw_rpc.startswith("wss://"):
        rpc_endpoint = "https://" + raw_rpc[6:]
    elif raw_rpc.startswith("ws://"):
        rpc_endpoint = "http://" + raw_rpc[5:]
    elif raw_rpc.startswith(("http://", "https://")):
        rpc_endpoint = raw_rpc
    else:
        rpc_endpoint = "https://" + raw_rpc

    output = paths()

    if arguments.reset:
        for path in output.values():
            if path.exists():
                path.unlink()

    cpmm_idl = RaydiumCpmmIdl(RAYDIUM_CPMM_IDL_PATH)
    candidates = load_raydium_candidates(
        winners_only=arguments.winners_only
    )
    completed = completed_keys(output["checkpoint"])

    pending = [
        candidate
        for candidate in candidates
        if (
            candidate["mint"],
            float(candidate["snapshot_timestamp"]),
        ) not in completed
    ]

    if arguments.limit > 0:
        pending = pending[:arguments.limit]

    print("=== CANONICAL RAYDIUM PRICE REPLAY ===")
    print(
        {
            "raydium_amm_v4_program_id": (
                RAYDIUM_AMM_V4_PROGRAM_ID
            ),
            "raydium_cpmm_program_id": RAYDIUM_CPMM_PROGRAM_ID,
            "cpmm_official_idl_available": cpmm_idl.available,
            "cpmm_idl_commit": cpmm_idl.commit,
            "cpmm_idl_sha256": cpmm_idl.sha256,
            "eligible_raydium_candidates": len(candidates),
            "already_completed": len(completed),
            "remaining_this_run": len(pending),
        }
    )

    if not candidates:
        print(
            "\nNo RAYDIUM candidates exist in candidate_observations."
        )
        print(
            "This is evidence that the live collector is not "
            "classifying Raydium migrations into the research dataset."
        )
        return 0

    rpc = RpcClient(rpc_endpoint)
    lock = threading.Lock()

    with ThreadPoolExecutor(
        max_workers=max(1, arguments.workers)
    ) as executor:
        futures = {
            executor.submit(
                replay_candidate,
                candidate,
                rpc,
                cpmm_idl,
            ): candidate
            for candidate in pending
        }

        for number, future in enumerate(
            as_completed(futures),
            start=1,
        ):
            candidate = futures[future]

            try:
                result, point_rows = future.result()
            except Exception as error:
                result = empty_result(candidate, cpmm_idl)
                result["classification"] = "UNRESOLVED_PRICE_PATH"
                result["classification_reason"] = (
                    f"REPLAY_EXCEPTION:{type(error).__name__}:{error}"
                )
                point_rows = []

            with lock:
                append_checkpoint(
                    output["checkpoint"],
                    result,
                    point_rows,
                )

            print(
                f"[{number}/{len(pending)}] "
                f"{candidate['mint']} | "
                f"{result['classification']} | "
                f"peak={result.get('verified_peak_multiple_300s')} | "
                f"points={result.get('exact_price_point_count')}",
                flush=True,
            )

    checkpoint_results, checkpoint_points = read_checkpoint(
        output["checkpoint"]
    )

    result_map: Dict[Tuple[str, float], Dict[str, Any]] = {}

    for result in checkpoint_results:
        result_map[
            (
                str(result.get("mint") or ""),
                float(result.get("snapshot_timestamp") or 0.0),
            )
        ] = result

    point_map: Dict[Tuple[str, str, float, str], Dict[str, Any]] = {}

    for point in checkpoint_points:
        point_map[
            (
                str(point.get("mint") or ""),
                str(point.get("signature") or ""),
                float(point.get("snapshot_timestamp") or 0.0),
                str(point.get("instruction_name") or ""),
            )
        ] = point

    final_results = sorted(
        result_map.values(),
        key=lambda row: float(row.get("snapshot_timestamp") or 0.0),
    )
    final_points = sorted(
        point_map.values(),
        key=lambda row: (
            str(row.get("mint") or ""),
            float(row.get("timestamp") or 0.0),
        ),
    )

    write_csv(output["rows"], final_results, RESULT_FIELDS)
    write_csv(output["points"], final_points, POINT_FIELDS)
    write_summary(output["summary"], final_results, cpmm_idl)

    print("\n=== RAYDIUM REPLAY COMPLETE ===")
    print(f"Rows report: {output['rows']}")
    print(f"Points report: {output['points']}")
    print(f"Summary report: {output['summary']}")

    return 0


if __name__ == "__main__":
    sys.exit(main())