from __future__ import annotations

import itertools
import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd


ROOT = Path(__file__).resolve().parent
INPUT = ROOT / "storage" / "candidate_outcomes.csv"
MODEL = ROOT / "candidate_outcomes_model.pkl"
METADATA = ROOT / "candidate_outcomes_model_metadata.json"
OUT_DIR = ROOT / "research"
OUT_DIR.mkdir(exist_ok=True)

OUTPUT_ALL = OUT_DIR / "offensive_alpha_leaderboard_all.csv"
OUTPUT_FRESH = OUT_DIR / "offensive_alpha_leaderboard_fresh.csv"
OUTPUT_SUMMARY = OUT_DIR / "offensive_alpha_baselines.csv"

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

LABELS = [
    "observation_status",
    "snapshot_timestamp",
    "hit_150x_300s",
    "hit_200x_300s",
    "peak_multiple_300s",
]


def clean_frame(df: pd.DataFrame) -> pd.DataFrame:
    required = LABELS + FEATURES
    missing = [c for c in required if c not in df.columns]
    if missing:
        raise ValueError(f"Missing required columns: {missing}")

    df = df.copy()
    for c in FEATURES + [
        "snapshot_timestamp",
        "hit_150x_300s",
        "hit_200x_300s",
        "peak_multiple_300s",
    ]:
        df[c] = pd.to_numeric(df[c], errors="coerce")

    df = df[df["observation_status"].eq("LABELED")].copy()
    df = df.dropna(
        subset=[
            "snapshot_timestamp",
            "hit_150x_300s",
            "hit_200x_300s",
            "peak_multiple_300s",
            *FEATURES,
        ]
    )

    df = df[np.isfinite(df[FEATURES].to_numpy()).all(axis=1)].copy()
    return df


def attach_model_score(df: pd.DataFrame, artifact: dict) -> pd.DataFrame:
    features = artifact["features"]
    threshold = float(artifact["selected_threshold"])

    if features != FEATURES:
        raise ValueError(
            f"Unexpected feature order.\nArtifact: {features}\nExpected: {FEATURES}"
        )

    df = df.copy()
    df["candidate_model_probability"] = artifact["model"].predict_proba(
        df[features]
    )[:, 1]
    df["candidate_model_selected"] = (
        df["candidate_model_probability"] >= threshold
    )
    return df


def metrics(
    cohort: pd.DataFrame,
    universe_150: float,
    universe_200: float,
    selected_150: float,
    selected_200: float,
) -> dict:
    n = len(cohort)
    if n == 0:
        return {
            "n": 0,
            "hit_150x_rate_pct": np.nan,
            "hit_200x_rate_pct": np.nan,
            "mean_peak_multiple_300s": np.nan,
            "median_peak_multiple_300s": np.nan,
            "lift_150_vs_universe_pp": np.nan,
            "lift_200_vs_universe_pp": np.nan,
            "lift_150_vs_selected_pp": np.nan,
            "lift_200_vs_selected_pp": np.nan,
        }

    r150 = 100 * cohort["hit_150x_300s"].mean()
    r200 = 100 * cohort["hit_200x_300s"].mean()

    return {
        "n": int(n),
        "hit_150x_rate_pct": r150,
        "hit_200x_rate_pct": r200,
        "mean_peak_multiple_300s": cohort["peak_multiple_300s"].mean(),
        "median_peak_multiple_300s": cohort["peak_multiple_300s"].median(),
        "lift_150_vs_universe_pp": r150 - universe_150,
        "lift_200_vs_universe_pp": r200 - universe_200,
        "lift_150_vs_selected_pp": (
            r150 - selected_150 if not np.isnan(selected_150) else np.nan
        ),
        "lift_200_vs_selected_pp": (
            r200 - selected_200 if not np.isnan(selected_200) else np.nan
        ),
    }


def build_leaderboard(df: pd.DataFrame, split_name: str) -> pd.DataFrame:
    universe = df
    selected = df[df["candidate_model_selected"]].copy()

    universe_150 = 100 * universe["hit_150x_300s"].mean()
    universe_200 = 100 * universe["hit_200x_300s"].mean()
    selected_150 = (
        100 * selected["hit_150x_300s"].mean() if len(selected) else np.nan
    )
    selected_200 = (
        100 * selected["hit_200x_300s"].mean() if len(selected) else np.nan
    )

    rows = []

    def add_row(
        condition_type: str,
        condition: str,
        feature_1: str | None,
        threshold_1: float | None,
        feature_2: str | None,
        threshold_2: float | None,
        cohort: pd.DataFrame,
    ) -> None:
        row = {
            "split": split_name,
            "condition_type": condition_type,
            "condition": condition,
            "feature_1": feature_1,
            "threshold_1": threshold_1,
            "feature_2": feature_2,
            "threshold_2": threshold_2,
        }
        row.update(
            metrics(
                cohort,
                universe_150,
                universe_200,
                selected_150,
                selected_200,
            )
        )
        rows.append(row)

    add_row(
        "baseline",
        "all_labeled_scored_candidates",
        None,
        None,
        None,
        None,
        universe,
    )

    add_row(
        "baseline",
        "candidate_model_probability >= 0.60",
        "candidate_model_probability",
        0.60,
        None,
        None,
        selected,
    )

    score_quantiles = [0.50, 0.60, 0.70, 0.75, 0.80, 0.90]
    for q in score_quantiles:
        threshold = float(universe["candidate_model_probability"].quantile(q))
        cohort = universe[
            universe["candidate_model_probability"] >= threshold
        ]
        add_row(
            "model_score_quantile",
            f"candidate_model_probability >= q{int(q * 100)} ({threshold:.8f})",
            "candidate_model_probability",
            threshold,
            None,
            None,
            cohort,
        )

    feature_quantiles = [0.50, 0.60, 0.70, 0.75, 0.80, 0.90]

    for feature in FEATURES:
        for q in feature_quantiles:
            threshold = float(universe[feature].quantile(q))
            cohort = universe[universe[feature] >= threshold]
            add_row(
                "single_feature_upper_quantile",
                f"{feature} >= q{int(q * 100)} ({threshold:.8f})",
                feature,
                threshold,
                None,
                None,
                cohort,
            )

    q = 0.75
    q75 = {f: float(universe[f].quantile(q)) for f in FEATURES}

    for f1, f2 in itertools.combinations(FEATURES, 2):
        t1 = q75[f1]
        t2 = q75[f2]
        cohort = universe[
            (universe[f1] >= t1) & (universe[f2] >= t2)
        ]
        add_row(
            "two_feature_joint_upper_quartile",
            f"{f1} >= q75 ({t1:.8f}) AND {f2} >= q75 ({t2:.8f})",
            f1,
            t1,
            f2,
            t2,
            cohort,
        )

    out = pd.DataFrame(rows)

    # Alpha rank: prioritize 2x hit rate, then 1.5x hit rate, then median peak.
    # N >= 10 prevents tiny cohorts from dominating the ranking.
    out["eligible_for_rank"] = out["n"] >= 10
    out["offensive_alpha_rank"] = np.nan

    ranking_order = (
        out[out["eligible_for_rank"]]
        .sort_values(
            [
                "hit_200x_rate_pct",
                "hit_150x_rate_pct",
                "median_peak_multiple_300s",
                "n",
            ],
            ascending=[False, False, False, False],
        )
        .index
    )
    out.loc[ranking_order, "offensive_alpha_rank"] = np.arange(
        1, len(ranking_order) + 1
    )

    return out.sort_values(
        [
            "eligible_for_rank",
            "hit_200x_rate_pct",
            "hit_150x_rate_pct",
            "median_peak_multiple_300s",
            "n",
        ],
        ascending=[False, False, False, False, False],
    )


def baseline_table(df: pd.DataFrame, split_name: str) -> dict:
    selected = df[df["candidate_model_selected"]]
    return {
        "split": split_name,
        "universe_n": len(df),
        "universe_150x_pct": 100 * df["hit_150x_300s"].mean(),
        "universe_200x_pct": 100 * df["hit_200x_300s"].mean(),
        "universe_mean_peak": df["peak_multiple_300s"].mean(),
        "universe_median_peak": df["peak_multiple_300s"].median(),
        "selected_n": len(selected),
        "selected_150x_pct": (
            100 * selected["hit_150x_300s"].mean()
            if len(selected) else np.nan
        ),
        "selected_200x_pct": (
            100 * selected["hit_200x_300s"].mean()
            if len(selected) else np.nan
        ),
        "selected_mean_peak": (
            selected["peak_multiple_300s"].mean()
            if len(selected) else np.nan
        ),
        "selected_median_peak": (
            selected["peak_multiple_300s"].median()
            if len(selected) else np.nan
        ),
    }


def main() -> None:
    if not INPUT.exists():
        raise FileNotFoundError(f"Missing input CSV: {INPUT}")
    if not MODEL.exists():
        raise FileNotFoundError(f"Missing model artifact: {MODEL}")
    if not METADATA.exists():
        raise FileNotFoundError(f"Missing model metadata: {METADATA}")

    artifact = joblib.load(MODEL)
    metadata = json.loads(METADATA.read_text(encoding="utf-8"))
    locked_end = float(
        metadata["split_timestamp_boundaries"]["locked_test"]["end_timestamp"]
    )

    df = clean_frame(pd.read_csv(INPUT))
    df = attach_model_score(df, artifact)

    fresh = df[df["snapshot_timestamp"] > locked_end].copy()
    historical = df[df["snapshot_timestamp"] <= locked_end].copy()

    all_board = build_leaderboard(df, "all_labeled")
    fresh_board = build_leaderboard(fresh, "fresh_post_locked_test")

    all_board.to_csv(OUTPUT_ALL, index=False)
    fresh_board.to_csv(OUTPUT_FRESH, index=False)

    baselines = pd.DataFrame(
        [
            baseline_table(df, "all_labeled"),
            baseline_table(historical, "locked_and_earlier"),
            baseline_table(fresh, "fresh_post_locked_test"),
        ]
    )
    baselines.to_csv(OUTPUT_SUMMARY, index=False)

    display_cols = [
        "offensive_alpha_rank",
        "condition_type",
        "condition",
        "n",
        "hit_150x_rate_pct",
        "hit_200x_rate_pct",
        "mean_peak_multiple_300s",
        "median_peak_multiple_300s",
        "lift_150_vs_selected_pp",
        "lift_200_vs_selected_pp",
        "lift_150_vs_universe_pp",
        "lift_200_vs_universe_pp",
    ]

    print("\n=== OFFENSIVE ALPHA BASELINES ===\n")
    print(baselines.round(4).to_string(index=False))

    print("\n=== TOP 30: ALL LABELED CANDIDATES ===\n")
    print(
        all_board[display_cols]
        .head(30)
        .round(4)
        .to_string(index=False)
    )

    print("\n=== TOP 30: FRESH POST-LOCK-TEST CANDIDATES ===\n")
    print(
        fresh_board[display_cols]
        .head(30)
        .round(4)
        .to_string(index=False)
    )

    print("\n=== OUTPUTS WRITTEN ===")
    print(OUTPUT_ALL)
    print(OUTPUT_FRESH)
    print(OUTPUT_SUMMARY)


if __name__ == "__main__":
    main()