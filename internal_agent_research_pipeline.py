from __future__ import annotations

import argparse
import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier


ROOT = Path(__file__).resolve().parent
RESEARCH = ROOT / "research"
RESEARCH.mkdir(exist_ok=True)

INPUT_CSV = ROOT / "storage" / "candidate_outcomes.csv"
FROZEN_MODEL = ROOT / "candidate_outcomes_model.pkl"
FROZEN_METADATA = ROOT / "candidate_outcomes_model_metadata.json"

AGENT_ARTIFACT = RESEARCH / "internal_agent_locked_4f.pkl"
AGENT_METADATA = RESEARCH / "internal_agent_locked_4f_metadata.json"
SCORED_FRESH = RESEARCH / "internal_agent_fresh_scored_candidates.csv"
COHORT_REPORT = RESEARCH / "internal_agent_ongoing_alpha_report.csv"
IMPORTANCE_REPORT = RESEARCH / "internal_agent_locked_4f_importance.csv"
THRESHOLD_SEARCH = RESEARCH / "internal_agent_locked_4f_threshold_search.csv"

AGENT_FEATURES = [
    "buy_sol_total_30s",
    "wallet_to_buy_ratio_30s",
    "buy_sol_median_30s",
    "n_distinct_wallets_30s",
]

FROZEN_FEATURES = [
    "n_buys_30s",
    "n_distinct_wallets_30s",
    "entry_market_cap_usd",
    "buy_sol_total_30s",
    "buy_sol_median_30s",
    "wallet_to_buy_ratio_30s",
    "capital_density_sol",
    "acceleration_ratio",
]

REQUIRED = [
    "observation_status",
    "snapshot_timestamp",
    "hit_150x_300s",
    "hit_200x_300s",
    "peak_multiple_300s",
    *AGENT_FEATURES,
    *FROZEN_FEATURES,
]


def percent(value: float) -> float:
    return round(float(value) * 100.0, 2)


def load_data() -> tuple[pd.DataFrame, float]:
    if not INPUT_CSV.exists():
        raise FileNotFoundError(f"Missing input: {INPUT_CSV}")
    if not FROZEN_MODEL.exists():
        raise FileNotFoundError(f"Missing frozen model: {FROZEN_MODEL}")
    if not FROZEN_METADATA.exists():
        raise FileNotFoundError(f"Missing frozen metadata: {FROZEN_METADATA}")

    metadata = json.loads(FROZEN_METADATA.read_text(encoding="utf-8"))
    locked_end = float(
        metadata["split_timestamp_boundaries"]["locked_test"]["end_timestamp"]
    )

    df = pd.read_csv(INPUT_CSV)
    missing = [column for column in REQUIRED if column not in df.columns]
    if missing:
        raise ValueError(f"Missing required columns: {missing}")

    numeric_columns = list(
        dict.fromkeys(
            AGENT_FEATURES
            + FROZEN_FEATURES
            + [
                "snapshot_timestamp",
                "hit_150x_300s",
                "hit_200x_300s",
                "peak_multiple_300s",
            ]
        )
    )

    for column in numeric_columns:
        df[column] = pd.to_numeric(df[column], errors="coerce")

    df = df[df["observation_status"].eq("LABELED")].copy()
    df = df.dropna(subset=numeric_columns).copy()
    df = df[
        np.isfinite(df[numeric_columns].to_numpy()).all(axis=1)
    ].copy()

    return df, locked_end


def train_locked_agent(
    locked: pd.DataFrame,
) -> tuple[RandomForestClassifier, float, pd.DataFrame]:
    y = locked["hit_200x_300s"].astype(int)

    if y.nunique() != 2:
        raise ValueError("Locked cohort needs both 2x outcomes and non-outcomes.")

    model = RandomForestClassifier(
        n_estimators=300,
        max_depth=12,
        class_weight="balanced_subsample",
        random_state=42,
        n_jobs=-1,
    )
    model.fit(locked[AGENT_FEATURES], y)

    locked = locked.copy()
    locked["internal_agent_probability"] = model.predict_proba(
        locked[AGENT_FEATURES]
    )[:, 1]

    rows = []
    for quantile in np.arange(0.50, 0.96, 0.05):
        threshold = float(
            locked["internal_agent_probability"].quantile(float(quantile))
        )
        cohort = locked[
            locked["internal_agent_probability"] >= threshold
        ].copy()

        rows.append(
            {
                "quantile": round(float(quantile), 2),
                "threshold": threshold,
                "n": int(len(cohort)),
                "hit_150x_count": int(cohort["hit_150x_300s"].sum()),
                "hit_150x_rate_pct": percent(cohort["hit_150x_300s"].mean()),
                "hit_200x_count": int(cohort["hit_200x_300s"].sum()),
                "hit_200x_rate_pct": percent(cohort["hit_200x_300s"].mean()),
                "mean_peak_multiple_300s": float(
                    cohort["peak_multiple_300s"].mean()
                ),
                "median_peak_multiple_300s": float(
                    cohort["peak_multiple_300s"].median()
                ),
            }
        )

    threshold_table = pd.DataFrame(rows)
    eligible = threshold_table[threshold_table["n"] >= 20].copy()

    if eligible.empty:
        eligible = threshold_table.copy()

    best = eligible.sort_values(
        [
            "hit_200x_rate_pct",
            "hit_150x_rate_pct",
            "median_peak_multiple_300s",
            "n",
        ],
        ascending=[False, False, False, False],
    ).iloc[0]

    return model, float(best["threshold"]), threshold_table


def score_models(
    df: pd.DataFrame,
    agent_model: RandomForestClassifier,
    agent_threshold: float,
) -> pd.DataFrame:
    frozen_artifact = joblib.load(FROZEN_MODEL)
    frozen_features = list(frozen_artifact["features"])
    frozen_threshold = float(frozen_artifact["selected_threshold"])

    if frozen_features != FROZEN_FEATURES:
        raise ValueError(
            f"Unexpected frozen feature order: {frozen_features}"
        )

    scored = df.copy()
    scored["frozen_probability"] = frozen_artifact["model"].predict_proba(
        scored[FROZEN_FEATURES]
    )[:, 1]
    scored["frozen_selected"] = (
        scored["frozen_probability"] >= frozen_threshold
    )

    scored["internal_agent_probability"] = agent_model.predict_proba(
        scored[AGENT_FEATURES]
    )[:, 1]
    scored["internal_agent_selected"] = (
        scored["internal_agent_probability"] >= agent_threshold
    )

    scored["alpha_cohort"] = np.select(
        [
            scored["frozen_selected"] & scored["internal_agent_selected"],
            scored["frozen_selected"] & ~scored["internal_agent_selected"],
            ~scored["frozen_selected"] & scored["internal_agent_selected"],
        ],
        [
            "both_models",
            "frozen_only",
            "internal_agent_only",
        ],
        default="neither",
    )

    return scored


def cohort_summary(
    split: str,
    cohort: str,
    frame: pd.DataFrame,
    universe: pd.DataFrame,
    frozen: pd.DataFrame,
) -> dict:
    if len(frame) == 0:
        return {
            "split": split,
            "cohort": cohort,
            "n": 0,
            "hit_150x_count": 0,
            "hit_150x_rate_pct": np.nan,
            "hit_200x_count": 0,
            "hit_200x_rate_pct": np.nan,
            "mean_peak_multiple_300s": np.nan,
            "median_peak_multiple_300s": np.nan,
            "lift_200_vs_universe_pp": np.nan,
            "lift_200_vs_frozen_pp": np.nan,
        }

    rate_200 = percent(frame["hit_200x_300s"].mean())
    universe_200 = percent(universe["hit_200x_300s"].mean())
    frozen_200 = (
        percent(frozen["hit_200x_300s"].mean())
        if len(frozen)
        else np.nan
    )

    return {
        "split": split,
        "cohort": cohort,
        "n": int(len(frame)),
        "hit_150x_count": int(frame["hit_150x_300s"].sum()),
        "hit_150x_rate_pct": percent(frame["hit_150x_300s"].mean()),
        "hit_200x_count": int(frame["hit_200x_300s"].sum()),
        "hit_200x_rate_pct": rate_200,
        "mean_peak_multiple_300s": round(
            float(frame["peak_multiple_300s"].mean()),
            6,
        ),
        "median_peak_multiple_300s": round(
            float(frame["peak_multiple_300s"].median()),
            6,
        ),
        "lift_200_vs_universe_pp": round(rate_200 - universe_200, 2),
        "lift_200_vs_frozen_pp": (
            round(rate_200 - frozen_200, 2)
            if not np.isnan(frozen_200)
            else np.nan
        ),
    }


def build_report(
    scored: pd.DataFrame,
    locked_end: float,
) -> pd.DataFrame:
    rows = []

    for split_name, split in [
        (
            "locked_and_earlier",
            scored[scored["snapshot_timestamp"] <= locked_end],
        ),
        (
            "fresh_post_locked_test",
            scored[scored["snapshot_timestamp"] > locked_end],
        ),
    ]:
        frozen = split[split["frozen_selected"]]

        cohorts = {
            "full_eligible_universe": split,
            "frozen_eight_feature_p_ge_0.60": frozen,
            "internal_agent_four_feature": split[
                split["internal_agent_selected"]
            ],
            "both_models": split[
                split["frozen_selected"]
                & split["internal_agent_selected"]
            ],
            "frozen_only": split[
                split["frozen_selected"]
                & ~split["internal_agent_selected"]
            ],
            "internal_agent_only": split[
                ~split["frozen_selected"]
                & split["internal_agent_selected"]
            ],
            "combined_union": split[
                split["frozen_selected"]
                | split["internal_agent_selected"]
            ],
            "neither": split[
                ~split["frozen_selected"]
                & ~split["internal_agent_selected"]
            ],
        }

        for cohort_name, cohort in cohorts.items():
            rows.append(
                cohort_summary(
                    split_name,
                    cohort_name,
                    cohort,
                    split,
                    frozen,
                )
            )

    return pd.DataFrame(rows)


def write_locked_artifact(
    model: RandomForestClassifier,
    threshold: float,
    locked_end: float,
    locked: pd.DataFrame,
) -> None:
    artifact = {
        "model": model,
        "features": AGENT_FEATURES,
        "target": "hit_200x_300s",
        "selected_threshold": threshold,
        "locked_end_timestamp": locked_end,
        "training_rows": int(len(locked)),
        "positive_rows": int(locked["hit_200x_300s"].sum()),
        "architecture": {
            "n_estimators": 300,
            "max_depth": 12,
            "class_weight": "balanced_subsample",
            "random_state": 42,
        },
        "disclaimer": (
            "RESEARCH_ONLY_LOCKED_ARTIFACT_"
            "NOT_CONNECTED_TO_LIVE_EXECUTION"
        ),
    }
    joblib.dump(artifact, AGENT_ARTIFACT)

    metadata = {
        key: value
        for key, value in artifact.items()
        if key != "model"
    }
    AGENT_METADATA.write_text(
        json.dumps(metadata, indent=2),
        encoding="utf-8",
    )


def main(rebuild: bool) -> None:
    df, locked_end = load_data()
    locked = df[df["snapshot_timestamp"] <= locked_end].copy()
    fresh = df[df["snapshot_timestamp"] > locked_end].copy()

    if locked.empty or fresh.empty:
        raise ValueError("Both locked and fresh labeled cohorts are required.")

    if rebuild or not AGENT_ARTIFACT.exists():
        model, threshold, threshold_table = train_locked_agent(locked)
        write_locked_artifact(model, threshold, locked_end, locked)
        threshold_table.to_csv(THRESHOLD_SEARCH, index=False)
    else:
        artifact = joblib.load(AGENT_ARTIFACT)
        model = artifact["model"]
        threshold = float(artifact["selected_threshold"])

        if artifact["features"] != AGENT_FEATURES:
            raise ValueError("Unexpected research-agent artifact features.")
        if float(artifact["locked_end_timestamp"]) != locked_end:
            raise ValueError(
                "Locked boundary differs from frozen research artifact."
            )

        _, _, threshold_table = train_locked_agent(locked)
        threshold_table.to_csv(THRESHOLD_SEARCH, index=False)

    scored = score_models(df, model, threshold)
    fresh_scored = scored[
        scored["snapshot_timestamp"] > locked_end
    ].copy()

    report = build_report(scored, locked_end)

    importance = pd.DataFrame(
        {
            "feature": AGENT_FEATURES,
            "importance": model.feature_importances_,
        }
    ).sort_values("importance", ascending=False)

    fresh_scored.to_csv(SCORED_FRESH, index=False)
    report.to_csv(COHORT_REPORT, index=False)
    importance.to_csv(IMPORTANCE_REPORT, index=False)

    print("\n=== INTERNAL AGENT RESEARCH PIPELINE ===\n")
    print(f"Locked boundary: {locked_end}")
    print(f"Artifact: {AGENT_ARTIFACT}")
    print(f"Internal-agent score threshold: {threshold:.8f}")

    print("\n=== INTERNAL AGENT FEATURE IMPORTANCE ===\n")
    print(importance.round(6).to_string(index=False))

    print("\n=== ONGOING ALPHA COHORT REPORT ===\n")
    print(report.round(4).to_string(index=False))

    print("\n=== RESEARCH OUTPUTS ===")
    print(AGENT_ARTIFACT)
    print(AGENT_METADATA)
    print(SCORED_FRESH)
    print(COHORT_REPORT)
    print(IMPORTANCE_REPORT)
    print(THRESHOLD_SEARCH)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--rebuild-locked-artifact",
        action="store_true",
        help=(
            "Build or deliberately rebuild the locked research artifact. "
            "Without this flag, the existing artifact is reused."
        ),
    )
    args = parser.parse_args()
    main(rebuild=args.rebuild_locked_artifact)