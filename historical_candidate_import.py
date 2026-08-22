import argparse
import csv
import sqlite3
from pathlib import Path


def num(v, default=0.0):
    try:
        return float(v) if v not in (None, "") else default
    except (TypeError, ValueError):
        return default


def nullable_num(v):
    try:
        return float(v) if v not in (None, "") else None
    except (TypeError, ValueError):
        return None


def nullable_int(v):
    value = nullable_num(v)
    return int(value) if value is not None else None


def main():
    p = argparse.ArgumentParser(
        description="Import canonical labeled Hoody candidate outcomes"
    )
    p.add_argument("--csv", default="storage/candidate_outcomes.csv")
    p.add_argument("--db", default="storage/trading_ledger.db")
    args = p.parse_args()

    source = Path(args.csv)
    if not source.exists():
        raise SystemExit(f"Missing source CSV: {source}")

    conn = sqlite3.connect(args.db)
    cur = conn.cursor()

    cur.execute("""
        CREATE TABLE IF NOT EXISTS historical_candidate_outcomes (
            mint TEXT NOT NULL,
            snapshot_timestamp REAL NOT NULL,
            labeled_timestamp REAL,
            observation_status TEXT,
            entry_price REAL,
            entry_market_cap_usd REAL,
            ml_probability REAL,
            alpha_selected INTEGER,
            position_opened INTEGER,
            decision_reason TEXT,
            buy_sol_total_30s REAL,
            wallet_to_buy_ratio_30s REAL,
            buy_sol_median_30s REAL,
            n_distinct_wallets_30s INTEGER,
            capital_density_sol REAL,
            n_buys_30s INTEGER,
            buy_sol_avg_30s REAL,
            acceleration_ratio REAL,
            wallet_dispersion REAL,
            price_30s REAL,
            price_60s REAL,
            price_120s REAL,
            price_180s REAL,
            peak_price_180s REAL,
            trough_price_180s REAL,
            peak_multiple_180s REAL,
            trough_multiple_180s REAL,
            hit_125x_180s INTEGER,
            hit_150x_180s INTEGER,
            hit_200x_180s INTEGER,
            price_300s REAL,
            peak_price_300s REAL,
            trough_price_300s REAL,
            peak_multiple_300s REAL,
            trough_multiple_300s REAL,
            hit_125x_300s INTEGER,
            hit_150x_300s INTEGER,
            hit_200x_300s INTEGER,
            entry_edge_label INTEGER,
            raw_telemetry_json TEXT,
            raw_decision_json TEXT,
            source_file TEXT NOT NULL,
            PRIMARY KEY (mint, snapshot_timestamp)
        )
    """)

    # Required for databases created before 300-second labels existed.
    new_columns = {
        "price_300s": "REAL",
        "peak_price_300s": "REAL",
        "trough_price_300s": "REAL",
        "peak_multiple_300s": "REAL",
        "trough_multiple_300s": "REAL",
        "hit_125x_300s": "INTEGER",
        "hit_150x_300s": "INTEGER",
        "hit_200x_300s": "INTEGER",
    }

    existing_columns = {
        row[1]
        for row in cur.execute(
            "PRAGMA table_info(historical_candidate_outcomes)"
        ).fetchall()
    }

    for column, column_type in new_columns.items():
        if column not in existing_columns:
            cur.execute(
                f"ALTER TABLE historical_candidate_outcomes "
                f"ADD COLUMN {column} {column_type}"
            )

    columns = [
        "mint",
        "snapshot_timestamp",
        "labeled_timestamp",
        "observation_status",
        "entry_price",
        "entry_market_cap_usd",
        "ml_probability",
        "alpha_selected",
        "position_opened",
        "decision_reason",
        "buy_sol_total_30s",
        "wallet_to_buy_ratio_30s",
        "buy_sol_median_30s",
        "n_distinct_wallets_30s",
        "capital_density_sol",
        "n_buys_30s",
        "buy_sol_avg_30s",
        "acceleration_ratio",
        "wallet_dispersion",
        "price_30s",
        "price_60s",
        "price_120s",
        "price_180s",
        "peak_price_180s",
        "trough_price_180s",
        "peak_multiple_180s",
        "trough_multiple_180s",
        "hit_125x_180s",
        "hit_150x_180s",
        "hit_200x_180s",
        "price_300s",
        "peak_price_300s",
        "trough_price_300s",
        "peak_multiple_300s",
        "trough_multiple_300s",
        "hit_125x_300s",
        "hit_150x_300s",
        "hit_200x_300s",
        "entry_edge_label",
        "raw_telemetry_json",
        "raw_decision_json",
        "source_file",
    ]

    rows = []

    with source.open("r", encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f):
            if not r.get("mint") or r.get("observation_status") != "LABELED":
                continue

            rows.append((
                r["mint"],
                num(r.get("snapshot_timestamp")),
                nullable_num(r.get("labeled_timestamp")),
                r.get("observation_status", ""),
                nullable_num(r.get("entry_price")),
                nullable_num(r.get("entry_market_cap_usd")),
                nullable_num(r.get("ml_probability")),
                nullable_int(r.get("alpha_selected")),
                nullable_int(r.get("position_opened")),
                r.get("decision_reason", ""),
                nullable_num(r.get("buy_sol_total_30s")),
                nullable_num(r.get("wallet_to_buy_ratio_30s")),
                nullable_num(r.get("buy_sol_median_30s")),
                nullable_int(r.get("n_distinct_wallets_30s")),
                nullable_num(r.get("capital_density_sol")),
                nullable_int(r.get("n_buys_30s")),
                nullable_num(r.get("buy_sol_avg_30s")),
                nullable_num(r.get("acceleration_ratio")),
                nullable_num(r.get("wallet_dispersion")),
                nullable_num(r.get("price_30s")),
                nullable_num(r.get("price_60s")),
                nullable_num(r.get("price_120s")),
                nullable_num(r.get("price_180s")),
                nullable_num(r.get("peak_price_180s")),
                nullable_num(r.get("trough_price_180s")),
                nullable_num(r.get("peak_multiple_180s")),
                nullable_num(r.get("trough_multiple_180s")),
                nullable_int(r.get("hit_125x_180s")),
                nullable_int(r.get("hit_150x_180s")),
                nullable_int(r.get("hit_200x_180s")),
                nullable_num(r.get("price_300s")),
                nullable_num(r.get("peak_price_300s")),
                nullable_num(r.get("trough_price_300s")),
                nullable_num(r.get("peak_multiple_300s")),
                nullable_num(r.get("trough_multiple_300s")),
                nullable_int(r.get("hit_125x_300s")),
                nullable_int(r.get("hit_150x_300s")),
                nullable_int(r.get("hit_200x_300s")),
                nullable_int(r.get("entry_edge_label")),
                r.get("raw_telemetry_json", "{}"),
                r.get("raw_decision_json", "{}"),
                str(source),
            ))

    placeholders = ", ".join("?" for _ in columns)
    column_sql = ", ".join(columns)

    cur.executemany(
        f"""
        INSERT OR REPLACE INTO historical_candidate_outcomes (
            {column_sql}
        ) VALUES (
            {placeholders}
        )
        """,
        rows,
    )

    conn.commit()

    stats = cur.execute("""
        SELECT
            COUNT(*) AS total_rows,
            COUNT(DISTINCT mint) AS unique_mints,

            SUM(hit_125x_180s) AS hit_125x_180s,
            SUM(hit_150x_180s) AS hit_150x_180s,
            SUM(hit_200x_180s) AS hit_200x_180s,
            ROUND(AVG(peak_multiple_180s), 4) AS avg_peak_180s,

            COUNT(peak_multiple_300s) AS labeled_300s_rows,
            SUM(hit_125x_300s) AS hit_125x_300s,
            SUM(hit_150x_300s) AS hit_150x_300s,
            SUM(hit_200x_300s) AS hit_200x_300s,
            ROUND(AVG(peak_multiple_300s), 4) AS avg_peak_300s,

            MIN(snapshot_timestamp) AS oldest_snapshot,
            MAX(snapshot_timestamp) AS newest_snapshot
        FROM historical_candidate_outcomes
    """).fetchone()

    conn.close()

    print({
        "imported_labeled_rows": len(rows),
        "table_rows": stats[0],
        "unique_mints": stats[1],
        "hit_125x_180s": stats[2],
        "hit_150x_180s": stats[3],
        "hit_200x_180s": stats[4],
        "mean_peak_multiple_180s": stats[5],
        "labeled_300s_rows": stats[6],
        "hit_125x_300s": stats[7],
        "hit_150x_300s": stats[8],
        "hit_200x_300s": stats[9],
        "mean_peak_multiple_300s": stats[10],
        "oldest_snapshot": stats[11],
        "newest_snapshot": stats[12],
    })


if __name__ == "__main__":
    main()