"""One-time importer for historical Hoody telemetry, logs, and trade ledgers.

Usage examples:
  python historical_log_import.py --log live_execution.log --log trades.log
  python historical_log_import.py --log "logs/*.log" --jsonl ml_execution_ledger.jsonl
  python historical_log_import.py --csv market_research_audit.csv --dry-run
"""
import argparse
import csv
import glob
import json
import re
import sqlite3
from collections import defaultdict
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional

DEFAULT_DB = Path("storage/trading_ledger.db")
LOG_TS = re.compile(r"^(?P<ts>\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:,\d{3})?)")
GRAD = re.compile(r"\[GRADUATED\]\s+(?P<mint>\S+)\s+->\s+(?P<destination>\S+)\s+(?P<signature>\S+)\s+pool=(?P<pool>\S+)")
POST = re.compile(
    r"\[POST_GRAD_32S\].*?mint=(?P<mint>\S+).*?destination=(?P<destination>\S+).*?pool=(?P<pool>\S+).*?"
    r"graduated_at=(?P<graduated_at>[\d.]+).*?signature=(?P<signature>\S+).*?swaps=(?P<swaps>\d+).*?"
    r"buys=(?P<buys>\d+).*?sells=(?P<sells>\d+).*?volume=(?P<volume>[\d.]+)\s+SOL.*?wallets=(?P<wallets>\d+)"
)
OLD_POST = re.compile(
    r"\[POST-GRAD WINDOW CLOSED\]\s+Mint:\s*(?P<mint>\S+).*?Buys:\s*(?P<buys>\d+).*?"
    r"Vol:\s*(?P<volume>[\d.]+)\s*SOL.*?Wallets:\s*(?P<wallets>\d+).*?MC:\s*\$(?P<mc>[\d,.]*)"
)
OPEN = re.compile(r"\[POSITION OPENED\].*?Mint:\s*(?P<mint>\S+)")
CLOSE = re.compile(r"(?:STOP LOSS|TAKE PROFIT|TTL STALE).*?Mint:\s*(?P<mint>\S+)")


def ts_from_line(line: str) -> float:
    match = LOG_TS.search(line)
    if not match:
        return 0.0
    value = match.group("ts")
    for fmt in ("%Y-%m-%d %H:%M:%S,%f", "%Y-%m-%d %H:%M:%S"):
        try:
            return datetime.strptime(value, fmt).timestamp()
        except ValueError:
            pass
    return 0.0


def as_float(value: Any, default: float = 0.0) -> float:
    try:
        return float(str(value).replace(",", ""))
    except (TypeError, ValueError):
        return default


def as_int(value: Any, default: int = 0) -> int:
    try:
        return int(float(value))
    except (TypeError, ValueError):
        return default


def expand_paths(values: Iterable[str]) -> List[Path]:
    paths: List[Path] = []
    for value in values:
        matches = glob.glob(value)
        if matches:
            paths.extend(Path(match) for match in matches)
        elif Path(value).exists():
            paths.append(Path(value))
    return sorted(set(paths))


def ensure_import_columns(conn: sqlite3.Connection) -> None:
    cur = conn.cursor()
    cols = {row[1] for row in cur.execute("PRAGMA table_info(pump_graduations)")}
    wanted = {
        "data_source": "TEXT",
        "historical_outcome": "INTEGER",
        "realized_pnl_sol": "REAL",
        "entry_to_exit_return_pct": "REAL",
        "peak_multiple": "REAL",
        "hold_time_seconds": "REAL",
        "exit_reason": "TEXT",
        "ml_probability": "REAL",
        "ml_reason": "TEXT",
    }
    for name, kind in wanted.items():
        if name not in cols:
            cur.execute(f"ALTER TABLE pump_graduations ADD COLUMN {name} {kind}")
    conn.commit()


def read_logs(paths: List[Path]) -> Dict[str, Dict[str, Any]]:
    records: Dict[str, Dict[str, Any]] = {}
    opened: Dict[str, float] = {}
    for path in paths:
        for raw in path.read_text(encoding="utf-8", errors="ignore").splitlines():
            line_ts = ts_from_line(raw)
            m = GRAD.search(raw)
            if m:
                d = m.groupdict()
                record = records.setdefault(d["mint"], {"mint": d["mint"]})
                record.update({
                    "destination": d["destination"], "signature": d["signature"], "pool": d["pool"],
                    "graduated_at": line_ts or record.get("graduated_at", 0.0), "detected_at": line_ts,
                    "data_source": "HISTORICAL_LOG",
                })
                continue
            m = POST.search(raw)
            if m:
                d = m.groupdict()
                record = records.setdefault(d["mint"], {"mint": d["mint"]})
                record.update({
                    "destination": d["destination"], "signature": d["signature"], "pool": d["pool"],
                    "graduated_at": as_float(d["graduated_at"], line_ts), "detected_at": line_ts,
                    "n_amm_swaps_post_grad": as_int(d["swaps"]), "n_buys_30s": as_int(d["buys"]),
                    "n_sells_30s": as_int(d["sells"]), "buy_sol_total_30s": as_float(d["volume"]),
                    "n_distinct_wallets_30s": as_int(d["wallets"]), "window_seconds": 32.0,
                    "data_source": "HISTORICAL_LOG",
                })
                continue
            m = OLD_POST.search(raw)
            if m:
                d = m.groupdict()
                record = records.setdefault(d["mint"], {"mint": d["mint"]})
                record.update({
                    "graduated_at": record.get("graduated_at", line_ts), "detected_at": line_ts,
                    "n_buys_30s": as_int(d["buys"]), "buy_sol_total_30s": as_float(d["volume"]),
                    "n_distinct_wallets_30s": as_int(d["wallets"]), "current_market_cap_usd": as_float(d["mc"]),
                    "window_seconds": 32.0, "data_source": "HISTORICAL_LOG",
                })
                continue
            m = OPEN.search(raw)
            if m:
                opened[m.group("mint")] = line_ts
                continue
            m = CLOSE.search(raw)
            if m:
                mint = m.group("mint")
                record = records.setdefault(mint, {"mint": mint})
                record["exit_reason"] = raw
                if mint in opened and line_ts:
                    record["hold_time_seconds"] = max(0.0, line_ts - opened[mint])
    return records


def read_jsonl(paths: List[Path], records: Dict[str, Dict[str, Any]]) -> None:
    for path in paths:
        for line in path.read_text(encoding="utf-8", errors="ignore").splitlines():
            try:
                item = json.loads(line)
            except json.JSONDecodeError:
                continue
            mint = str(item.get("mint") or item.get("token_mint") or "")
            if not mint:
                continue
            record = records.setdefault(mint, {"mint": mint})
            pnl = item.get("pnl_pct", item.get("net_pnl_sol"))
            record.update({
                "historical_outcome": as_int(item.get("outcome")),
                "realized_pnl_sol": as_float(item.get("net_pnl_sol")),
                "entry_to_exit_return_pct": as_float(pnl),
                "exit_reason": str(item.get("exit_reason") or record.get("exit_reason") or ""),
                "data_source": "HISTORICAL_JSONL",
            })


def read_csvs(paths: List[Path], records: Dict[str, Dict[str, Any]]) -> None:
    for path in paths:
        with path.open("r", encoding="utf-8", errors="ignore", newline="") as fh:
            for item in csv.DictReader(fh):
                mint = str(item.get("mint") or item.get("token_mint") or "")
                if not mint or mint.endswith("_TEST_MINT"):
                    continue
                record = records.setdefault(mint, {"mint": mint})
                record.update({
                    "graduated_at": record.get("graduated_at", as_float(item.get("timestamp"))),
                    "detected_at": as_float(item.get("timestamp")),
                    "current_market_cap_usd": as_float(item.get("market_cap_usd")),
                    "buy_sol_total_30s": as_float(item.get("buy_sol_total_30s")),
                    "n_amm_swaps_post_grad": as_int(item.get("n_pump_fun_txs_post_grad")),
                    "n_distinct_wallets_30s": as_int(item.get("n_distinct_wallets_30s")),
                    "ml_probability": as_float(item.get("ml_probability")),
                    "ml_reason": str(item.get("reason") or ""),
                    "data_source": "HISTORICAL_CSV",
                })


def merge_sqlite_trades(conn: sqlite3.Connection, records: Dict[str, Dict[str, Any]]) -> None:
    cur = conn.cursor()
    rows = cur.execute("SELECT * FROM token_trades").fetchall()
    names = [d[0] for d in cur.description]
    for row in rows:
        item = dict(zip(names, row))
        mint = str(item.get("token_mint") or "")
        if not mint:
            continue
        record = records.setdefault(mint, {"mint": mint})
        record.update({
            "buy_sol_total_30s": item.get("buy_sol_total_30s") or record.get("buy_sol_total_30s", 0.0),
            "n_buys_30s": item.get("n_buys_30s") or record.get("n_buys_30s", 0),
            "n_sells_30s": item.get("n_sells_30s") or record.get("n_sells_30s", 0),
            "n_distinct_wallets_30s": item.get("n_distinct_wallets_30s") or record.get("n_distinct_wallets_30s", 0),
            "wallet_to_buy_ratio_30s": item.get("wallet_to_buy_ratio_30s") or record.get("wallet_to_buy_ratio_30s", 0.0),
            "ml_probability": item.get("ml_probability") or record.get("ml_probability", 0.0),
            "ml_reason": item.get("ml_reason") or record.get("ml_reason", ""),
            "realized_pnl_sol": item.get("net_pnl_sol"),
            "peak_multiple": item.get("peak_multiple_from_entry"),
            "hold_time_seconds": item.get("hold_time_seconds"),
            "exit_reason": item.get("final_status") or record.get("exit_reason", ""),
            "historical_outcome": 1 if (item.get("net_pnl_sol") or 0.0) > 0 else 0,
            "data_source": "TRADE_LEDGER",
        })


def persist(conn: sqlite3.Connection, records: Dict[str, Dict[str, Any]], dry_run: bool) -> int:
    cur = conn.cursor()
    written = 0
    for mint, r in records.items():
        grad = as_float(r.get("graduated_at")) or as_float(r.get("detected_at")) or 0.0
        signature = str(r.get("signature") or f"historical:{mint}:{int(grad)}")
        buys = as_int(r.get("n_buys_30s")); wallets = as_int(r.get("n_distinct_wallets_30s")); vol = as_float(r.get("buy_sol_total_30s"))
        payload = json.dumps(r, default=str)
        values = (signature, mint, str(r.get("destination") or "UNKNOWN"), str(r.get("pool") or "UNKNOWN"), grad,
                  as_float(r.get("detected_at")), as_float(r.get("slot")), as_float(r.get("window_seconds"), 32.0),
                  as_int(r.get("n_amm_swaps_post_grad")), buys, as_int(r.get("n_sells_30s")), vol,
                  as_int(r.get("n_distinct_wallets_30s")), wallets / buys if buys else 0.0, vol / wallets if wallets else 0.0,
                  as_float(r.get("current_market_cap_usd")), str(r.get("data_source") or "HISTORICAL_LOG"),
                  r.get("historical_outcome"), as_float(r.get("realized_pnl_sol")), as_float(r.get("entry_to_exit_return_pct")),
                  as_float(r.get("peak_multiple")), as_float(r.get("hold_time_seconds")), str(r.get("exit_reason") or ""),
                  as_float(r.get("ml_probability")), str(r.get("ml_reason") or ""), payload)
        if not dry_run:
            cur.execute("""
                INSERT INTO pump_graduations (
                    graduation_signature, token_mint, destination, pool_address, graduated_at, detected_at, slot,
                    window_seconds, n_amm_swaps_post_grad, n_buys_30s, n_sells_30s, buy_sol_total_30s,
                    n_distinct_wallets_30s, wallet_dispersion, capital_density_sol, current_market_cap_usd,
                    data_source, historical_outcome, realized_pnl_sol, entry_to_exit_return_pct, peak_multiple,
                    hold_time_seconds, exit_reason, ml_probability, ml_reason, raw_telemetry_json
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(graduation_signature) DO UPDATE SET
                    n_buys_30s=excluded.n_buys_30s, n_sells_30s=excluded.n_sells_30s,
                    buy_sol_total_30s=excluded.buy_sol_total_30s, n_distinct_wallets_30s=excluded.n_distinct_wallets_30s,
                    wallet_dispersion=excluded.wallet_dispersion, capital_density_sol=excluded.capital_density_sol,
                    current_market_cap_usd=excluded.current_market_cap_usd, data_source=excluded.data_source,
                    historical_outcome=excluded.historical_outcome, realized_pnl_sol=excluded.realized_pnl_sol,
                    entry_to_exit_return_pct=excluded.entry_to_exit_return_pct, peak_multiple=excluded.peak_multiple,
                    hold_time_seconds=excluded.hold_time_seconds, exit_reason=excluded.exit_reason,
                    ml_probability=excluded.ml_probability, ml_reason=excluded.ml_reason,
                    raw_telemetry_json=excluded.raw_telemetry_json, updated_at=CURRENT_TIMESTAMP
            """, values)
        written += 1
    if not dry_run:
        conn.commit()
    return written


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("--db", default=str(DEFAULT_DB))
    p.add_argument("--log", action="append", default=[])
    p.add_argument("--jsonl", action="append", default=[])
    p.add_argument("--csv", action="append", default=[])
    p.add_argument("--dry-run", action="store_true")
    args = p.parse_args()
    log_paths = expand_paths(args.log)
    jsonl_paths = expand_paths(args.jsonl)
    csv_paths = expand_paths(args.csv)
    if not (log_paths or jsonl_paths or csv_paths):
        raise SystemExit("Provide at least one --log, --jsonl, or --csv path/glob.")
    conn = sqlite3.connect(args.db)
    ensure_import_columns(conn)
    records = read_logs(log_paths)
    read_jsonl(jsonl_paths, records)
    read_csvs(csv_paths, records)
    merge_sqlite_trades(conn, records)
    written = persist(conn, records, args.dry_run)
    conn.close()
    print(json.dumps({"files": {"logs": [str(p) for p in log_paths], "jsonl": [str(p) for p in jsonl_paths], "csv": [str(p) for p in csv_paths]}, "candidate_records": len(records), "rows_processed": written, "dry_run": args.dry_run}, indent=2))

if __name__ == "__main__":
    main()
