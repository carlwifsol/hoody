import json
import math
import sqlite3
import statistics
import time
from pathlib import Path
from typing import Any, Dict, List, Tuple, Optional

DB_PATH = Path("storage/trading_ledger.db")

# --- CONFIG OVERLAYS -------------------------------------------------------

CONFIG_OVERLAYS: Dict[str, Dict[str, Any]] = {
    "baseline": {
        "min_buys_30s": 10,
        "min_unique_wallets_30s": 5,
        "min_capital_density_sol": 0.30,
        "min_buy_sol_total_30s": 2.0,
        "require_paid": False,
        "max_mc_usd": 1_000_000.0,
        "min_mc_usd": 1_000.0,
    },
    "early_continuation": {
        "min_buys_30s": 6,
        "min_unique_wallets_30s": 4,
        "min_capital_density_sol": 0.18,
        "min_buy_sol_total_30s": 1.0,
        "require_paid": False,
        "max_mc_usd": 500_000.0,
        "min_mc_usd": 500.0,
    },
    "quality_continuation": {
        "min_buys_30s": 12,
        "min_unique_wallets_30s": 6,
        "min_capital_density_sol": 0.40,
        "min_buy_sol_total_30s": 3.0,
        "require_paid": False,
        "max_mc_usd": 750_000.0,
        "min_mc_usd": 1_000.0,
    },
    "paid_visibility": {
        "min_buys_30s": 8,
        "min_unique_wallets_30s": 5,
        "min_capital_density_sol": 0.25,
        "min_buy_sol_total_30s": 1.5,
        "require_paid": True,
        "max_mc_usd": 1_000_000.0,
        "min_mc_usd": 1_000.0,
    },
}

# --- LOADING CANDIDATES ----------------------------------------------------


def load_pump_graduations(limit: Optional[int] = None) -> List[Dict[str, Any]]:
    if not DB_PATH.exists():
        raise SystemExit(f"DB not found at {DB_PATH}")

    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    cur = conn.cursor()

    base_query = """
        SELECT
            id,
            token_mint,
            destination,
            pool_address,
            graduated_at,
            window_seconds,
            n_amm_swaps_post_grad,
            n_buys_30s,
            n_sells_30s,
            buy_sol_total_30s,
            buy_sol_median_30s,
            n_distinct_wallets_30s,
            wallet_dispersion,
            wallet_to_buy_ratio_30s,
            capital_density_sol,
            acceleration_ratio,
            initial_pool_liquidity_sol,
            initial_price_sol,
            current_price_sol,
            price_change_pct,
            is_dump,
            current_market_cap_usd,
            current_price_usd,
            current_liquidity_usd,
            volume_m5_usd,
            volume_h1_usd,
            buys_m5,
            sells_m5,
            price_change_m5_pct,
            price_change_h1_pct,
            price_change_h6_pct,
            dexscreener_order_paid,
            continuation_score,
            candidate_score,
            candidate_setup,
            candidate_checked_at,
            raw_telemetry_json
        FROM pump_graduations
        ORDER BY graduated_at ASC
    """

    if limit:
        base_query += " LIMIT ?"
        cur.execute(base_query, (limit,))
    else:
        cur.execute(base_query)

    rows = [dict(row) for row in cur.fetchall()]
    conn.close()
    return rows


# --- SIMPLE FORWARD LABELS -------------------------------------------------

def derive_forward_labels(candidates: List[Dict[str, Any]]) -> None:
    """
    Placeholder: if you don't yet store future price paths, you can
    approximate forward labels from price_change_pct + continuation_score.
    Later, replace this with actual future returns from a price-history table.
    """
    for row in candidates:
        # crude proxy: treat continuation_score ~ expected future edge
        cont = float(row.get("continuation_score") or 0.0)
        ddump = int(row.get("is_dump") or 0)
        # synthetic forward label: positive if cont high and not dump
        forward = cont * (1.0 - 0.5 * ddump)
        row["forward_edge_proxy"] = forward


# --- GATE EVALUATION -------------------------------------------------------


def passes_overlay_gates(row: Dict[str, Any], cfg: Dict[str, Any]) -> Tuple[bool, str]:
    mc = float(row.get("current_market_cap_usd") or 0.0)
    buys = int(row.get("n_buys_30s") or 0)
    wallets = int(row.get("n_distinct_wallets_30s") or 0)
    density = float(row.get("capital_density_sol") or 0.0)
    vol = float(row.get("buy_sol_total_30s") or 0.0)
    paid = int(row.get("dexscreener_order_paid") or 0)

    if not (cfg["min_mc_usd"] <= mc <= cfg["max_mc_usd"]):
        return False, f"MC_OUTSIDE_RANGE({mc:.0f})"

    if buys < cfg["min_buys_30s"]:
        return False, f"BUYS<{cfg['min_buys_30s']}({buys})"

    if wallets < cfg["min_unique_wallets_30s"]:
        return False, f"WALLETS<{cfg['min_unique_wallets_30s']}({wallets})"

    if density < cfg["min_capital_density_sol"]:
        return False, f"DENSITY<{cfg['min_capital_density_sol']:.2f}({density:.2f})"

    if vol < cfg["min_buy_sol_total_30s"]:
        return False, f"VOL<{cfg['min_buy_sol_total_30s']:.2f}({vol:.2f})"

    if cfg["require_paid"] and paid != 1:
        return False, "PAID_REQUIRED"

    return True, "OK"


# --- EVALUATION METRICS ----------------------------------------------------


def summarize_config_results(
    name: str,
    selected: List[Dict[str, Any]],
    all_rows: int,
) -> Dict[str, Any]:
    n_sel = len(selected)

    if n_sel == 0:
        return {
            "config": name,
            "selected": 0,
            "selected_pct": 0.0,
            "edge_mean": 0.0,
            "edge_median": 0.0,
            "edge_p75": 0.0,
            "edge_p90": 0.0,
        }

    edges = [float(r["forward_edge_proxy"]) for r in selected]

    edges_sorted = sorted(edges)
    p75 = edges_sorted[int(0.75 * (len(edges_sorted) - 1))]
    p90 = edges_sorted[int(0.90 * (len(edges_sorted) - 1))]

    return {
        "config": name,
        "selected": n_sel,
        "selected_pct": n_sel / max(1, all_rows),
        "edge_mean": statistics.mean(edges),
        "edge_median": statistics.median(edges),
        "edge_p75": p75,
        "edge_p90": p90,
    }


# --- MAIN SWEEP ------------------------------------------------------------


def main(limit: Optional[int] = None) -> None:
    print("=== CONFIG SWEEP CALIBRATOR ===")
    rows = load_pump_graduations(limit=limit)
    print(f"Loaded {len(rows)} pump_graduations rows")

    if not rows:
        return

    # Derive crude forward labels (proxy for now)
    derive_forward_labels(rows)

    results: List[Dict[str, Any]] = []

    for name, cfg in CONFIG_OVERLAYS.items():
        selected_rows: List[Dict[str, Any]] = []
        for row in rows:
            ok, reason = passes_overlay_gates(row, cfg)
            if not ok:
                continue
            selected_rows.append(row)

        summary = summarize_config_results(name, selected_rows, len(rows))
        results.append(summary)

    # Rank by mean edge then p90
    results.sort(key=lambda r: (r["edge_mean"], r["edge_p90"]), reverse=True)

    print("\n=== CONFIG RESULTS (BEST FIRST) ===")
    for r in results:
        print(
            f"{r['config']}: "
            f"selected={r['selected']} ({r['selected_pct']*100:.1f}%), "
            f"edge_mean={r['edge_mean']:.4f}, "
            f"edge_med={r['edge_median']:.4f}, "
            f"edge_p75={r['edge_p75']:.4f}, "
            f"edge_p90={r['edge_p90']:.4f}"
        )

    best = results[0]
    print("\n=== BEST OVERLAY ===")
    print(json.dumps(CONFIG_OVERLAYS[best["config"]], indent=2))


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description="Pump.fun graduation config sweep calibrator")
    parser.add_argument("--limit", type=int, default=None, help="Optional row limit for quick runs")
    args = parser.parse_args()

    main(limit=args.limit)