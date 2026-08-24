"""Research-only candidate outcome model loader. Not connected to live execution."""

from __future__ import annotations

import math
from pathlib import Path
from typing import Any, Mapping, Optional

import joblib
import pandas as pd

MODEL_PATH = Path(__file__).resolve().with_name("candidate_outcomes_model.pkl")


def _load_artifact() -> dict[str, Any]:
    artifact = joblib.load(MODEL_PATH)
    if not isinstance(artifact, dict):
        raise ValueError("candidate_outcomes_model.pkl must contain a dictionary artifact.")
    if "model" not in artifact or "features" not in artifact:
        raise ValueError("Model artifact is missing required keys: model and features.")
    return artifact


def predict_probability(
    telemetry: Mapping[str, Any],
) -> Optional[float]:
    """Return the positive-class probability, or None for invalid input."""
    artifact = _load_artifact()
    values: list[float] = []

    for feature in artifact["features"]:
        if feature not in telemetry or telemetry[feature] is None:
            return None

        try:
            value = float(telemetry[feature])
        except (TypeError, ValueError):
            return None

        if not math.isfinite(value):
            return None

        values.append(value)

    feature_frame = pd.DataFrame(
        [values],
        columns=artifact["features"],
    )

    probability = artifact["model"].predict_proba(
        feature_frame
    )[0][1]

    return float(probability)