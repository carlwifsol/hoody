from __future__ import annotations

import json
import time
from collections import Counter
from pathlib import Path
from typing import Any, Dict, Optional

from src.research.curve_outcome_ledger import CurveOutcomeLedger


ENTRY_SIZE_SOL = 0.025
CANONICAL_PROVENANCE = "canonical_account"
OUTPUT_PATH = Path("research") / "curve_execution_label_report.json"


def quote_buy_tokens(sol_in: float, sol_reserves: float, token_reserves: float) -> float:
    if sol_in <= 0 or sol_reserves <= 0 or token_reserves <= 0:
        return 0.0
    invariant = sol_reserves * token_reserves
    next_sol = sol_reserves + sol_in
    next_tokens = invariant / next_sol
    return max(0.0, token_reserves - next_tokens)


def quote_sell_sol(tokens_in: float, sol_reserves: float, token_reserves: float) -> float:
    if tokens_in <= 0 or sol_reserves <= 0 or token_reserves <= 0:
        return 0.0
    invariant = sol_reserves * token_reserves
    next_tokens = token_reserves + tokens_in
    next_sol = invariant / next_tokens
    return max(0.0, sol_reserves - next_sol)


def incomplete_result(
    candidate: Any,
    reason: str,
    provenance_summary: str,
) -> Dict[str, Any]:
    return {
        "mint": candidate["mint"],
        "snapshot_timestamp": float(candidate["snapshot_timestamp"]),
        "label_end_timestamp": float(candidate["observation_end_timestamp"]),
        "label_status": "INCOMPLETE_EXECUTION_LABEL",
        "completeness_reason": reason,
        "entry_event_timestamp": None,
        "entry_virtual_sol_reserves": None,
        "entry_virtual_token_reserves": None,
        "entry_tokens_received": None,
        "entry_gross_sol": float(candidate["entry_size_sol"]),
        "buy_fee_sol": None,
        "priority_fee_sol": None,
        "sell_fee_sol": None,
        "maximum_gross_sell_sol": None,
        "maximum_gross_multiple": None,
        "maximum_net_sell_sol": None,
        "maximum_net_multiple": None,
        "hit_150x_net_300s": None,
        "hit_200x_net_300s": None,
        "fee_inputs_complete": 0,
        "canonical_state_complete": 0,
        "source_provenance_summary": provenance_summary,
        "calculated_at": time.time(),
    }


def finalize_due_labels() -> list[Dict[str, Any]]:
    ledger = CurveOutcomeLedger()
    results: list[Dict[str, Any]] = []

    for candidate in ledger.due_candidates():
        events = ledger.candidate_events(candidate["mint"])
        provenance_counts = Counter(event["provenance"] for event in events)
        provenance_summary = json.dumps(dict(provenance_counts), sort_keys=True)

        if not events:
            result = incomplete_result(
                candidate,
                "NO_RETAINED_STATE_EVENTS",
                provenance_summary,
            )
            ledger.save_label(result)
            results.append(result)
            continue

        start = float(candidate["snapshot_timestamp"])
        end = float(candidate["observation_end_timestamp"])

        entry = next(
            (
                event
                for event in events
                if float(event["event_timestamp"]) >= start
                and event["virtual_sol_reserves"] is not None
                and event["virtual_token_reserves"] is not None
            ),
            None,
        )

        end_coverage = max(float(event["event_timestamp"]) for event in events)

        if entry is None:
            result = incomplete_result(
                candidate,
                "NO_STATE_AT_OR_AFTER_30_SECOND_SNAPSHOT",
                provenance_summary,
            )
            ledger.save_label(result)
            results.append(result)
            continue

        if end_coverage < end:
            result = incomplete_result(
                candidate,
                "STATE_SEQUENCE_DOES_NOT_REACH_300_SECONDS",
                provenance_summary,
            )
            ledger.save_label(result)
            results.append(result)
            continue

        canonical_complete = all(
            event["provenance"] == CANONICAL_PROVENANCE
            for event in events
            if start <= float(event["event_timestamp"]) <= end
        )

        if not canonical_complete:
            result = incomplete_result(
                candidate,
                "NON_CANONICAL_OR_RECONSTRUCTED_CURVE_STATE",
                provenance_summary,
            )
            ledger.save_label(result)
            results.append(result)
            continue

        entry_sol_reserves = float(entry["virtual_sol_reserves"])
        entry_token_reserves = float(entry["virtual_token_reserves"])
        entry_tokens = quote_buy_tokens(
            ENTRY_SIZE_SOL,
            entry_sol_reserves,
            entry_token_reserves,
        )

        if entry_tokens <= 0:
            result = incomplete_result(
                candidate,
                "INVALID_ENTRY_CURVE_QUOTE",
                provenance_summary,
            )
            ledger.save_label(result)
            results.append(result)
            continue

        gross_sell_quotes = []
        for event in events:
            event_time = float(event["event_timestamp"])
            if event_time < start or event_time > end:
                continue
            if event["virtual_sol_reserves"] is None:
                continue
            if event["virtual_token_reserves"] is None:
                continue

            gross_sell_quotes.append(
                quote_sell_sol(
                    entry_tokens,
                    float(event["virtual_sol_reserves"]),
                    float(event["virtual_token_reserves"]),
                )
            )

        if not gross_sell_quotes:
            result = incomplete_result(
                candidate,
                "NO_POST_ENTRY_SELL_QUOTES",
                provenance_summary,
            )
            ledger.save_label(result)
            results.append(result)
            continue

        maximum_gross_sell = max(gross_sell_quotes)
        maximum_gross_multiple = maximum_gross_sell / ENTRY_SIZE_SOL

        result = {
            "mint": candidate["mint"],
            "snapshot_timestamp": start,
            "label_end_timestamp": end,
            "label_status": "GROSS_CURVE_REPLAY_ONLY",
            "completeness_reason": (
                "CANONICAL_CURVE_STATE_PRESENT_BUT_FEE_AND_PRIORITY_COST_"
                "INPUTS_NOT_RECORDED"
            ),
            "entry_event_timestamp": float(entry["event_timestamp"]),
            "entry_virtual_sol_reserves": entry_sol_reserves,
            "entry_virtual_token_reserves": entry_token_reserves,
            "entry_tokens_received": entry_tokens,
            "entry_gross_sol": ENTRY_SIZE_SOL,
            "buy_fee_sol": None,
            "priority_fee_sol": None,
            "sell_fee_sol": None,
            "maximum_gross_sell_sol": maximum_gross_sell,
            "maximum_gross_multiple": maximum_gross_multiple,
            "maximum_net_sell_sol": None,
            "maximum_net_multiple": None,
            "hit_150x_net_300s": None,
            "hit_200x_net_300s": None,
            "fee_inputs_complete": 0,
            "canonical_state_complete": 1,
            "source_provenance_summary": provenance_summary,
            "calculated_at": time.time(),
        }
        ledger.save_label(result)
        results.append(result)

    return results


if __name__ == "__main__":
    finalized = finalize_due_labels()
    OUTPUT_PATH.write_text(
        json.dumps(finalized, indent=2, sort_keys=True),
        encoding="utf-8",
    )
    print(f"Finalized labels: {len(finalized)}")
    print(f"Report: {OUTPUT_PATH}")
    for row in finalized:
        print(
            row["mint"],
            row["label_status"],
            row["completeness_reason"],
        )