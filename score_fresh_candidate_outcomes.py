"""Research-only offline scorer for fresh candidate outcomes."""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd

from candidate_outcomes_ranker import predict_probability

METADATA_PATH = Path("candidate_outcomes_model_metadata.json")
MODEL_PATH = Path("candidate_outcomes_model.pkl")
INPUT_PATH = Path("storage") / "candidate_outcomes.csv"
REPORT_PATH = Path("fresh_candidate_outcomes_score_report.csv")


def pct(value: float) -> float:
    return round(100.0 * float(value), 2)


def as_finite_number(value: Any) -> float | None:
    try:
        result = float(value)
    except (TypeError, ValueError):
        return None
    return result if math.isfinite(result) else None


def cohort_summary(name: str, cohort: pd.DataFrame) -> dict[str, Any]:
    n = len(cohort)
    if n == 0:
        return {
            "cohort": name,
            "count": 0,
            "hit_125x_rate_pct": None,
            "hit_150x_rate_pct": None,
            "hit_200x_rate_pct": None,
            "median_peak_multiple_300s": None,
            "median_trough_multiple_300s": None,
            "score_min": None,
            "score_p10": None,
            "score_p25": None,
            "score_median": None,
            "score_p75": None,
            "score_p90": None,
            "score_max": None,
        }

    scores = cohort["candidate_model_probability"].dropna()
    return {
        "cohort": name,
        "count": int(n),
        "hit_125x_rate_pct": pct(cohort["hit_125x_300s"].mean()),
        "hit_150x_rate_pct": pct(cohort["hit_150x_300s"].mean()),
        "hit_200x_rate_pct": pct(cohort["hit_200x_300s"].mean()),
        "median_peak_multiple_300s": round(float(cohort["peak_multiple_300s"].median()), 6),
        "median_trough_multiple_300s": round(float(cohort["trough_multiple_300s"].median()), 6),
        "score_min": round(float(scores.min()), 6) if len(scores) else None,
        "score_p10": round(float(scores.quantile(0.10)), 6) if len(scores) else None,
        "score_p25": round(float(scores.quantile(0.25)), 6) if len(scores) else None,
        "score_median": round(float(scores.median()), 6) if len(scores) else None,
        "score_p75": round(float(scores.quantile(0.75)), 6) if len(scores) else None,
        "score_p90": round(float(scores.quantile(0.90)), 6) if len(scores) else None,
        "score_max": round(float(scores.max()), 6) if len(scores) else None,
    }


def main() -> None:
    for path in (METADATA_PATH, MODEL_PATH, INPUT_PATH):
        if not path.exists():
            raise FileNotFoundError(f"Required file not found: {path}")

    metadata = json.loads(METADATA_PATH.read_text(encoding="utf-8"))
    artifact = joblib.load(MODEL_PATH)
    threshold = float(artifact["selected_threshold"])
    feature_names = list(artifact["features"])

    locked_test_end = metadata["split_timestamp_boundaries"]["locked_test"]["end_timestamp"]
    if locked_test_end is None:
        raise ValueError("Metadata locked-test end timestamp is missing.")
    locked_test_end = float(locked_test_end)

    df = pd.read_csv(INPUT_PATH)
    required = [
        "observation_status",
        "snapshot_timestamp",
        "hit_125x_300s",
        "hit_150x_300s",
        "hit_200x_300s",
        "peak_multiple_300s",
        "trough_multiple_300s",
        *feature_names,
    ]
    missing = [column for column in required if column not in df.columns]
    if missing:
        raise ValueError(f"Missing required CSV columns: {missing}")

    numeric_columns = [
        "snapshot_timestamp",
        "hit_125x_300s",
        "hit_150x_300s",
        "hit_200x_300s",
        "peak_multiple_300s",
        "trough_multiple_300s",
        *feature_names,
    ]
    for column in numeric_columns:
        df[column] = pd.to_numeric(df[column], errors="coerce")

    fresh = df[
        (df["observation_status"] == "LABELED")
        & (df["snapshot_timestamp"] > locked_test_end)
    ].copy()

    fresh = fresh.dropna(
        subset=[
            "snapshot_timestamp",
            "hit_125x_300s",
            "hit_150x_300s",
            "hit_200x_300s",
            "peak_multiple_300s",
            "trough_multiple_300s",
        ]
    )

    probabilities: list[float | None] = []
    for _, row in fresh.iterrows():
        telemetry = {feature: row[feature] for feature in feature_names}
        probabilities.append(predict_probability(telemetry))

    fresh["candidate_model_probability"] = probabilities
    fresh["candidate_model_selected"] = (
        fresh["candidate_model_probability"].notna()
        & (fresh["candidate_model_probability"] >= threshold)
    )

    valid_scored = fresh[fresh["candidate_model_probability"].notna()].copy()
    selected = valid_scored[valid_scored["candidate_model_selected"]].copy()

    universe = cohort_summary("Fresh labeled universe", valid_scored)
    selected_summary = cohort_summary(
        f"Model selected: probability >= {threshold:.2f}",
        selected,
    )

    selected_lift = None
    if universe["hit_200x_rate_pct"] is not None and selected_summary["hit_200x_rate_pct"] is not None:
        selected_lift = round(
            selected_summary["hit_200x_rate_pct"] - universe["hit_200x_rate_pct"],
            2,
        )

    report = pd.DataFrame([universe, selected_summary])
    report["selected_2x_lift_percentage_points"] = [None, selected_lift]
    report["locked_test_end_timestamp_exclusive"] = locked_test_end
    report["saved_model_threshold"] = threshold
    report.to_csv(REPORT_PATH, index=False)

    print("\n=== FRESH CANDIDATE OUTCOMES OFFLINE SCORECARD ===\n")
    print(f"Locked-test end timestamp (exclusive): {locked_test_end}")
    print(f"Saved model threshold: {threshold:.2f}")
    print(f"Fresh labeled rows after timestamp: {len(fresh)}")
    print(f"Fresh rows successfully scored: {len(valid_scored)}")
    print(f"Fresh rows not scored due to invalid required feature input: {len(fresh) - len(valid_scored)}")
    print("\n=== COHORT METRICS ===\n")
    print(report.to_string(index=False))
    print("\n=== FRESH SCORE DISTRIBUTION ===\n")
    if len(valid_scored):
        print(
            valid_scored["candidate_model_probability"]
            .describe(percentiles=[0.10, 0.25, 0.50, 0.75, 0.90])
            .round(6)
            .to_string()
        )
    else:
        print("No fresh rows have valid inputs for scoring.")
    print(f"\nSaved: {REPORT_PATH}")


if __name__ == "__main__":
    main()
