import pandas as pd

PATH = r"storage\candidate_outcomes.csv"

df = pd.read_csv(PATH)

numeric_cols = [
    "snapshot_timestamp",
    "n_buys_30s",
    "n_distinct_wallets_30s",
    "entry_market_cap_usd",
    "peak_multiple_300s",
    "trough_multiple_300s",
    "hit_125x_300s",
    "hit_150x_300s",
    "hit_200x_300s",
]

for col in numeric_cols:
    df[col] = pd.to_numeric(df[col], errors="coerce")

df = df[
    (df["observation_status"] == "LABELED")
    & df["snapshot_timestamp"].notna()
    & df["peak_multiple_300s"].notna()
    & df["entry_price"].gt(0)
].copy()

df = df.sort_values("snapshot_timestamp").reset_index(drop=True)

split_index = int(len(df) * 0.70)
train = df.iloc[:split_index].copy()
test = df.iloc[split_index:].copy()

rules = {
    "Universe": lambda x: pd.Series(True, index=x.index),

    "Current Hoody: buys 2-5, wallets <10, MC <5k": lambda x: (
        x["n_buys_30s"].between(2, 5)
        & (x["n_distinct_wallets_30s"] < 10)
        & (x["entry_market_cap_usd"] < 5000)
    ),

    "High-participation: buys 11+, wallets 20+, MC >=5k": lambda x: (
        (x["n_buys_30s"] >= 11)
        & (x["n_distinct_wallets_30s"] >= 20)
        & (x["entry_market_cap_usd"] >= 5000)
    ),

    "High participation: buys 11+, wallets 10+, MC >=5k": lambda x: (
        (x["n_buys_30s"] >= 11)
        & (x["n_distinct_wallets_30s"] >= 10)
        & (x["entry_market_cap_usd"] >= 5000)
    ),

    "High velocity: buys 6+, wallets 7+, MC >=5k": lambda x: (
        (x["n_buys_30s"] >= 6)
        & (x["n_distinct_wallets_30s"] >= 7)
        & (x["entry_market_cap_usd"] >= 5000)
    ),
}

def stats(frame, mask):
    cohort = frame[mask].copy()
    n = len(cohort)

    if n == 0:
        return {
            "n": 0,
            "hit_125x_pct": None,
            "hit_150x_pct": None,
            "hit_200x_pct": None,
            "median_peak_x": None,
            "median_trough_x": None,
        }

    return {
        "n": n,
        "hit_125x_pct": round(100 * cohort["hit_125x_300s"].mean(), 2),
        "hit_150x_pct": round(100 * cohort["hit_150x_300s"].mean(), 2),
        "hit_200x_pct": round(100 * cohort["hit_200x_300s"].mean(), 2),
        "median_peak_x": round(cohort["peak_multiple_300s"].median(), 4),
        "median_trough_x": round(cohort["trough_multiple_300s"].median(), 4),
    }

rows = []

for rule_name, rule_fn in rules.items():
    train_metrics = stats(train, rule_fn(train))
    test_metrics = stats(test, rule_fn(test))

    rows.append({
        "rule": rule_name,
        "train_n": train_metrics["n"],
        "train_125x_pct": train_metrics["hit_125x_pct"],
        "train_150x_pct": train_metrics["hit_150x_pct"],
        "train_200x_pct": train_metrics["hit_200x_pct"],
        "test_n": test_metrics["n"],
        "test_125x_pct": test_metrics["hit_125x_pct"],
        "test_150x_pct": test_metrics["hit_150x_pct"],
        "test_200x_pct": test_metrics["hit_200x_pct"],
        "test_median_peak_x": test_metrics["median_peak_x"],
        "test_median_trough_x": test_metrics["median_trough_x"],
    })

report = pd.DataFrame(rows)

print("\n=== CHRONOLOGICAL OUT-OF-SAMPLE SELECTOR VALIDATION ===\n")
print(
    f"Total labeled rows: {len(df)} | "
    f"Train: {len(train)} | "
    f"Later holdout: {len(test)}\n"
)
print(report.to_string(index=False))

report.to_csv("selector_hypotheses_validation.csv", index=False)
print("\nSaved: selector_hypotheses_validation.csv")