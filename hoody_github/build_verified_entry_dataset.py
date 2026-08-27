from __future__ import annotations

import argparse
import csv
import hashlib
import json
import os
import sys
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import dotenv

from replay_verified_price_labels import (
    OfficialPumpAmmIdl,
    PUMP_AMM_PROGRAM_ID,
    PROJECT_ROOT,
    RpcClient,
    WSOL_MINT,
    exact_pumpswap_price_points,
    finite,
    full_account_keys,
    git_commit,
    utc,
)
from replay_verified_raydium_price_labels import (
    RAYDIUM_AMM_V4_PROGRAM_ID,
    RAYDIUM_CPMM_PROGRAM_ID,
    RAYDIUM_CPMM_IDL_PATH,
    RAYDIUM_IDL_REPOSITORY,
    RaydiumCpmmIdl,
    decode_amm_v4_points,
    decode_cpmm_points,
)


REPORT_DIR = PROJECT_ROOT / "storage" / "research_reports"

PUMP_MIGRATION_WRAPPER = (
    "39azUYFWPz3VHgKCf3VChUwbpURdCHRxjWVowf5jUJjg"
)

PUMP_IDL_PATH = (
    PROJECT_ROOT
    / "vendor"
    / "pump-public-docs"
    / "idl"
    / "pump_amm.json"
)

WINDOW_SECONDS = 32.0
OUTCOME_SECONDS = 300.0
TOTAL_SECONDS = WINDOW_SECONDS + OUTCOME_SECONDS

POINT_FIELDS = [
    "mint",
    "pool",
    "route",
    "graduated_at",
    "phase",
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

DATASET_FIELDS = [
    "mint",
    "pool",
    "route",
    "graduation_signature",
    "graduated_at",
    "graduated_at_utc",
    "snapshot_timestamp",
    "snapshot_utc",
    "outcome_end_timestamp",
    "outcome_end_utc",
    "classification",
    "classification_reason",
    "pool_signature_count",
    "transaction_count",
    "exact_price_point_count",
    "exact_swap_count_0_32s",
    "exact_buy_count_0_32s",
    "exact_sell_count_0_32s",
    "buy_sol_total_32s",
    "buy_sol_median_32s",
    "buy_sol_avg_32s",
    "buy_sol_max_32s",
    "sell_sol_total_32s",
    "capital_density_sol_32s",
    "acceleration_ratio_32s",
    "wallet_feature_status",
    "n_distinct_wallets_32s",
    "wallet_to_buy_ratio_32s",
    "wallet_dispersion_32s",
    "verified_entry_price",
    "verified_entry_signature",
    "verified_entry_timestamp",
    "verified_peak_price_300s",
    "verified_peak_signature",
    "verified_peak_timestamp",
    "verified_peak_multiple_300s",
    "verified_hit_125x_300s",
    "verified_hit_150x_300s",
    "verified_hit_200x_300s",
    "rejected_reason_counts",
]

ROUTE_ORDER = {
    "PUMPSWAP": 0,
    "RAYDIUM_AMM_V4": 1,
    "RAYDIUM_CPMM": 2,
}


def sha256(path: Path) -> Optional[str]:
    if not path.exists():
        return None

    digest = hashlib.sha256()

    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(block)

    return digest.hexdigest()


def write_csv(
    path: Path,
    rows: List[Dict[str, Any]],
    fields: List[str],
) -> None:
    with path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=fields)
        writer.writeheader()

        for item in rows:
            row = {field: item.get(field) for field in fields}

            for field, value in row.items():
                if isinstance(value, (dict, list)):
                    row[field] = json.dumps(value, sort_keys=True)

            writer.writerow(row)


def artifact_paths() -> Dict[str, Path]:
    REPORT_DIR.mkdir(parents=True, exist_ok=True)

    return {
        "checkpoint": (
            REPORT_DIR / "verified_entry_dataset_checkpoint.jsonl"
        ),
        "dataset": (
            REPORT_DIR / "verified_entry_dataset.csv"
        ),
        "points": (
            REPORT_DIR / "verified_entry_points.csv"
        ),
        "summary": (
            REPORT_DIR / "verified_entry_dataset_summary.json"
        ),
    }


def read_checkpoint(
    checkpoint_path: Path,
) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    dataset_rows: List[Dict[str, Any]] = []
    point_rows: List[Dict[str, Any]] = []

    if not checkpoint_path.exists():
        return dataset_rows, point_rows

    with checkpoint_path.open("r", encoding="utf-8") as handle:
        for line in handle:
            try:
                record = json.loads(line)
            except json.JSONDecodeError:
                continue

            row = record.get("dataset_row")

            if isinstance(row, dict):
                dataset_rows.append(row)

            points = record.get("points")

            if isinstance(points, list):
                point_rows.extend(
                    point
                    for point in points
                    if isinstance(point, dict)
                )

    return dataset_rows, point_rows


def completed_migrations(
    checkpoint_path: Path,
) -> set[str]:
    rows, _ = read_checkpoint(checkpoint_path)

    return {
        str(row.get("graduation_signature") or "")
        for row in rows
        if row.get("graduation_signature")
    }


def append_checkpoint(
    checkpoint_path: Path,
    dataset_row: Dict[str, Any],
    points: List[Dict[str, Any]],
) -> None:
    with checkpoint_path.open("a", encoding="utf-8") as handle:
        handle.write(
            json.dumps(
                {
                    "dataset_row": dataset_row,
                    "points": points,
                }
            )
            + "\n"
        )


def rpc_program_owner_map(
    rpc: RpcClient,
    account_keys: List[str],
) -> Dict[str, str]:
    if not account_keys:
        return {}

    result = rpc.request(
        "getMultipleAccounts",
        [
            account_keys,
            {
                "encoding": "base64",
                "commitment": "finalized",
            },
        ],
    )

    values = (result or {}).get("value") or []
    owners: Dict[str, str] = {}

    for key, value in zip(account_keys, values):
        if isinstance(value, dict) and value.get("owner"):
            owners[key] = str(value["owner"])

    return owners


def identify_migration(
    rpc: RpcClient,
    signature: str,
    expected_block_time: float,
) -> Optional[Dict[str, Any]]:
    transaction = rpc.get_transaction(signature)

    if transaction is None:
        return None

    if (transaction.get("meta") or {}).get("err") is not None:
        return None

    account_keys = full_account_keys(transaction)
    owner_map = rpc_program_owner_map(rpc, account_keys)

    pool = None
    route = None

    for key in account_keys:
        owner = owner_map.get(key)

        if owner == PUMP_AMM_PROGRAM_ID:
            pool = key
            route = "PUMPSWAP"
            break

        if owner == RAYDIUM_AMM_V4_PROGRAM_ID:
            pool = key
            route = "RAYDIUM_AMM_V4"
            break

        if owner == RAYDIUM_CPMM_PROGRAM_ID:
            pool = key
            route = "RAYDIUM_CPMM"
            break

    if not pool or not route:
        return None

    token_counts: Counter[str] = Counter()

    for balance in (
        (transaction.get("meta") or {}).get("preTokenBalances") or []
    ) + (
        (transaction.get("meta") or {}).get("postTokenBalances") or []
    ):
        mint = str(balance.get("mint") or "")

        if mint and mint != WSOL_MINT:
            token_counts[mint] += 1

    if not token_counts:
        return None

    mint = token_counts.most_common(1)[0][0]
    graduated_at = finite(transaction.get("blockTime")) or expected_block_time

    if graduated_at <= 0:
        return None

    return {
        "mint": mint,
        "pool": pool,
        "route": route,
        "graduation_signature": signature,
        "graduated_at": graduated_at,
    }


def discover_migrations(
    rpc: RpcClient,
    lookback_hours: float,
    max_migrations: int,
) -> List[Dict[str, Any]]:
    cutoff = time.time() - (lookback_hours * 3600.0)
    before: Optional[str] = None
    discovered: List[Dict[str, Any]] = []
    seen_mints: set[str] = set()

    print(
        f"[DISCOVERY] wrapper={PUMP_MIGRATION_WRAPPER} | "
        f"lookback_hours={lookback_hours}",
        flush=True,
    )

    while len(discovered) < max_migrations:
        options: Dict[str, Any] = {
            "limit": 1000,
            "commitment": "finalized",
        }

        if before:
            options["before"] = before

        signatures = rpc.request(
            "getSignaturesForAddress",
            [PUMP_MIGRATION_WRAPPER, options],
        )

        if not isinstance(signatures, list) or not signatures:
            break

        reached_cutoff = False

        for item in signatures:
            block_time = finite(item.get("blockTime"))
            signature = str(item.get("signature") or "")

            if block_time is None or not signature:
                continue

            if block_time < cutoff:
                reached_cutoff = True
                break

            migration = identify_migration(
                rpc,
                signature,
                block_time,
            )

            if migration is None:
                continue

            if migration["mint"] in seen_mints:
                continue

            seen_mints.add(migration["mint"])
            discovered.append(migration)

            print(
                f"[DISCOVERED] {migration['route']} | "
                f"{migration['mint']} | {migration['pool']}",
                flush=True,
            )

            if len(discovered) >= max_migrations:
                break

        if reached_cutoff or len(signatures) < 1000:
            break

        before = str(signatures[-1].get("signature") or "")

        if not before:
            break

    return discovered


def route_points(
    transaction: Dict[str, Any],
    candidate: Dict[str, Any],
    signature: str,
    pump_idl: OfficialPumpAmmIdl,
    cpmm_idl: RaydiumCpmmIdl,
) -> Tuple[List[Dict[str, Any]], Counter[str]]:
    route = candidate["route"]

    if route == "PUMPSWAP":
        return exact_pumpswap_price_points(
            tx=transaction,
            candidate={
                **candidate,
                "destination": "PUMPSWAP",
                "snapshot_timestamp": (
                    candidate["graduated_at"] + WINDOW_SECONDS
                ),
            },
            idl=pump_idl,
            signature=signature,
        )

    if route == "RAYDIUM_AMM_V4":
        return decode_amm_v4_points(
            transaction,
            {
                **candidate,
                "destination": "RAYDIUM",
                "snapshot_timestamp": (
                    candidate["graduated_at"] + WINDOW_SECONDS
                ),
            },
            signature,
        )

    if route == "RAYDIUM_CPMM":
        return decode_cpmm_points(
            transaction,
            {
                **candidate,
                "destination": "RAYDIUM",
                "snapshot_timestamp": (
                    candidate["graduated_at"] + WINDOW_SECONDS
                ),
            },
            signature,
            cpmm_idl,
        )

    return [], Counter({"UNSUPPORTED_ROUTE": 1})


def build_candidate(
    candidate: Dict[str, Any],
    rpc: RpcClient,
    pump_idl: OfficialPumpAmmIdl,
    cpmm_idl: RaydiumCpmmIdl,
) -> Tuple[Dict[str, Any], List[Dict[str, Any]]]:
    graduation = float(candidate["graduated_at"])
    snapshot = graduation + WINDOW_SECONDS
    outcome_end = snapshot + OUTCOME_SECONDS

    result: Dict[str, Any] = {
        **candidate,
        "graduated_at_utc": utc(graduation),
        "snapshot_timestamp": snapshot,
        "snapshot_utc": utc(snapshot),
        "outcome_end_timestamp": outcome_end,
        "outcome_end_utc": utc(outcome_end),
        "classification": None,
        "classification_reason": None,
        "pool_signature_count": 0,
        "transaction_count": 0,
        "exact_price_point_count": 0,
        "exact_swap_count_0_32s": 0,
        "exact_buy_count_0_32s": 0,
        "exact_sell_count_0_32s": 0,
        "buy_sol_total_32s": None,
        "buy_sol_median_32s": None,
        "buy_sol_avg_32s": None,
        "buy_sol_max_32s": None,
        "sell_sol_total_32s": None,
        "capital_density_sol_32s": None,
        "acceleration_ratio_32s": None,
        "wallet_feature_status": (
            "PENDING_EXACT_INSTRUCTION_USER_ACCOUNT_EXTRACTION"
        ),
        "n_distinct_wallets_32s": None,
        "wallet_to_buy_ratio_32s": None,
        "wallet_dispersion_32s": None,
        "verified_entry_price": None,
        "verified_entry_signature": None,
        "verified_entry_timestamp": None,
        "verified_peak_price_300s": None,
        "verified_peak_signature": None,
        "verified_peak_timestamp": None,
        "verified_peak_multiple_300s": None,
        "verified_hit_125x_300s": None,
        "verified_hit_150x_300s": None,
        "verified_hit_200x_300s": None,
        "rejected_reason_counts": {},
    }

    signatures, error = rpc.pool_signatures(
        pool=candidate["pool"],
        start_timestamp=graduation,
        end_timestamp=outcome_end,
    )

    if error:
        result["classification"] = "UNRESOLVED_PRICE_PATH"
        result["classification_reason"] = error
        return result, []

    result["pool_signature_count"] = len(signatures)

    rejected: Counter[str] = Counter()
    all_points: List[Dict[str, Any]] = []

    for signature_row in reversed(signatures):
        signature = str(signature_row.get("signature") or "")

        if not signature:
            continue

        transaction = rpc.get_transaction(signature)

        if transaction is None:
            rejected["TRANSACTION_UNAVAILABLE"] += 1
            continue

        result["transaction_count"] += 1

        if (transaction.get("meta") or {}).get("err") is not None:
            rejected["TRANSACTION_ERROR"] += 1
            continue

        points, point_rejections = route_points(
            transaction,
            candidate,
            signature,
            pump_idl,
            cpmm_idl,
        )

        rejected.update(point_rejections)
        all_points.extend(points)

    for point in all_points:
        point["route"] = candidate["route"]
        point["graduated_at"] = graduation

        timestamp = float(point["timestamp"])

        if timestamp <= snapshot:
            point["phase"] = "ENTRY_0_32S"
        else:
            point["phase"] = "OUTCOME_32_332S"

    result["exact_price_point_count"] = len(all_points)
    result["rejected_reason_counts"] = dict(rejected)

    entry_points = [
        point
        for point in all_points
        if graduation <= float(point["timestamp"]) <= snapshot
    ]

    anchor_points = [
        point
        for point in all_points
        if float(point["timestamp"]) <= snapshot
    ]

    outcome_points = [
        point
        for point in all_points
        if snapshot <= float(point["timestamp"]) <= outcome_end
    ]

    buys = [
        abs(float(point["quote_vault_delta_sol"]))
        for point in entry_points
        if point["side"] == "buy"
    ]

    sells = [
        abs(float(point["quote_vault_delta_sol"]))
        for point in entry_points
        if point["side"] == "sell"
    ]

    result["exact_swap_count_0_32s"] = len(entry_points)
    result["exact_buy_count_0_32s"] = len(buys)
    result["exact_sell_count_0_32s"] = len(sells)
    result["buy_sol_total_32s"] = sum(buys)
    result["buy_sol_avg_32s"] = (
        sum(buys) / len(buys) if buys else 0.0
    )
    result["buy_sol_max_32s"] = max(buys) if buys else 0.0
    result["sell_sol_total_32s"] = sum(sells)
    result["capital_density_sol_32s"] = sum(buys)

    if buys:
        ordered_buys = sorted(buys)
        middle = len(ordered_buys) // 2

        result["buy_sol_median_32s"] = (
            ordered_buys[middle]
            if len(ordered_buys) % 2 == 1
            else (
                ordered_buys[middle - 1]
                + ordered_buys[middle]
            ) / 2.0
        )
    else:
        result["buy_sol_median_32s"] = 0.0

    early_buy_sol = sum(
        abs(float(point["quote_vault_delta_sol"]))
        for point in entry_points
        if point["side"] == "buy"
        and float(point["timestamp"]) < graduation + 16.0
    )

    late_buy_sol = sum(
        abs(float(point["quote_vault_delta_sol"]))
        for point in entry_points
        if point["side"] == "buy"
        and float(point["timestamp"]) >= graduation + 16.0
    )

    result["acceleration_ratio_32s"] = (
        late_buy_sol / early_buy_sol
        if early_buy_sol > 0.0
        else (0.1 if late_buy_sol > 0.0 else 0.0)
    )

    if not anchor_points:
        result["classification"] = "UNRESOLVED_PRICE_PATH"
        result["classification_reason"] = (
            "NO_EXACT_ROUTE_VAULT_PRICE_AT_OR_BEFORE_32S"
        )
        return result, all_points

    if not outcome_points:
        result["classification"] = "UNRESOLVED_PRICE_PATH"
        result["classification_reason"] = (
            "NO_EXACT_ROUTE_VAULT_PRICE_AFTER_32S"
        )
        return result, all_points

    entry = max(
        anchor_points,
        key=lambda point: float(point["timestamp"]),
    )
    peak = max(
        outcome_points,
        key=lambda point: float(point["price_sol_per_token"]),
    )

    entry_price = float(entry["price_sol_per_token"])
    peak_price = float(peak["price_sol_per_token"])
    peak_multiple = peak_price / entry_price

    result.update(
        {
            "classification": "VERIFIED_PRICE_PATH",
            "classification_reason": (
                "EXACT_ROUTE_POOL_VAULT_PRICE_PATH"
            ),
            "verified_entry_price": entry_price,
            "verified_entry_signature": entry["signature"],
            "verified_entry_timestamp": entry["timestamp"],
            "verified_peak_price_300s": peak_price,
            "verified_peak_signature": peak["signature"],
            "verified_peak_timestamp": peak["timestamp"],
            "verified_peak_multiple_300s": peak_multiple,
            "verified_hit_125x_300s": int(peak_multiple >= 1.25),
            "verified_hit_150x_300s": int(peak_multiple >= 1.50),
            "verified_hit_200x_300s": int(peak_multiple >= 2.00),
        }
    )

    return result, all_points


def acceptance_select(
    candidates: List[Dict[str, Any]],
) -> List[Dict[str, Any]]:
    quotas = {
        "PUMPSWAP": 3,
        "RAYDIUM_AMM_V4": 2,
        "RAYDIUM_CPMM": 1,
    }

    selected: List[Dict[str, Any]] = []

    for route in quotas:
        route_candidates = [
            candidate
            for candidate in candidates
            if candidate["route"] == route
        ]
        selected.extend(route_candidates[:quotas[route]])

    return selected


def write_summary(
    summary_path: Path,
    rows: List[Dict[str, Any]],
    arguments: argparse.Namespace,
    pump_idl: OfficialPumpAmmIdl,
    cpmm_idl: RaydiumCpmmIdl,
) -> None:
    verified = [
        row
        for row in rows
        if row.get("classification") == "VERIFIED_PRICE_PATH"
    ]

    by_route = Counter(
        str(row.get("route") or "UNKNOWN")
        for row in rows
    )

    verified_by_route = Counter(
        str(row.get("route") or "UNKNOWN")
        for row in verified
    )

    verified_2x_by_route = Counter(
        str(row.get("route") or "UNKNOWN")
        for row in verified
        if int(row.get("verified_hit_200x_300s") or 0) == 1
    )

    payload = {
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "mode": (
            "ACCEPTANCE_SIX_ROUTE_SAMPLE"
            if arguments.acceptance
            else "FULL_BATCH"
        ),
        "source": {
            "migration_wrapper": PUMP_MIGRATION_WRAPPER,
            "lookback_hours": arguments.lookback_hours,
        },
        "pinned_protocol_sources": {
            "pump_amm_program": PUMP_AMM_PROGRAM_ID,
            "pump_amm_idl_commit": git_commit(
                PROJECT_ROOT / "vendor" / "pump-public-docs"
            ),
            "pump_amm_idl_sha256": sha256(PUMP_IDL_PATH),
            "raydium_amm_v4_program": RAYDIUM_AMM_V4_PROGRAM_ID,
            "raydium_cpmm_program": RAYDIUM_CPMM_PROGRAM_ID,
            "raydium_cpmm_idl_commit": cpmm_idl.commit,
            "raydium_cpmm_idl_sha256": cpmm_idl.sha256,
        },
        "candidate_counts": {
            "processed": len(rows),
            "verified_price_paths": len(verified),
            "verified_2x": sum(
                int(row.get("verified_hit_200x_300s") or 0)
                for row in verified
            ),
            "by_route": dict(by_route),
            "verified_by_route": dict(verified_by_route),
            "verified_2x_by_route": dict(verified_2x_by_route),
        },
        "acceptance_coverage": {
            route: by_route.get(route, 0)
            for route in ROUTE_ORDER
        },
        "classification_counts": dict(
            Counter(
                str(row.get("classification") or "UNKNOWN")
                for row in rows
            )
        ),
        "reason_counts": dict(
            Counter(
                str(row.get("classification_reason") or "UNKNOWN")
                for row in rows
            )
        ),
        "wallet_feature_note": (
            "Wallet-count fields are intentionally null in this first "
            "canonical-builder version. Prices and SOL flow derive only "
            "from exact route vault deltas. The next isolated enhancement "
            "will extract canonical user accounts from each decoded swap "
            "instruction; no signer fallback is used."
        ),
    }

    with summary_path.open("w", encoding="utf-8") as handle:
        json.dump(payload, handle, indent=2)


def parse_arguments() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description=(
            "Read-only historical Pump.fun graduation → canonical "
            "route-vault entry dataset builder."
        )
    )

    parser.add_argument(
        "--acceptance",
        action="store_true",
        help=(
            "Attempt the six-route acceptance sample: "
            "3 PumpSwap, 2 Raydium AMM v4, 1 Raydium CPMM."
        ),
    )
    parser.add_argument(
        "--lookback-hours",
        type=float,
        default=24.0,
    )
    parser.add_argument(
        "--max-migrations",
        type=int,
        default=250,
    )
    parser.add_argument(
        "--workers",
        type=int,
        default=3,
    )
    parser.add_argument(
        "--reset",
        action="store_true",
        help="Delete only this builder's research artifacts.",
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
    elif raw_rpc.startswith(("https://", "http://")):
        rpc_endpoint = raw_rpc
    else:
        rpc_endpoint = "https://" + raw_rpc

    if not PUMP_IDL_PATH.exists():
        print(f"Missing Pump AMM IDL: {PUMP_IDL_PATH}")
        return 1

    if not RAYDIUM_CPMM_IDL_PATH.exists():
        print(
            "Missing Raydium CPMM IDL. Expected: "
            f"{RAYDIUM_CPMM_IDL_PATH}"
        )
        return 1

    output = artifact_paths()

    if arguments.reset:
        for path in output.values():
            if path.exists():
                path.unlink()

    pump_idl = OfficialPumpAmmIdl(
        PUMP_IDL_PATH,
        git_commit(PROJECT_ROOT / "vendor" / "pump-public-docs"),
    )
    cpmm_idl = RaydiumCpmmIdl(RAYDIUM_CPMM_IDL_PATH)
    rpc = RpcClient(rpc_endpoint)

    discovered = discover_migrations(
        rpc=rpc,
        lookback_hours=arguments.lookback_hours,
        max_migrations=arguments.max_migrations,
    )

    if arguments.acceptance:
        candidates = acceptance_select(discovered)
    else:
        candidates = discovered

    completed = completed_migrations(output["checkpoint"])

    pending = [
        candidate
        for candidate in candidates
        if candidate["graduation_signature"] not in completed
    ]

    print("\n=== VERIFIED ENTRY DATASET BUILDER ===")
    print(
        {
            "mode": (
                "ACCEPTANCE_SIX_ROUTE_SAMPLE"
                if arguments.acceptance
                else "FULL_BATCH"
            ),
            "discovered_migrations": len(discovered),
            "selected_candidates": len(candidates),
            "already_completed": len(completed),
            "remaining_this_run": len(pending),
            "route_counts": dict(
                Counter(
                    candidate["route"]
                    for candidate in candidates
                )
            ),
        }
    )

    with ThreadPoolExecutor(
        max_workers=max(1, arguments.workers)
    ) as executor:
        futures = {
            executor.submit(
                build_candidate,
                candidate,
                rpc,
                pump_idl,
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
                row, points = future.result()
            except Exception as error:
                row = {
                    **candidate,
                    "classification": "UNRESOLVED_PRICE_PATH",
                    "classification_reason": (
                        f"BUILDER_EXCEPTION:"
                        f"{type(error).__name__}:{error}"
                    ),
                    "rejected_reason_counts": {},
                }
                points = []

            append_checkpoint(output["checkpoint"], row, points)

            print(
                f"[{number}/{len(pending)}] "
                f"{row['route']} | {row['mint']} | "
                f"{row.get('classification')} | "
                f"peak={row.get('verified_peak_multiple_300s')} | "
                f"points={row.get('exact_price_point_count', 0)}",
                flush=True,
            )

    checkpoint_rows, checkpoint_points = read_checkpoint(
        output["checkpoint"]
    )

    row_map = {
        str(row.get("graduation_signature") or ""): row
        for row in checkpoint_rows
        if row.get("graduation_signature")
    }

    point_map = {
        (
            str(point.get("mint") or ""),
            str(point.get("signature") or ""),
            str(point.get("phase") or ""),
            str(point.get("instruction_name") or ""),
        ): point
        for point in checkpoint_points
    }

    final_rows = sorted(
        row_map.values(),
        key=lambda row: float(row.get("graduated_at") or 0.0),
    )
    final_points = sorted(
        point_map.values(),
        key=lambda point: (
            float(point.get("graduated_at") or 0.0),
            float(point.get("timestamp") or 0.0),
        ),
    )

    write_csv(output["dataset"], final_rows, DATASET_FIELDS)
    write_csv(output["points"], final_points, POINT_FIELDS)
    write_summary(
        output["summary"],
        final_rows,
        arguments,
        pump_idl,
        cpmm_idl,
    )

    print("\n=== BUILDER COMPLETE ===")
    print(f"Dataset: {output['dataset']}")
    print(f"Points:  {output['points']}")
    print(f"Summary: {output['summary']}")

    return 0


if __name__ == "__main__":
    sys.exit(main())