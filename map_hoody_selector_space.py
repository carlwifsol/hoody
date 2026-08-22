import pandas as pd

df = pd.read_csv(r"storage\candidate_outcomes.csv")

numeric_columns = [
    "n_buys_30s",
    "n_distinct_wallets_30s",
    "entry_market_cap_usd",
    "peak_multiple_300s",
    "trough_multiple_300s",
    "hit_125x_300s",
    "hit_150x_300s",
    "hit_200x_300s",
]

for column in numeric_columns:
    df[column] = pd.to_numeric(df[column], errors="coerce")

df = df[
    (df["observation_status"] == "LABELED")
    & df["peak_multiple_300s"].notna()
    & df["entry_price"].gt(0)
].copy()

df["buy_band"] = pd.cut(
    df["n_buys_30s"],
    bins=[-1, 1, 3, 5, 10, float("inf")],
    labels=["0–1", "2–3", "4–5", "6–10", "11+"],
)

df["wallet_band"] = pd.cut(
    df["n_distinct_wallets_30s"],
    bins=[0, 2, 4, 6, 9, 19, float("inf")],
    labels=["1–2", "3–4", "5–6", "7–9", "10–19", "20+"],
)

df["market_cap_band"] = pd.cut(
    df["entry_market_cap_usd"],
    bins=[-1, 24.999999, 99.999999, 499.999999, 2499.999999, 4999.999999, float("inf")],
    labels=["$0–24", "$25–99", "$100–499", "$500–2,499", "$2,500–4,999", "$5k+"],
)

report = (
    df.groupby(
        ["buy_band", "wallet_band", "market_cap_band"],
        observed=True,
    )
    .agg(
        n=("mint", "size"),
        hit_125x_pct=("hit_125x_300s", lambda x: round(100 * x.mean(), 2)),
        hit_150x_pct=("hit_150x_300s", lambda x: round(100 * x.mean(), 2)),
        hit_200x_pct=("hit_200x_300s", lambda x: round(100 * x.mean(), 2)),
        median_peak_x=("peak_multiple_300s", "median"),
        median_trough_x=("trough_multiple_300s", "median"),
    )
    .reset_index()
)

report = report.sort_values(
    ["hit_200x_pct", "hit_150x_pct", "n"],
    ascending=[False, False, False],
)

print("\n=== 300-SECOND HOODY SELECTION-SPACE MAP ===\n")
print(report.to_string(index=False))

report.to_csv("hoody_selection_space_map.csv", index=False)
print("\nSaved: hoody_selection_space_map.csv")