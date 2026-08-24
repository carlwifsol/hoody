import pandas as pd

PATH = r"storage\candidate_outcomes.csv"

df = pd.read_csv(PATH)

numeric_cols = [
    "n_buys_30s",
    "n_distinct_wallets_30s",
    "entry_market_cap_usd",
    "peak_multiple_300s",
    "trough_multiple_300s",
    "hit_125x_300s",
    "hit_150x_300s",
    "hit_200x_300s",
]

for column in numeric_cols:
    df[column] = pd.to_numeric(df[column], errors="coerce")

df = df[
    (df["observation_status"] == "LABELED")
    & df["peak_multiple_300s"].notna()
    & (df["entry_price"] > 0)
].copy()

df["hoody_selector"] = (
    df["n_buys_30s"].between(2, 5)
    & (df["n_distinct_wallets_30s"] < 10)
    & (df["entry_market_cap_usd"] < 5000.0)
)

df["buy_band"] = pd.cut(
    df["n_buys_30s"],
    bins=[-1, 1, 5, 10, float("inf")],
    labels=["0-1", "2-5", "6-10", "11+"],
)

df["wallet_band"] = pd.cut(
    df["n_distinct_wallets_30s"],
    bins=[-1, 9, 19, float("inf")],
    labels=["0-9", "10-19", "20+"],
)

df["market_cap_band"] = pd.cut(
    df["entry_market_cap_usd"],
    bins=[-1, 4999.999999, 9999.999999, 50000, float("inf")],
    labels=["<5k", "5k-10k", "10k-50k", "50k+"],
)

def summarize(label, subset):
    n = len(subset)
    if n == 0:
        return {
            "cohort": label,
            "n": 0,
            "hit_125x_pct": None,
            "hit_150x_pct": None,
            "hit_200x_pct": None,
            "median_peak_x": None,
            "mean_peak_x": None,
            "median_trough_x": None,
        }

    return {
        "cohort": label,
        "n": n,
        "hit_125x_pct": round(100 * subset["hit_125x_300s"].mean(), 2),
        "hit_150x_pct": round(100 * subset["hit_150x_300s"].mean(), 2),
        "hit_200x_pct": round(100 * subset["hit_200x_300s"].mean(), 2),
        "median_peak_x": round(subset["peak_multiple_300s"].median(), 4),
        "mean_peak_x": round(subset["peak_multiple_300s"].mean(), 4),
        "median_trough_x": round(subset["trough_multiple_300s"].median(), 4),
    }

selector = df[df["hoody_selector"]].copy()

comparison_rows = [
    summarize("All labeled candidates", df),
    summarize("Hoody exact: 2-5 buys, wallets <10, MC <5k", selector),
    summarize(
        "Buy 0-1, wallets <10, MC <5k",
        df[
            df["n_buys_30s"].between(0, 1)
            & (df["n_distinct_wallets_30s"] < 10)
            & (df["entry_market_cap_usd"] < 5000.0)
        ],
    ),
    summarize(
        "Buy 6-10, wallets <10, MC <5k",
        df[
            df["n_buys_30s"].between(6, 10)
            & (df["n_distinct_wallets_30s"] < 10)
            & (df["entry_market_cap_usd"] < 5000.0)
        ],
    ),
    summarize(
        "Buys 2-5, wallets 10-19, MC <5k",
        df[
            df["n_buys_30s"].between(2, 5)
            & df["n_distinct_wallets_30s"].between(10, 19)
            & (df["entry_market_cap_usd"] < 5000.0)
        ],
    ),
    summarize(
        "Buys 2-5, wallets <10, MC 5k-10k",
        df[
            df["n_buys_30s"].between(2, 5)
            & (df["n_distinct_wallets_30s"] < 10)
            & df["entry_market_cap_usd"].between(5000.0, 9999.999999)
        ],
    ),
]

summary = pd.DataFrame(comparison_rows)

print("\n=== HOODY SELECTOR COHORT AUDIT: 300-SECOND FORWARD OUTCOMES ===\n")
print(summary.to_string(index=False))

print("\n=== EXACT SELECTOR DISTRIBUTION ===\n")
if len(selector):
    print(
        selector[
            [
                "mint",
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
        .sort_values("peak_multiple_300s", ascending=False)
        .to_string(index=False)
    )
else:
    print("No labeled rows meet the current exact selector.")

summary.to_csv("hoody_selector_cohort_audit.csv", index=False)
print("\nSaved: hoody_selector_cohort_audit.csv")