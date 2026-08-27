import argparse
import json
import sqlite3
from pathlib import Path

DB = Path("storage/trading_ledger.db")
OVERLAYS = {
    "early": {"buys": 4, "wallets": 3, "density": 0.10, "volume": 0.50, "min_mc": 1000, "max_mc": 100000},
    "balanced": {"buys": 7, "wallets": 4, "density": 0.25, "volume": 1.00, "min_mc": 1000, "max_mc": 250000},
    "quality": {"buys": 10, "wallets": 5, "density": 0.40, "volume": 2.00, "min_mc": 1000, "max_mc": 500000},
    "high_conviction": {"buys": 15, "wallets": 5, "density": 0.75, "volume": 4.00, "min_mc": 1000, "max_mc": 750000},
}

def passes(r, c):
    return (c["min_mc"] <= r["entry_market_cap_usd"] <= c["max_mc"] and r["n_buys_30s"] >= c["buys"] and r["n_distinct_wallets_30s"] >= c["wallets"] and r["capital_density_sol"] >= c["density"] and r["buy_sol_total_30s"] >= c["volume"])

def main():
    p = argparse.ArgumentParser()
    p.add_argument("--db", default=str(DB))
    p.add_argument("--min-selected", type=int, default=20)
    args = p.parse_args()
    con = sqlite3.connect(args.db)
    con.row_factory = sqlite3.Row
    rows = [dict(x) for x in con.execute("SELECT * FROM historical_candidate_outcomes WHERE observation_status='LABELED'")]
    if not rows:
        raise SystemExit("No historical_candidate_outcomes rows. Run historical_candidate_import.py first.")
    results = []
    for name, cfg in OVERLAYS.items():
        s = [r for r in rows if passes(r, cfg)]
        n = len(s)
        hit125 = sum(r["hit_125x_180s"] for r in s) / n if n else 0
        hit150 = sum(r["hit_150x_180s"] for r in s) / n if n else 0
        mean_peak = sum(r["peak_multiple_180s"] for r in s) / n if n else 0
        mean_trough = sum(r["trough_multiple_180s"] for r in s) / n if n else 0
        results.append({"config": name, "selected": n, "selected_pct": n / len(rows), "hit_125x": hit125, "hit_150x": hit150, "mean_peak_multiple": mean_peak, "mean_trough_multiple": mean_trough, "eligible": n >= args.min_selected, "overlay": cfg})
    results.sort(key=lambda x: (x["eligible"], x["hit_125x"], x["mean_peak_multiple"], x["selected"]), reverse=True)
    print(json.dumps({"labeled_candidates": len(rows), "min_selected": args.min_selected, "results": results}, indent=2))
    winner = next((r for r in results if r["eligible"]), None)
    if winner:
        print("\nWINNER", winner["config"])
        print(json.dumps(winner["overlay"], indent=2))
    else:
        print("\nNO WINNER: lower --min-selected only for exploratory analysis; do not change config.json yet.")

if __name__ == "__main__":
    main()
