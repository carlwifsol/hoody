"""H00DY-OS candidate-universe ML calibration pipeline.

Trains Alpha from labeled 32-second candidate snapshots rather than only from
paper positions that happened to close. Labels are produced by CandidateObserver
from each candidate's 180-second forward price path.
"""

from __future__ import annotations

import hashlib
import json
import logging
import math
import os
import time
from pathlib import Path
from typing import Any, Dict, Optional

import joblib
import numpy as np
import pandas as pd
from sklearn.base import clone
from sklearn.ensemble import RandomForestClassifier
from sklearn.model_selection import TimeSeriesSplit


logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] (MasterCalibrator) %(message)s",
)

logger = logging.getLogger("master_calibrator")

PROJECT_ROOT = Path(__file__).resolve().parent
CANDIDATE_DATA_PATH = PROJECT_ROOT / "storage" / "candidate_outcomes.csv"
CONFIG_PATH = PROJECT_ROOT / "config.json"
MODEL_OUTPUT_PATH = PROJECT_ROOT / "live_adapted_model.pkl"
LEARNING_INSIGHTS_PATH = PROJECT_ROOT / "agent_learning_report.json"

FEATURE_COLS = [
    "buy_sol_total_30s",
    "wallet_to_buy_ratio_30s",
    "buy_sol_median_30s",
    "n_distinct_wallets_30s",
]

TARGET_COL = "entry_edge_label"

MIN_LABELED_CANDIDATES = 40
MIN_CLASS_COUNT = 8
MIN_THRESHOLD_SUPPORT = 10


def _atomic_json_write(path: Path, payload: Dict[str, Any]) -> None:
    temporary_path = path.with_suffix(path.suffix + ".tmp")

    with temporary_path.open("w", encoding="utf-8") as handle:
        json.dump(payload, handle, indent=4)

    os.replace(temporary_path, path)


def _atomic_model_write(model: RandomForestClassifier) -> None:
    temporary_path = MODEL_OUTPUT_PATH.with_suffix(".tmp")

    joblib.dump(model, temporary_path)

    os.replace(temporary_path, MODEL_OUTPUT_PATH)


def _load_candidate_data() -> pd.DataFrame:
    if not CANDIDATE_DATA_PATH.exists():
        return pd.DataFrame()

    try:
        frame = pd.read_csv(CANDIDATE_DATA_PATH)
    except Exception as error:
        logger.error("❌ Failed to read candidate outcomes: %s", error)
        return pd.DataFrame()

    if frame.empty:
        return frame

    if "observation_status" in frame.columns:
        frame = frame[
            frame["observation_status"] == "LABELED"
        ].copy()

    required_columns = {
        "mint",
        "snapshot_timestamp",
        TARGET_COL,
        *FEATURE_COLS,
    }

    missing_columns = required_columns.difference(frame.columns)

    if missing_columns:
        logger.error(
            "❌ Candidate outcomes missing required columns: %s",
            sorted(missing_columns),
        )
        return pd.DataFrame()

    frame = frame.drop_duplicates(
        subset="mint",
        keep="last",
    ).copy()

    frame = frame.sort_values(
        "snapshot_timestamp"
    ).reset_index(drop=True)

    for column in FEATURE_COLS + [
        TARGET_COL,
        "snapshot_timestamp",
    ]:
        frame[column] = pd.to_numeric(
            frame[column],
            errors="coerce",
        )

    frame = frame.dropna(
        subset=[
            TARGET_COL,
            "snapshot_timestamp",
        ]
    )

    frame[TARGET_COL] = frame[TARGET_COL].astype(int)

    frame = frame[
        frame[TARGET_COL].isin([0, 1])
    ].copy()

    for column in FEATURE_COLS:
        frame[column] = frame[column].fillna(0.0)

    return frame.reset_index(drop=True)


def _dataset_signature(frame: pd.DataFrame) -> str:
    values = frame[
        [
            "mint",
            "snapshot_timestamp",
            TARGET_COL,
        ]
    ].astype(str)

    joined = "|".join(
        values.agg(":".join, axis=1).tolist()
    )

    return hashlib.sha256(
        joined.encode("utf-8")
    ).hexdigest()


def _previous_signature() -> Optional[str]:
    if not LEARNING_INSIGHTS_PATH.exists():
        return None

    try:
        with LEARNING_INSIGHTS_PATH.open(
            "r",
            encoding="utf-8",
        ) as handle:
            signature = json.load(handle).get(
                "dataset_signature",
                "",
            )

        return str(signature) or None
    except Exception:
        return None


def _new_model() -> RandomForestClassifier:
    return RandomForestClassifier(
        n_estimators=300,
        max_depth=12,
        class_weight="balanced_subsample",
        random_state=42,
        n_jobs=-1,
    )


def _walk_forward_probabilities(
    features: pd.DataFrame,
    labels: pd.Series,
) -> np.ndarray:
    """
    Generate time-ordered out-of-fold probabilities.

    These probabilities are used only to calibrate Alpha's threshold.
    The final model is fitted afterward on the complete labeled dataset.
    """
    probabilities = np.full(
        len(labels),
        np.nan,
        dtype=float,
    )

    splits = min(
        5,
        max(2, len(labels) // MIN_CLASS_COUNT),
    )

    if len(labels) < splits + 2:
        return probabilities

    splitter = TimeSeriesSplit(n_splits=splits)

    for train_index, test_index in splitter.split(features):
        train_labels = labels.iloc[train_index]

        if train_labels.nunique() < 2:
            continue

        fold_model = clone(_new_model())

        fold_model.fit(
            features.iloc[train_index],
            train_labels,
        )

        probabilities[test_index] = fold_model.predict_proba(
            features.iloc[test_index]
        )[:, 1]

    return probabilities


def _wilson_lower_bound(
    wins: int,
    total: int,
    z: float = 1.96,
) -> float:
    """
    Conservative confidence bound for the observed candidate hit rate.

    This prevents a tiny high-win-rate sample from overriding the threshold.
    """
    if total <= 0:
        return 0.0

    proportion = wins / total

    denominator = 1.0 + (z * z / total)

    center = proportion + (
        z * z / (2.0 * total)
    )

    margin = z * math.sqrt(
        (proportion * (1.0 - proportion) / total)
        + (z * z / (4.0 * total * total))
    )

    return max(
        0.0,
        (center - margin) / denominator,
    )


def _select_threshold(
    labels: pd.Series,
    probabilities: np.ndarray,
    current_threshold: float,
) -> Dict[str, Any]:
    """
    Select the threshold using only out-of-fold predictions.

    Candidate thresholds are ranked by:
    1. Wilson lower confidence bound of forward-label precision
    2. Raw forward-label precision
    3. Number of selected candidates
    """
    valid = ~np.isnan(probabilities)

    y = labels.to_numpy()[valid]
    p = probabilities[valid]

    if (
        len(y) < MIN_THRESHOLD_SUPPORT
        or len(np.unique(y)) < 2
    ):
        return {
            "threshold": current_threshold,
            "support": 0,
            "precision": None,
            "wilson_lower_bound": None,
            "calibrated": False,
        }

    candidates = []

    for threshold in np.round(
        np.arange(0.05, 0.96, 0.05),
        2,
    ):
        selected = p >= threshold
        support = int(selected.sum())

        if support < MIN_THRESHOLD_SUPPORT:
            continue

        wins = int(y[selected].sum())
        precision = wins / support

        candidates.append(
            {
                "threshold": float(threshold),
                "support": support,
                "precision": precision,
                "wilson_lower_bound": _wilson_lower_bound(
                    wins,
                    support,
                ),
                "calibrated": True,
            }
        )

    if not candidates:
        return {
            "threshold": current_threshold,
            "support": 0,
            "precision": None,
            "wilson_lower_bound": None,
            "calibrated": False,
        }

    return max(
        candidates,
        key=lambda item: (
            item["wilson_lower_bound"],
            item["precision"],
            item["support"],
        ),
    )


def _load_current_threshold() -> float:
    try:
        with CONFIG_PATH.open(
            "r",
            encoding="utf-8",
        ) as handle:
            config = json.load(handle)

        return float(
            config.get(
                "EDGE_SELECTION",
                {},
            ).get(
                "min_outlier_score",
                0.25,
            )
        )
    except Exception:
        return 0.25


def _update_config_threshold(threshold: float) -> None:
    try:
        with CONFIG_PATH.open(
            "r",
            encoding="utf-8",
        ) as handle:
            config = json.load(handle)

        config.setdefault(
            "EDGE_SELECTION",
            {},
        )["min_outlier_score"] = round(
            float(threshold),
            2,
        )

        _atomic_json_write(
            CONFIG_PATH,
            config,
        )

        logger.info(
            "🎯 Alpha threshold synchronized: %.2f",
            threshold,
        )

    except Exception as error:
        logger.error(
            "⚠️ Failed to update config threshold: %s",
            error,
        )


def _write_learning_report(report: Dict[str, Any]) -> None:
    try:
        _atomic_json_write(
            LEARNING_INSIGHTS_PATH,
            report,
        )
    except Exception as error:
        logger.warning(
            "⚠️ Failed to write learning report: %s",
            error,
        )


def run_master_calibration_cycle() -> None:
    logger.info("==================================================")
    logger.info("🧠 H00DY-OS: CANDIDATE-UNIVERSE ENTRY CALIBRATION")
    logger.info("==================================================")

    frame = _load_candidate_data()

    if frame.empty:
        logger.info(
            "⏳ No labeled candidate outcomes yet. "
            "Waiting for 180-second observations."
        )
        return

    total_candidates = len(frame)
    positives = int(frame[TARGET_COL].sum())
    negatives = total_candidates - positives
    base_rate = positives / total_candidates

    signature = _dataset_signature(frame)

    logger.info(
        "📊 Labeled candidates: %d | "
        "Positive entry labels: %d | "
        "Base rate: %.2f%%",
        total_candidates,
        positives,
        base_rate * 100.0,
    )

    report_base: Dict[str, Any] = {
        "timestamp": time.time(),
        "training_source": str(CANDIDATE_DATA_PATH),
        "target_label": TARGET_COL,
        "label_definition": (
            "peak_multiple_180s >= 1.50 and "
            "trough_multiple_180s >= 0.65"
        ),
        "total_candidates_analyzed": total_candidates,
        "positive_entry_labels": positives,
        "negative_entry_labels": negatives,
        "base_entry_edge_rate_pct": round(
            base_rate * 100.0,
            2,
        ),
        "feature_columns": FEATURE_COLS,
        "dataset_signature": signature,
    }

    if total_candidates < MIN_LABELED_CANDIDATES:
        report_base.update(
            {
                "training_status": "WAITING_FOR_SAMPLE",
                "minimum_labeled_candidates": (
                    MIN_LABELED_CANDIDATES
                ),
                "minimum_class_count": MIN_CLASS_COUNT,
            }
        )

        _write_learning_report(report_base)

        logger.info(
            "⏳ Waiting for sample: %d/%d labeled candidates.",
            total_candidates,
            MIN_LABELED_CANDIDATES,
        )

        return

    if min(positives, negatives) < MIN_CLASS_COUNT:
        report_base.update(
            {
                "training_status": "WAITING_FOR_BOTH_CLASSES",
                "minimum_class_count": MIN_CLASS_COUNT,
            }
        )

        _write_learning_report(report_base)

        logger.warning(
            "⚠️ Need at least %d positive and %d negative labels "
            "before training.",
            MIN_CLASS_COUNT,
            MIN_CLASS_COUNT,
        )

        return

    if (
        signature == _previous_signature()
        and MODEL_OUTPUT_PATH.exists()
    ):
        report_base.update(
            {
                "training_status": "UNCHANGED_DATASET",
            }
        )

        _write_learning_report(report_base)

        logger.info(
            "⏭️ No new labeled candidates since "
            "the previous calibration."
        )

        return

    features = frame[FEATURE_COLS].copy()
    labels = frame[TARGET_COL].copy()

    current_threshold = _load_current_threshold()

    oof_probabilities = _walk_forward_probabilities(
        features,
        labels,
    )

    threshold_result = _select_threshold(
        labels,
        oof_probabilities,
        current_threshold,
    )

    model = _new_model()

    model.fit(
        features,
        labels,
    )

    _atomic_model_write(model)

    feature_importance = {
        feature: round(
            float(importance),
            6,
        )
        for feature, importance in sorted(
            zip(
                FEATURE_COLS,
                model.feature_importances_,
            ),
            key=lambda pair: pair[1],
            reverse=True,
        )
    }

    if threshold_result["calibrated"]:
        _update_config_threshold(
            float(
                threshold_result["threshold"]
            )
        )
    else:
        logger.info(
            "⏳ Threshold unchanged at %.2f: "
            "insufficient out-of-fold support.",
            current_threshold,
        )

    report_base.update(
        {
            "training_status": "TRAINED",
            "model_path": str(MODEL_OUTPUT_PATH),
            "feature_rankings": feature_importance,
            "selected_threshold": (
                threshold_result["threshold"]
            ),
            "threshold_calibrated_from_oof": (
                threshold_result["calibrated"]
            ),
            "threshold_oof_support": (
                threshold_result["support"]
            ),
            "threshold_oof_precision": (
                round(
                    float(
                        threshold_result["precision"]
                    ),
                    4,
                )
                if threshold_result["precision"] is not None
                else None
            ),
            "threshold_oof_wilson_lower_bound": (
                round(
                    float(
                        threshold_result[
                            "wilson_lower_bound"
                        ]
                    ),
                    4,
                )
                if threshold_result[
                    "wilson_lower_bound"
                ] is not None
                else None
            ),
        }
    )

    _write_learning_report(report_base)

    logger.info(
        "🧠 Entry model saved: %s",
        MODEL_OUTPUT_PATH,
    )

    logger.info(
        "🎯 Active Alpha threshold: %.2f",
        threshold_result["threshold"],
    )

    logger.info(
        "📈 Feature importance: %s",
        feature_importance,
    )

    logger.info(
        "✅ CANDIDATE-UNIVERSE CALIBRATION COMPLETE."
    )


if __name__ == "__main__":
    while True:
        run_master_calibration_cycle()

        logger.info(
            "💤 Master calibrator sleeping for "
            "30 seconds before next cycle..."
        )

        time.sleep(30)