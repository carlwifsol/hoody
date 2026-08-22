from __future__ import annotations

import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier


ROOT = Path(__file__).resolve().parent
CSV_PATH = ROOT / "storage" / "candidate_outcomes.csv"
FROZEN_MODEL_PATH = ROOT / "candidate_outcomes_model.pkl"
METADATA_PATH = ROOT / "candidate_outcomes_model_metadata.json"
RESEARCH_DIR = ROOT / "research"
RESEARCH_DIR.mkdir(exist_ok=True)

OUTPUT_REPORT = RESEARCH_DIR / "internal_agent_four_feature_eval.csv"
OUTPUT_OVERLAP = RESEARCH_DIR / "internal_agent_vs_frozen_overlap.csv"
OUTPUT_IMPORTANCE = RESEARCH_DIR / "internal_agent_four_feature_importance.csv"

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

OUTCOME_COLUMNS = [
    "observation_status",
    "snapshot_timestamp",
    "hit_150x_300s",
    "hit_200x_300s",
    "peak_multiple_300s",
]

FROZEN_THRESHOLD = 0.60


def pct(x: float) -> float:
    return round(100.0 * float(x), 2)


def prepare_data() -> tuple[pd.DataFrame, float]:
    metadata = json.loads(METADATA_PATH.read_text(encoding="utf-8"))
    locked_end = float(
        metadata["split_timestamp_boundaries"]["locked_test"]["end_timestamp"]
    )

    required = OUTCOME_COLUMNS + AGENT_FEATURES + FROZEN_FEATURES
    df = pd.read_csv(CSV_PATH)

    missing = [c for c in required if c not in df.columns]
    if missing:
        raise ValueError(f"Missing CSV columns: {missing}")

    df = df.copy()
    numeric_cols = list(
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

    for col in numeric_cols:
        df[col] = pd.to_numeric(df[col], errors="coerce")

    df = df[df["observation_status"].eq("LABELED")].copy()
    df = df.dropna(subset=numeric_cols).copy()
    df = df[np.isfinite(df[numeric_cols].to_numpy()).all(axis=1)].copy()

    if df["hit_200x_300s"].nunique() < 2:
        raise ValueError("Need both 2x winners and non-winners.")

    return df, locked_end


def cohort_metrics(
    split_name: str,
    cohort_name: str,
    frame: pd.DataFrame,
    universe: pd.DataFrame,
    frozen_selected: pd.DataFrame,
) -> dict:
    n = len(frame)

    if n == 0:
        return {
            "split": split_name,
            "cohort": cohort_name,
            "n": 0,
            "hit_150x_count": 0,
            "hit_150x_rate_pct": np.nan,
            "hit_200x_count": 0,
            "hit_200x_rate_pct": np.nan,
            "mean_peak_multiple_300s": np.nan,
            "median_peak_multiple_300s": np.nan,
            "lift_150_vs_universe_pp": np.nan,
            "lift_200_vs_universe_pp": np.nan,
            "lift_150_vs_frozen_pp": np.nan,
            "lift_200_vs_frozen_pp": np.nan,
        }

    rate_150 = pct(frame["hit_150x_300s"].mean())
    rate_200 = pct(frame["hit_200x_300s"].mean())

    universe_150 = pct(universe["hit_150x_300s"].mean())
    universe_200 = pct(universe["hit_200x_300s"].mean())

    frozen_150 = (
        pct(frozen_selected["hit_150x_300s"].mean())
        if len(frozen_selected)
        else np.nan
    )
    frozen_200 = (
        pct(frozen_selected["hit_200x_300s"].mean())
        if len(frozen_selected)
        else np.nan
    )

    return {
        "split": split_name,
        "cohort": cohort_name,
        "n": int(n),
        "hit_150x_count": int(frame["hit_150x_300s"].sum()),
        "hit_150x_rate_pct": rate_150,
        "hit_200x_count": int(frame["hit_200x_300s"].sum()),
        "hit_200x_rate_pct": rate_200,
        "mean_peak_multiple_300s": round(
            float(frame["peak_multiple_300s"].mean()), 6
        ),
        "median_peak_multiple_300s": round(
            float(frame["peak_multiple_300s"].median()), 6
        ),
        "lift_150_vs_universe_pp": round(rate_150 - universe_150, 2),
        "lift_200_vs_universe_pp": round(rate_200 - universe_200, 2),
        "lift_150_vs_frozen_pp": (
            round(rate_150 - frozen_150, 2)
            if not np.isnan(frozen_150)
            else np.nan
        ),
        "lift_200_vs_frozen_pp": (
            round(rate_200 - frozen_200, 2)
            if not np.isnan(frozen_200)
            else np.nan
        ),
    }


def choose_agent_threshold(
    locked: pd.DataFrame,
    agent_probability_col: str,
    frozen_selected_col: str,
) -> tuple[float, pd.DataFrame]:
    rows = []

    for quantile in np.arange(0.50, 0.96, 0.05):
        threshold = float(locked[agent_probability_col].quantile(quantile))
        cohort = locked[locked[agent_probability_col] >= threshold]
        frozen = locked[locked[frozen_selected_col]]

        rows.append(
            {
                "quantile": round(float(quantile), 2),
                "threshold": threshold,
                "n": len(cohort),
                "hit_150x_rate_pct": pct(cohort["hit_150x_300s"].mean()),
                "hit_200x_rate_pct": pct(cohort["hit_200x_300s"].mean()),
                "median_peak_multiple_300s": float(
                    cohort["peak_multiple_300s"].median()
                ),
            }
        )

    table = pd.DataFrame(rows)

    eligible = table[table["n"] >= 20].copy()
    if len(eligible) == 0:
        eligible = table.copy()

    chosen = eligible.sort_values(
        [
            "hit_200x_rate_pct",
            "hit_150x_rate_pct",
            "median_peak_multiple_300s",
            "n",
        ],
        ascending=[False, False, False, False],
    ).iloc[0]

    return float(chosen["threshold"]), table


def main() -> None:
    if not CSV_PATH.exists():
        raise FileNotFoundError(CSV_PATH)
    if not FROZEN_MODEL_PATH.exists():
        raise FileNotFoundError(FROZEN_MODEL_PATH)
    if not METADATA_PATH.exists():
        raise FileNotFoundError(METADATA_PATH)

    df, locked_end = prepare_data()

    frozen_artifact = joblib.load(FROZEN_MODEL_PATH)
    frozen_features = list(frozen_artifact["features"])
    saved_frozen_threshold = float(frozen_artifact["selected_threshold"])

    if frozen_features != FROZEN_FEATURES:
        raise ValueError(
            f"Unexpected frozen model features: {frozen_features}"
        )

    df["frozen_probability"] = frozen_artifact["model"].predict_proba(
        df[FROZEN_FEATURES]
    )[:, 1]
    df["frozen_selected"] = (
        df["frozen_probability"] >= saved_frozen_threshold
    )

    locked = df[df["snapshot_timestamp"] <= locked_end].copy()
    fresh = df[df["snapshot_timestamp"] > locked_end].copy()

    if len(locked) == 0 or len(fresh) == 0:
        raise ValueError("Both locked and fresh cohorts are required.")

    agent_model = RandomForestClassifier(
        n_estimators=300,
        max_depth=12,
        class_weight="balanced_subsample",
        random_state=42,
        n_jobs=-1,
    )

    agent_model.fit(
        locked[AGENT_FEATURES],
        locked["hit_200x_300s"].astype(int),
    )

    df["internal_agent_probability"] = agent_model.predict_proba(
        df[AGENT_FEATURES]
    )[:, 1]

    locked = df[df["snapshot_timestamp"] <= locked_end].copy()
    fresh = df[df["snapshot_timestamp"] > locked_end].copy()

    agent_threshold, threshold_table = choose_agent_threshold(
        locked,
        "internal_agent_probability",
        "frozen_selected",
    )

    df["internal_agent_selected"] = (
        df["internal_agent_probability"] >= agent_threshold
    )
    locked = df[df["snapshot_timestamp"] <= locked_end].copy()
    fresh = df[df["snapshot_timestamp"] > locked_end].copy()

    importance = pd.DataFrame(
        {
            "feature": AGENT_FEATURES,
            "importance": agent_model.feature_importances_,
        }
    ).sort_values("importance", ascending=False)
    importance.to_csv(OUTPUT_IMPORTANCE, index=False)

    report_rows = []
    overlap_rows = []

    for split_name, split in [
        ("locked_and_earlier", locked),
        ("fresh_post_locked_test", fresh),
    ]:
        frozen_selected = split[split["frozen_selected"]]
        agent_selected = split[split["internal_agent_selected"]]

        report_rows.extend(
            [
                cohort_metrics(
                    split_name,
                    "full_eligible_universe",
                    split,
                    split,
                    frozen_selected,
                ),
                cohort_metrics(
                    split_name,
                    "frozen_eight_feature_p_ge_0.60",
                    frozen_selected,
                    split,
                    frozen_selected,
                ),
                cohort_metrics(
                    split_name,
                    f"internal_agent_four_feature_p_ge_{agent_threshold:.8f}",
                    agent_selected,
                    split,
                    frozen_selected,
                ),
            ]
        )

        groups = {
            "both_models_selected": split[
                split["frozen_selected"] & split["internal_agent_selected"]
            ],
            "frozen_model_only": split[
                split["frozen_selected"] & ~split["internal_agent_selected"]
            ],
            "internal_agent_only": split[
                ~split["frozen_selected"] & split["internal_agent_selected"]
            ],
            "combined_union": split[
                split["frozen_selected"] | split["internal_agent_selected"]
            ],
            "neither_model_selected": split[
                ~split["frozen_selected"] & ~split["internal_agent_selected"]
            ],
        }

        for cohort_name, cohort in groups.items():
            overlap_rows.append(
                cohort_metrics(
                    split_name,
                    cohort_name,
                    cohort,
                    split,
                    frozen_selected,
                )
            )

    report = pd.DataFrame(report_rows)
    overlap = pd.DataFrame(overlap_rows)

    report.to_csv(OUTPUT_REPORT, index=False)
    overlap.to_csv(OUTPUT_OVERLAP, index=False)

    print("\n=== INTERNAL AGENT RESEARCH-ONLY FOUR-FEATURE EVALUATION ===\n")
    print(f"Locked/fresh boundary: {locked_end}")
    print(f"Frozen model threshold: {saved_frozen_threshold:.2f}")
    print(
        "Internal-agent threshold selected on locked cohort only: "
        f"{agent_threshold:.8f}"
    )

    print("\n=== INTERNAL AGENT FEATURE IMPORTANCE ===\n")
    print(importance.round(6).to_string(index=False))

    print("\n=== LOCKED-COHORT THRESHOLD SEARCH ===\n")
    print(threshold_table.round(6).to_string(index=False))

    print("\n=== MODEL-LEVEL RESULTS ===\n")
    print(report.round(4).to_string(index=False))

    print("\n=== OVERLAP / MODEL-ONLY / UNION RESULTS ===\n")
    print(overlap.round(4).to_string(index=False))

    print("\n=== RESEARCH OUTPUTS ===")
    print(OUTPUT_IMPORTANCE)
    print(OUTPUT_REPORT)
    print(OUTPUT_OVERLAP)


if __name__ == "__main__":
    main()