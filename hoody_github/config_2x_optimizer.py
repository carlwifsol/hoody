import argparse
import itertools
import json
import sqlite3
from pathlib import Path

DB_PATH = Path("storage/trading_ledger.db")

GRID = {
    "min_buys": [4, 6, 8, 10, 12, 15, 18, 22],
    "min_wallets": [2, 3, 4, 5, 6, 8],
    "min_density": [0.05, 0.10, 0.20, 0.30, 0.40, 0.60, 0.80, 1.20],
    "min_volume": [0.25, 0.50, 1.00, 1.50, 2.00, 3.00, 4.00, 6.00],
    "max_mc": [50_000, 100_000, 250_000, 500_000, 1_000_000],
}


def load_rows(db_path: str):
    con = sqlite3.connect(db_path)
    con.row_factory = sqlite3.Row
    rows = [dict(row) for row in con.execute("""
        SELECT snapshot_timestamp, entry_market_cap_usd, n_buys_30s,
               n_distinct_wallets_30s, capital_density_sol,
               buy_sol_total_30s, peak_multiple_180s,
               trough_multiple_180s, hit_200x_180s
        FROM historical_candidate_outcomes
        WHERE observation_status = 'LABELED'
        ORDER BY snapshot_timestamp ASC
    """)]
    con.close()
    return rows


def select(rows, cfg):
    return [r for r in rows if (
        1000.0 <= float(r["entry_market_cap_usd"] or 0.0) <= cfg["max_mc"]
        and int(r["n_buys_30s"] or 0) >= cfg["min_buys"]
        and int(r["n_distinct_wallets_30s"] or 0) >= cfg["min_wallets"]
        and float(r["capital_density_sol"] or 0.0) >= cfg["min_density"]
        and float(r["buy_sol_total_30s"] or 0.0) >= cfg["min_volume"]
    )]


def stats(rows):
    n = len(rows)
    hits = sum(int(r["hit_200x_180s"] or 0) for r in rows)
    return {
        "selected": n,
        "two_x_hits": hits,
        "two_x_hit_rate": hits / n if n else 0.0,
        "mean_peak_multiple": sum(float(r["peak_multiple_180s"] or 0.0) for r in rows) / n if n else 0.0,
        "mean_trough_multiple": sum(float(r["trough_multiple_180s"] or 0.0) for r in rows) / n if n else 0.0,
    }


def main():
    p = argparse.ArgumentParser(description="Chronological 2x gate optimizer")
    p.add_argument("--db", default=str(DB_PATH))
    p.add_argument("--min-train-selected", type=int, default=30)
    p.add_argument("--top", type=int, default=20)
    args = p.parse_args()
    rows = load_rows(args.db)
    if len(rows) < 100:
        raise SystemExit(f"Need at least 100 labeled rows; found {len(rows)}")
    split = int(len(rows) * 0.70)
    train, test = rows[:split], rows[split:]
    candidates = []
    keys = list(GRID)
    for values in itertools.product(*(GRID[k] for k in keys)):
        cfg = dict(zip(keys, values))
        train_stats = stats(select(train, cfg))
        if train_stats["selected"] < args.min_train_selected:
            continue
        candidates.append({"overlay": cfg, "train": train_stats})
    candidates.sort(key=lambda x: (x["train"]["two_x_hit_rate"], x["train"]["two_x_hits"], x["train"]["mean_peak_multiple"]), reverse=True)
    ranked = []
    for item in candidates[:args.top]:
        test_stats = stats(select(test, item["overlay"]))
        ranked.append({**item, "test": test_stats})
    ranked.sort(key=lambda x: (x["test"]["two_x_hit_rate"], x["test"]["two_x_hits"], x["test"]["mean_peak_multiple"]), reverse=True)
    winner = ranked[0] if ranked else None
    print(json.dumps({
        "objective": "maximize hit_200x_180s",
        "labeled_candidates": len(rows),
        "train_candidates": len(train),
        "validation_candidates": len(test),
        "min_train_selected": args.min_train_selected,
        "searched_overlays": len(candidates),
        "top_validation_overlays": ranked,
        "winner": winner,
    }, indent=2))
    if winner:
        c = winner["overlay"]
        print("\nCONFIG_JSON_PATCH")
        print(json.dumps({
            "ADMISSION_GATES": {
                "min_market_cap_usd": 1000.0,
                "max_market_cap_usd": c["max_mc"],
                "min_buys": c["min_buys"],
                "min_unique_wallets_30s": c["min_wallets"],
                "min_capital_density_sol": c["min_density"],
            },
            "EDGE_SELECTION": {"min_buy_sol_total_30s": c["min_volume"]},
        }, indent=2))

if __name__ == "__main__":
    main()
