"""One-time, research-only chronological candidate-outcomes model trainer."""

from __future__ import annotations

import json
import math
import time
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import average_precision_score, roc_auc_score

INPUT_PATH = Path("storage") / "candidate_outcomes.csv"
MODEL_PATH = Path("candidate_outcomes_model.pkl")
METADATA_PATH = Path("candidate_outcomes_model_metadata.json")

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
TARGET = "hit_200x_300s"
TIMESTAMP = "snapshot_timestamp"
THRESHOLDS = [0.50, 0.55, 0.60, 0.65, 0.70, 0.75, 0.80, 0.85, 0.90]
MODEL_PARAMETERS = {
    "n_estimators": 1000,
    "max_depth": 6,
    "min_samples_leaf": 8,
    "max_features": "sqrt",
    "class_weight": "balanced_subsample",
    "random_state": 42,
    "n_jobs": -1,
}


def make_model() -> RandomForestClassifier:
    return RandomForestClassifier(**MODEL_PARAMETERS)


def numeric(value: Any) -> float | None:
    try:
        converted = float(value)
    except (TypeError, ValueError):
        return None
    return converted if math.isfinite(converted) else None


def pct(value: float) -> float:
    return round(100.0 * float(value), 2)


def split_bounds(frame: pd.DataFrame) -> dict[str, float | None]:
    if frame.empty:
        return {"start_timestamp": None, "end_timestamp": None}
    return {
        "start_timestamp": float(frame[TIMESTAMP].iloc[0]),
        "end_timestamp": float(frame[TIMESTAMP].iloc[-1]),
    }


def cohort_metrics(target: pd.Series, probabilities: np.ndarray, threshold: float) -> dict[str, Any]:
    selected = probabilities >= threshold
    selected_count = int(selected.sum())
    base_rate = float(target.mean())
    selected_rate = float(target.iloc[np.flatnonzero(selected)].mean()) if selected_count else None
    return {
        "threshold": float(threshold),
        "row_count": int(len(target)),
        "base_2x_rate_pct": pct(base_rate),
        "selected_count": selected_count,
        "selected_2x_rate_pct": pct(selected_rate) if selected_rate is not None else None,
        "lift_percentage_points": round(pct(selected_rate) - pct(base_rate), 2) if selected_rate is not None else None,
    }


def discriminative_metrics(target: pd.Series, probabilities: np.ndarray) -> dict[str, float | None]:
    if target.nunique() < 2:
        return {"roc_auc": None, "average_precision": None}
    return {
        "roc_auc": round(float(roc_auc_score(target, probabilities)), 4),
        "average_precision": round(float(average_precision_score(target, probabilities)), 4),
    }


def main() -> None:
    if not INPUT_PATH.exists():
        raise FileNotFoundError(f"Input file not found: {INPUT_PATH}")

    raw = pd.read_csv(INPUT_PATH)
    total_csv_rows = int(len(raw))
    required_columns = ["observation_status", TIMESTAMP, TARGET, *FEATURES]
    missing_columns = [column for column in required_columns if column not in raw.columns]
    if missing_columns:
        raise ValueError(f"Missing required columns: {missing_columns}")

    labeled = raw.loc[raw["observation_status"] == "LABELED"].copy()
    labeled_row_count = int(len(labeled))
    numeric_columns = [TIMESTAMP, TARGET, *FEATURES]
    for column in numeric_columns:
        labeled[column] = pd.to_numeric(labeled[column], errors="coerce")

    invalid_timestamp = labeled[TIMESTAMP].isna() | ~np.isfinite(labeled[TIMESTAMP])
    invalid_target = labeled[TARGET].isna() | ~np.isfinite(labeled[TARGET])
    invalid_features = labeled[FEATURES].isna().any(axis=1) | ~np.isfinite(labeled[FEATURES]).all(axis=1)
    invalid_any = invalid_timestamp | invalid_target | invalid_features

    exclusion_reasons = {
        "not_labeled": total_csv_rows - labeled_row_count,
        "missing_or_invalid_snapshot_timestamp": int(invalid_timestamp.sum()),
        "missing_or_invalid_target": int(invalid_target.sum()),
        "missing_or_invalid_required_feature": int(invalid_features.sum()),
        "excluded_labeled_rows_total": int(invalid_any.sum()),
    }

    cleaned = labeled.loc[~invalid_any].copy()
    cleaned[TARGET] = (cleaned[TARGET] > 0).astype(int)
    cleaned = cleaned.sort_values(TIMESTAMP, kind="mergesort").reset_index(drop=True)

    if len(cleaned) < 30:
        raise ValueError(f"Need at least 30 cleaned labeled rows; found {len(cleaned)}.")

    train_end = int(len(cleaned) * 0.70)
    validation_end = train_end + int(len(cleaned) * 0.15)
    train = cleaned.iloc[:train_end].copy()
    validation = cleaned.iloc[train_end:validation_end].copy()
    locked_test = cleaned.iloc[validation_end:].copy()

    if train[TARGET].nunique() < 2:
        raise ValueError("Training split has only one target class.")
    if validation.empty or locked_test.empty:
        raise ValueError("Validation or locked-test split is empty.")

    training_model = make_model()
    training_model.fit(train[FEATURES], train[TARGET])
    validation_probabilities = training_model.predict_proba(validation[FEATURES])[:, 1]

    validation_threshold_table = [
        cohort_metrics(validation[TARGET], validation_probabilities, threshold)
        for threshold in THRESHOLDS
    ]
    eligible = [row for row in validation_threshold_table if row["selected_count"] >= 10]
    if not eligible:
        raise RuntimeError("No validation threshold selected at least 10 candidates; no model artifact was written.")

    chosen = max(
        eligible,
        key=lambda row: (row["selected_2x_rate_pct"], row["selected_count"]),
    )
    chosen_threshold = float(chosen["threshold"])

    locked_probabilities = training_model.predict_proba(locked_test[FEATURES])[:, 1]
    locked_metrics = cohort_metrics(locked_test[TARGET], locked_probabilities, chosen_threshold)
    locked_metrics.update(discriminative_metrics(locked_test[TARGET], locked_probabilities))

    validation_metrics = cohort_metrics(validation[TARGET], validation_probabilities, chosen_threshold)
    validation_metrics.update(discriminative_metrics(validation[TARGET], validation_probabilities))

    feature_importances = [
        {"feature": feature, "importance": round(float(importance), 6)}
        for feature, importance in sorted(
            zip(FEATURES, training_model.feature_importances_),
            key=lambda item: item[1],
            reverse=True,
        )
    ]

    final_model = make_model()
    train_validation = pd.concat([train, validation], ignore_index=True)
    final_model.fit(train_validation[FEATURES], train_validation[TARGET])
    artifact = {
        "model": final_model,
        "features": FEATURES,
        "target": TARGET,
        "selected_threshold": chosen_threshold,
    }
    joblib.dump(artifact, MODEL_PATH)

    metadata = {
        "disclaimer": "RESEARCH_ONLY_NOT_CONNECTED_TO_LIVE_EXECUTION",
        "source_file_path": str(INPUT_PATH),
        "generation_timestamp": time.time(),
        "features": FEATURES,
        "target": TARGET,
        "total_csv_row_count": total_csv_rows,
        "labeled_row_count": labeled_row_count,
        "cleaned_row_count": int(len(cleaned)),
        "excluded_row_count": total_csv_rows - int(len(cleaned)),
        "exclusion_reasons": exclusion_reasons,
        "split_counts": {
            "training": int(len(train)),
            "validation": int(len(validation)),
            "locked_test": int(len(locked_test)),
            "training_plus_validation_final_fit": int(len(train_validation)),
        },
        "split_timestamp_boundaries": {
            "training": split_bounds(train),
            "validation": split_bounds(validation),
            "locked_test": split_bounds(locked_test),
        },
        "model_parameters": MODEL_PARAMETERS,
        "threshold_candidates": THRESHOLDS,
        "threshold_selection_rule": "maximize validation selected 2x rate subject to at least 10 selected validation candidates; break ties by larger selected count",
        "validation_threshold_table": validation_threshold_table,
        "chosen_threshold": chosen_threshold,
        "validation_metrics": validation_metrics,
        "locked_test_metrics": locked_metrics,
        "feature_importances_from_training_model": feature_importances,
        "model_artifact": str(MODEL_PATH),
    }
    with METADATA_PATH.open("w", encoding="utf-8") as file:
        json.dump(metadata, file, indent=2)

    print("\n=== CANDIDATE OUTCOMES RANKER: VALIDATION THRESHOLDS ===\n")
    print(pd.DataFrame(validation_threshold_table).to_string(index=False))
    print("\n=== CHOSEN VALIDATION THRESHOLD ===\n")
    print(chosen_threshold)
    print("\n=== LOCKED TEST METRICS ===\n")
    print(pd.DataFrame([locked_metrics]).to_string(index=False))
    print("\n=== FEATURE IMPORTANCES ===\n")
    print(pd.DataFrame(feature_importances).to_string(index=False))
    print(f"\nSaved: {MODEL_PATH}")
    print(f"Saved: {METADATA_PATH}")


if __name__ == "__main__":
    main()
