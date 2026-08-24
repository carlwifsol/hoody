import json
import warnings
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import (
    average_precision_score,
    precision_score,
    roc_auc_score,
)

warnings.filterwarnings("ignore")

INPUT_PATH = Path("storage") / "candidate_outcomes.csv"
REPORT_PATH = Path("candidate_outcomes_optimizer_report.json")
SCORED_PATH = Path("candidate_outcomes_holdout_scored.csv")

TARGET = "hit_200x_300s"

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

NUMERIC_COLUMNS = [
    "snapshot_timestamp",
    "entry_price",
    TARGET,
    "hit_125x_300s",
    "hit_150x_300s",
    "peak_multiple_300s",
    "trough_multiple_300s",
    *FEATURES,
]


def pct(value: float) -> float:
    return round(100.0 * float(value), 2)


def safe_auc(y_true: pd.Series, probabilities: np.ndarray) -> float | None:
    if y_true.nunique() < 2:
        return None

    return round(float(roc_auc_score(y_true, probabilities)), 4)


def safe_average_precision(
    y_true: pd.Series,
    probabilities: np.ndarray,
) -> float | None:
    if y_true.nunique() < 2:
        return None

    return round(float(average_precision_score(y_true, probabilities)), 4)


def summarize_rank_bucket(
    scored: pd.DataFrame,
    fraction: float,
) -> dict:
    n_total = len(scored)
    n_take = max(1, int(np.ceil(n_total * fraction)))

    cohort = (
        scored.sort_values("model_probability", ascending=False)
        .head(n_take)
        .copy()
    )

    target = cohort[TARGET]

    return {
        "top_fraction_pct": round(fraction * 100, 2),
        "n": int(len(cohort)),
        "actual_2x_hit_rate_pct": pct(target.mean()),
        "precision_at_threshold_pct": pct(
            precision_score(
                target,
                np.ones(len(target), dtype=int),
                zero_division=0,
            )
        ),
        "mean_model_probability": round(
            float(cohort["model_probability"].mean()),
            4,
        ),
        "median_model_probability": round(
            float(cohort["model_probability"].median()),
            4,
        ),
        "median_peak_multiple_300s": round(
            float(cohort["peak_multiple_300s"].median()),
            4,
        ),
        "median_trough_multiple_300s": round(
            float(cohort["trough_multiple_300s"].median()),
            4,
        ),
        "hit_125x_300s_pct": pct(
            cohort["hit_125x_300s"].mean()
        ),
        "hit_150x_300s_pct": pct(
            cohort["hit_150x_300s"].mean()
        ),
    }


def feature_ranges(cohort: pd.DataFrame) -> dict:
    report = {}

    for feature in FEATURES:
        values = cohort[feature].dropna()

        if values.empty:
            continue

        report[feature] = {
            "min": round(float(values.min()), 8),
            "p10": round(float(values.quantile(0.10)), 8),
            "p25": round(float(values.quantile(0.25)), 8),
            "median": round(float(values.median()), 8),
            "p75": round(float(values.quantile(0.75)), 8),
            "p90": round(float(values.quantile(0.90)), 8),
            "max": round(float(values.max()), 8),
        }

    return report


if not INPUT_PATH.exists():
    raise FileNotFoundError(
        f"Missing input file: {INPUT_PATH.resolve()}"
    )

df = pd.read_csv(INPUT_PATH)

missing = [
    column
    for column in [
        "observation_status",
        "snapshot_timestamp",
        "mint",
        TARGET,
        "peak_multiple_300s",
        "trough_multiple_300s",
        *FEATURES,
    ]
    if column not in df.columns
]

if missing:
    raise ValueError(
        f"candidate_outcomes.csv is missing required columns: {missing}"
    )

for column in NUMERIC_COLUMNS:
    if column in df.columns:
        df[column] = pd.to_numeric(df[column], errors="coerce")

df = df[
    (df["observation_status"] == "LABELED")
    & df["snapshot_timestamp"].notna()
    & df[TARGET].notna()
    & df["peak_multiple_300s"].notna()
    & df["trough_multiple_300s"].notna()
].copy()

df = df.sort_values("snapshot_timestamp").reset_index(drop=True)

if len(df) < 100:
    raise ValueError(
        f"Need at least 100 labeled rows; found {len(df)}."
    )

df[TARGET] = (df[TARGET] > 0).astype(int)

for feature in FEATURES:
    df[feature] = df[feature].fillna(
        df[feature].median()
    )

split_index = int(len(df) * 0.70)

train = df.iloc[:split_index].copy()
holdout = df.iloc[split_index:].copy()

X_train = train[FEATURES]
y_train = train[TARGET]

X_holdout = holdout[FEATURES]
y_holdout = holdout[TARGET]

if y_train.nunique() < 2:
    raise ValueError(
        "Training section contains one target class only."
    )

model = RandomForestClassifier(
    n_estimators=1000,
    max_depth=6,
    min_samples_leaf=8,
    max_features="sqrt",
    class_weight="balanced_subsample",
    random_state=42,
    n_jobs=-1,
)

model.fit(X_train, y_train)

holdout_probabilities = model.predict_proba(X_holdout)[:, 1]

holdout = holdout.copy()
holdout["model_probability"] = holdout_probabilities
holdout["model_rank_pct"] = (
    holdout["model_probability"]
    .rank(method="first", ascending=False, pct=True)
)

top_fractions = [0.05, 0.10, 0.15, 0.20, 0.30]

rank_metrics = [
    summarize_rank_bucket(holdout, fraction)
    for fraction in top_fractions
]

top_decile_count = max(1, int(np.ceil(len(holdout) * 0.10)))

top_decile = (
    holdout.sort_values("model_probability", ascending=False)
    .head(top_decile_count)
    .copy()
)

feature_importance = (
    pd.DataFrame(
        {
            "feature": FEATURES,
            "importance": model.feature_importances_,
        }
    )
    .sort_values("importance", ascending=False)
)

current_high_participation = (
    (holdout["n_buys_30s"] >= 11)
    & (holdout["n_distinct_wallets_30s"] >= 10)
    & (holdout["entry_market_cap_usd"] >= 5000.0)
)

top_decile_mask = holdout.index.isin(top_decile.index)

overlap_count = int(
    (current_high_participation & top_decile_mask).sum()
)

high_participation_count = int(
    current_high_participation.sum()
)

top_decile_overlap_pct = round(
    100.0 * overlap_count / max(1, len(top_decile)),
    2,
)

high_participation_capture_pct = round(
    100.0 * overlap_count / max(1, high_participation_count),
    2,
)

universe_hit_rate = pct(y_holdout.mean())

high_participation_holdout = holdout[
    current_high_participation
].copy()

high_participation_metrics = {
    "n": int(len(high_participation_holdout)),
    "actual_2x_hit_rate_pct": (
        pct(high_participation_holdout[TARGET].mean())
        if len(high_participation_holdout)
        else None
    ),
    "mean_model_probability": (
        round(
            float(
                high_participation_holdout[
                    "model_probability"
                ].mean()
            ),
            4,
        )
        if len(high_participation_holdout)
        else None
    ),
}

report = {
    "input_file": str(INPUT_PATH),
    "target": TARGET,
    "features": FEATURES,
    "total_labeled_rows": int(len(df)),
    "train_rows": int(len(train)),
    "holdout_rows": int(len(holdout)),
    "train_start_timestamp": float(
        train["snapshot_timestamp"].min()
    ),
    "train_end_timestamp": float(
        train["snapshot_timestamp"].max()
    ),
    "holdout_start_timestamp": float(
        holdout["snapshot_timestamp"].min()
    ),
    "holdout_end_timestamp": float(
        holdout["snapshot_timestamp"].max()
    ),
    "train_2x_hit_rate_pct": pct(y_train.mean()),
    "holdout_universe_2x_hit_rate_pct": universe_hit_rate,
    "holdout_roc_auc": safe_auc(
        y_holdout,
        holdout_probabilities,
    ),
    "holdout_average_precision": safe_average_precision(
        y_holdout,
        holdout_probabilities,
    ),
    "feature_importances": [
        {
            "feature": row["feature"],
            "importance": round(float(row["importance"]), 6),
        }
        for _, row in feature_importance.iterrows()
    ],
    "holdout_ranked_cohorts": rank_metrics,
    "top_decile_empirical_feature_ranges": feature_ranges(
        top_decile
    ),
    "current_high_participation_rule": {
        "criteria": (
            "n_buys_30s >= 11 AND "
            "n_distinct_wallets_30s >= 10 AND "
            "entry_market_cap_usd >= 5000"
        ),
        "holdout_metrics": high_participation_metrics,
        "overlap_with_holdout_top_decile_count": overlap_count,
        "top_decile_overlap_pct": top_decile_overlap_pct,
        "high_participation_capture_pct": (
            high_participation_capture_pct
        ),
    },
}

with REPORT_PATH.open("w", encoding="utf-8") as file:
    json.dump(report, file, indent=2)

columns_to_save = [
    "mint",
    "snapshot_timestamp",
    TARGET,
    "model_probability",
    "model_rank_pct",
    *FEATURES,
    "peak_multiple_300s",
    "trough_multiple_300s",
    "hit_125x_300s",
    "hit_150x_300s",
]

available_columns = [
    column
    for column in columns_to_save
    if column in holdout.columns
]

holdout[
    available_columns
].sort_values(
    "model_probability",
    ascending=False,
).to_csv(
    SCORED_PATH,
    index=False,
)

print("\n=== CANDIDATE-OUTCOMES OPTIMIZER ===\n")
print(
    f"Labeled rows: {len(df)} | "
    f"Train: {len(train)} | "
    f"Holdout: {len(holdout)}"
)
print(
    f"Holdout universe 2x rate: "
    f"{universe_hit_rate:.2f}%"
)
print(
    f"Holdout ROC-AUC: "
    f"{report['holdout_roc_auc']}"
)
print(
    f"Holdout average precision: "
    f"{report['holdout_average_precision']}"
)

print("\n=== FEATURE IMPORTANCE ===\n")
print(
    feature_importance.to_string(
        index=False,
        formatters={
            "importance": lambda value: f"{value:.4f}"
        },
    )
)

print("\n=== OUT-OF-SAMPLE RANKED COHORTS ===\n")
print(
    pd.DataFrame(rank_metrics).to_string(
        index=False
    )
)

print("\n=== TOP-DECILE EMPIRICAL FEATURE RANGES ===\n")
for feature, values in report[
    "top_decile_empirical_feature_ranges"
].items():
    print(
        f"{feature}: "
        f"p10={values['p10']} | "
        f"p25={values['p25']} | "
        f"median={values['median']} | "
        f"p75={values['p75']} | "
        f"p90={values['p90']}"
    )

print("\n=== CURRENT HIGH-PARTICIPATION RULE ===\n")
print(
    f"Holdout candidates: "
    f"{high_participation_metrics['n']}"
)
print(
    f"Holdout 2x rate: "
    f"{high_participation_metrics['actual_2x_hit_rate_pct']}%"
)
print(
    f"Mean model probability: "
    f"{high_participation_metrics['mean_model_probability']}"
)
print(
    f"Top-decile overlap: "
    f"{top_decile_overlap_pct}%"
)
print(
    f"Rule-candidate capture in top decile: "
    f"{high_participation_capture_pct}%"
)

print(f"\nSaved: {REPORT_PATH}")
print(f"Saved: {SCORED_PATH}")