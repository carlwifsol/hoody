import pandas as pd

PATH = r"storage\candidate_outcomes.csv"

# Set this to the Unix timestamp at which you saved and launched
# the 11+ buys / 20+ wallets / MC >= $5k selector.
TEST_START_TIMESTAMP = 0.0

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
    "alpha_selected",
    "position_opened",
]

for col in numeric_cols:
    df[col] = pd.to_numeric(df[col], errors="coerce")

df = df[
    (df["snapshot_timestamp"] >= TEST_START_TIMESTAMP)
    & (df["observation_status"] == "LABELED")
    & df["peak_multiple_300s"].notna()
].copy()

df["high_participation_selector"] = (
    (df["n_buys_30s"] >= 11)
    & (df["n_distinct_wallets_30s"] >= 20)
    & (df["entry_market_cap_usd"] >= 5000.0)
)

df["wallet_10_expansion"] = (
    (df["n_buys_30s"] >= 11)
    & (df["n_distinct_wallets_30s"] >= 10)
    & (df["entry_market_cap_usd"] >= 5000.0)
)

def score(label, cohort):
    n = len(cohort)

    if n == 0:
        return {
            "cohort": label,
            "n": 0,
            "hit_125x_pct": None,
            "hit_150x_pct": None,
            "hit_200x_pct": None,
            "median_peak_x": None,
            "median_trough_x": None,
            "trough_gte_050x_pct": None,
            "selected_count": 0,
            "opened_count": 0,
        }

    return {
        "cohort": label,
        "n": n,
        "hit_125x_pct": round(100 * cohort["hit_125x_300s"].mean(), 2),
        "hit_150x_pct": round(100 * cohort["hit_150x_300s"].mean(), 2),
        "hit_200x_pct": round(100 * cohort["hit_200x_300s"].mean(), 2),
        "median_peak_x": round(cohort["peak_multiple_300s"].median(), 4),
        "median_trough_x": round(cohort["trough_multiple_300s"].median(), 4),
        "trough_gte_050x_pct": round(
            100 * (cohort["trough_multiple_300s"] >= 0.50).mean(),
            2,
        ),
        "selected_count": int(cohort["alpha_selected"].fillna(0).sum()),
        "opened_count": int(cohort["position_opened"].fillna(0).sum()),
    }

high_participation = df[df["high_participation_selector"]]
wallet_10_expansion = df[df["wallet_10_expansion"]]
universe = df

report = pd.DataFrame([
    score("Concurrent universe", universe),
    score("11+ buys, 20+ wallets, MC >= $5k", high_participation),
    score("Diagnostic only: 11+ buys, 10+ wallets, MC >= $5k", wallet_10_expansion),
])

print("\n=== HIGH-PARTICIPATION 300-SECOND PAPER TEST ===\n")
print(report.to_string(index=False))

selected = high_participation[
    high_participation["alpha_selected"].fillna(0).astype(int) == 1
].copy()

if len(selected):
    print("\n=== ACTUAL SELECTED CANDIDATES ===\n")
    print(
        selected[
            [
                "mint",
                "snapshot_timestamp",
                "position_opened",
                "decision_reason",
                "n_buys_30s",
                "n_distinct_wallets_30s",
                "entry_market_cap_usd",
                "peak_multiple_300s",
                "trough_multiple_300s",
                "hit_125x_300s",
                "hit_150x_300s",
                "hit_200x_300s",
            ]
        ]
        .sort_values("snapshot_timestamp")
        .to_string(index=False)
    )
else:
    print("\nNo actual selector-approved records in this interval yet.")

report.to_csv("high_participation_paper_scorecard.csv", index=False)
print("\nSaved: high_participation_paper_scorecard.csv")