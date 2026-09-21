"""Audit recorded trades and summarize net paper PnL by lifecycle agent."""

from __future__ import annotations

import csv
import json
import re
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional


ROOT = Path(__file__).resolve().parent
JSON_LEDGER = ROOT / "trade_ledger.json"
CSV_LEDGER = ROOT / "trade_ledger.csv"
AGENTS = {
    "agent-fib": "FibAgent Fred",
    "agent-grid": "GridAgent Greg",
    "agent-ml": "ML Alpha Model",
    "agent-wally": "WalletTracker Wally",
    "agent-max": "MicroScaler Max",
}


@dataclass
class CompletedTrade:
    timestamp: str
    position_id: str
    mint: str
    agent_id: str
    entry_price: Optional[float]
    exit_price: Optional[float]
    allocation_sol: float
    fees_sol: float
    net_pnl_sol: float
    return_multiple: float


def _number(value: Any) -> Optional[float]:
    if value is None or value == "" or value == "-":
        return None
    if isinstance(value, (int, float)):
        return float(value)
    match = re.search(r"[-+]?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?", str(value).replace(",", ""))
    return float(match.group()) if match else None


def _timestamp(value: Any) -> str:
    if isinstance(value, (int, float)):
        return datetime.fromtimestamp(float(value)).strftime("%Y-%m-%d %H:%M:%S")
    return str(value or "-")


def _agent_id(record: Dict[str, Any]) -> str:
    direct = str(record.get("agent_id") or record.get("owning_agent_id") or "").lower()
    if direct in AGENTS:
        return direct
    strategy = str(record.get("strategy") or record.get("strategy_source") or "").lower()
    for agent_id in AGENTS:
        if agent_id in strategy:
            return agent_id
    names = {name.lower(): agent_id for agent_id, name in AGENTS.items()}
    for name, agent_id in names.items():
        if name in strategy:
            return agent_id
    return "agent-ml"


def _is_completed(record: Dict[str, Any]) -> bool:
    action = str(record.get("action") or record.get("event_name") or "").upper()
    status = str(record.get("status") or "").upper()
    return action.startswith("CLOSED") or status.startswith("CLOSED") or status in {
        "CLOSED",
        "COMPLETE",
        "COMPLETED",
        "EXITED",
    }


def _records_from_json() -> List[Dict[str, Any]]:
    if not JSON_LEDGER.exists():
        return []
    try:
        payload = json.loads(JSON_LEDGER.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        print(f"[WARN] Could not read {JSON_LEDGER.name}: {error}")
        return []
    if isinstance(payload, list):
        return [item for item in payload if isinstance(item, dict)]
    if isinstance(payload, dict):
        records = payload.get("trades") or payload.get("records") or [payload]
        return [item for item in records if isinstance(item, dict)]
    return []


def _records_from_csv() -> List[Dict[str, Any]]:
    if not CSV_LEDGER.exists():
        return []
    try:
        with CSV_LEDGER.open("r", newline="", encoding="utf-8") as handle:
            return [dict(row) for row in csv.DictReader(handle)]
    except (OSError, csv.Error) as error:
        print(f"[WARN] Could not read {CSV_LEDGER.name}: {error}")
        return []


def _completed_records() -> List[Dict[str, Any]]:
    records = _records_from_json()
    source = JSON_LEDGER.name
    if not records:
        records = _records_from_csv()
        source = CSV_LEDGER.name
    if records:
        print(f"[SOURCE] Reading {source}")
    else:
        print("[SOURCE] No trade_ledger.json or trade_ledger.csv found")
    completed = [record for record in records if _is_completed(record)]
    unique: Dict[str, Dict[str, Any]] = {}
    for record in completed:
        key = str(record.get("position_id") or record.get("positionId") or record.get("mint") or id(record))
        unique[key] = record
    return list(unique.values())


def _trade_from_record(record: Dict[str, Any]) -> CompletedTrade:
    allocation = _number(record.get("allocation_sol") or record.get("Allocation (SOL)")) or 0.0
    entry = _number(record.get("entry_price") or record.get("Entry Price"))
    exit_price = _number(record.get("exit_price") or record.get("Exit Price"))
    fees = _number(record.get("fees_sol") or record.get("fee_sol") or record.get("Fees Deducted")) or 0.0
    explicit_net = _number(record.get("net_realized_pnl_sol") or record.get("net_pnl_sol") or record.get("net_trade_pnl_sol"))
    return_pct = _number(record.get("trade_return_pct") or record.get("Trade Return (%)"))
    if return_pct is not None and "Trade Return (%)" in record:
        return_pct /= 100.0
    if explicit_net is None:
        explicit_net = (return_pct * allocation if return_pct is not None else 0.0) - fees
    return_multiple = explicit_net / allocation if allocation else 0.0
    return CompletedTrade(
        timestamp=_timestamp(record.get("timestamp") or record.get("Timestamp")),
        position_id=str(record.get("position_id") or record.get("Position ID") or "-"),
        mint=str(record.get("mint") or record.get("Mint Address") or "-"),
        agent_id=_agent_id(record),
        entry_price=entry,
        exit_price=exit_price,
        allocation_sol=allocation,
        fees_sol=fees,
        net_pnl_sol=explicit_net,
        return_multiple=return_multiple,
    )


def _fallback_active_positions() -> List[Dict[str, Any]]:
    try:
        from module_4_lifecycle_execution import LifecycleExecutionGuard

        guard = LifecycleExecutionGuard(simulated_latency_ms=0)
        return [
            {
                "position_id": position.position_id,
                "mint": position.mint,
                "agent_id": position.agent_id,
                "entry_price": position.effective_entry_price,
                "allocation_sol": position.position_size_sol,
            }
            for position in guard.portfolio.open_positions.values()
        ]
    except Exception as error:
        print(f"[WARN] Lifecycle fallback unavailable: {error}")
        return []


def _print_trade_table(trades: Iterable[CompletedTrade]) -> None:
    print("\nCOMPLETED TRADE AUDIT")
    headers = ["Timestamp", "Position ID / Token Mint", "Strategy / Owner", "Entry -> Exit", "Alloc / Fees", "Net PnL", "Return"]
    widths = [19, 34, 24, 27, 16, 12, 10]
    print(" | ".join(header.ljust(width) for header, width in zip(headers, widths)))
    print("-+-".join("-" * width for width in widths))
    count = 0
    for trade in trades:
        count += 1
        entry = f"{trade.entry_price:.8g}" if trade.entry_price is not None else "-"
        exit_price = f"{trade.exit_price:.8g}" if trade.exit_price is not None else "-"
        identity = f"{trade.position_id[:18]} / {trade.mint[:14]}"
        print(" | ".join([
            trade.timestamp[:19].ljust(widths[0]),
            identity.ljust(widths[1]),
            f"{trade.agent_id} / {AGENTS[trade.agent_id]}"[:widths[2]].ljust(widths[2]),
            f"{entry} -> {exit_price}"[:widths[3]].ljust(widths[3]),
            f"{trade.allocation_sol:.4f} / {trade.fees_sol:.4f}".ljust(widths[4]),
            f"{trade.net_pnl_sol:+.4f} SOL".ljust(widths[5]),
            f"{trade.return_multiple:+.2f}x".ljust(widths[6]),
        ]))
    if count == 0:
        print("No completed trades recorded.")


def _print_summary(trades: List[CompletedTrade]) -> None:
    pnl_by_agent = {agent_id: 0.0 for agent_id in AGENTS}
    for trade in trades:
        pnl_by_agent[trade.agent_id] += trade.net_pnl_sol
    print("\n+" + "=" * 78 + "+")
    print("| PER-AGENT PNL SUMMARY".ljust(79) + "|")
    print("+" + "-" * 78 + "+")
    for agent_id, name in AGENTS.items():
        current = 1.0 + pnl_by_agent[agent_id]
        print(f"| {name:<24} Starting 1.0000 SOL -> Current {current:>8.4f} SOL -> Net PnL {pnl_by_agent[agent_id]:+8.4f} SOL |")
    global_pnl = sum(pnl_by_agent.values())
    print("+" + "-" * 78 + "+")
    print(f"| {'Global Portfolio Total':<24} Starting 5.0000 SOL -> Current {5.0 + global_pnl:>8.4f} SOL -> Net PnL {global_pnl:+8.4f} SOL |")
    print("+" + "=" * 78 + "+")


def main() -> None:
    records = _completed_records()
    trades = [_trade_from_record(record) for record in records]
    if not trades:
        active = _fallback_active_positions()
        if active:
            print(f"[FALLBACK] Found {len(active)} active position(s); completed-trade table remains empty.")
        else:
            print("[FALLBACK] Lifecycle guard has no active positions.")
    _print_trade_table(trades)
    _print_summary(trades)


if __name__ == "__main__":
    main()
