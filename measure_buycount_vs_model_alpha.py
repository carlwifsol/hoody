from pathlib import Path
import json
import joblib
import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent
CSV = ROOT / "storage" / "candidate_outcomes.csv"
MODEL = ROOT / "candidate_outcomes_model.pkl"
META = ROOT / "candidate_outcomes_model_metadata.json"

FEATURES = [
    "n_buys_30s",
    "n_distinct_wallets_30s",
    "entry_market_cap_usd",
    "buy_sol_total_30s",
    "buy_sol_median_30s",
    "wallet_to_buy_ratio_30s",
    "capital_density_sol",
    "acceleration_ratio",
]

BUY_THRESHOLD = 22.9

df = pd.read_csv(CSV)
artifact = joblib.load(MODEL)
meta = json.loads(META.read_text(encoding="utf-8"))
locked_end = float(meta["split_timestamp_boundaries"]["locked_test"]["end_timestamp"])

for c in FEATURES + [
    "snapshot_timestamp",
    "hit_150x_300s",
    "hit_200x_300s",
    "peak_multiple_300s",
]:
    df[c] = pd.to_numeric(df[c], errors="coerce")

df = df[
    (df["observation_status"] == "LABELED")
].dropna(
    subset=FEATURES + [
        "snapshot_timestamp",
        "hit_150x_300s",
        "hit_200x_300s",
        "peak_multiple_300s",
    ]
).copy()

df = df[np.isfinite(df[FEATURES].to_numpy()).all(axis=1)].copy()
df["model_probability"] = artifact["model"].predict_proba(df[FEATURES])[:, 1]
df["model_selected"] = df["model_probability"] >= 0.60
df["buycount_selected"] = df["n_buys_30s"] >= BUY_THRESHOLD

def summarize(frame, name):
    groups = {
        "both_model_and_buycount": frame[
            frame["model_selected"] & frame["buycount_selected"]
        ],
        "model_only": frame[
            frame["model_selected"] & ~frame["buycount_selected"]
        ],
        "buycount_only": frame[
            ~frame["model_selected"] & frame["buycount_selected"]
        ],
        "neither": frame[
            ~frame["model_selected"] & ~frame["buycount_selected"]
        ],
    }

    rows = []
    for group_name, x in groups.items():
        rows.append({
            "split": name,
            "cohort": group_name,
            "n": len(x),
            "1.5x_pct": round(100 * x["hit_150x_300s"].mean(), 2) if len(x) else None,
            "2x_pct": round(100 * x["hit_200x_300s"].mean(), 2) if len(x) else None,
            "2x_count": int(x["hit_200x_300s"].sum()) if len(x) else 0,
            "mean_peak": round(x["peak_multiple_300s"].mean(), 4) if len(x) else None,
            "median_peak": round(x["peak_multiple_300s"].median(), 4) if len(x) else None,
        })

    out = pd.DataFrame(rows)
    print(f"\n=== {name.upper()} ===\n")
    print(out.to_string(index=False))
    return out

all_rows = summarize(df, "all_labeled")
locked_rows = summarize(
    df[df["snapshot_timestamp"] <= locked_end],
    "locked_and_earlier",
)
fresh_rows = summarize(
    df[df["snapshot_timestamp"] > locked_end],
    "fresh_post_locked_test",
)

output = pd.concat([all_rows, locked_rows, fresh_rows], ignore_index=True)
path = ROOT / "research" / "buycount_vs_model_overlap.csv"
path.parent.mkdir(exist_ok=True)
output.to_csv(path, index=False)

print(f"\nSaved: {path}")