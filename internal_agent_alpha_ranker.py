from __future__ import annotations

import math
from pathlib import Path
from typing import Any, Mapping, Optional

import joblib
import pandas as pd


ARTIFACT_PATH = Path(__file__).resolve().with_name(
    "internal_agent_alpha_model.pkl"
)


def _load_artifact() -> dict:
    artifact = joblib.load(ARTIFACT_PATH)

    required = {
        "model",
        "features",
        "target",
        "selected_threshold",
        "locked_end_timestamp",
    }
    missing = required - set(artifact)
    if missing:
        raise ValueError(
            f"Internal-agent artifact missing fields: {sorted(missing)}"
        )

    return artifact


def predict_internal_agent_probability(
    telemetry: Mapping[str, Any],
) -> Optional[float]:
    artifact = _load_artifact()
    values = []

    for feature in artifact["features"]:
        raw = telemetry.get(feature)

        if raw is None:
            return None

        try:
            value = float(raw)
        except (TypeError, ValueError):
            return None

        if not math.isfinite(value):
            return None

        values.append(value)

    frame = pd.DataFrame([values], columns=artifact["features"])
    return float(artifact["model"].predict_proba(frame)[0][1])


def score_internal_agent(
    telemetry: Mapping[str, Any],
) -> tuple[Optional[float], bool, Optional[float]]:
    artifact = _load_artifact()
    probability = predict_internal_agent_probability(telemetry)

    if probability is None:
        return None, False, float(artifact["selected_threshold"])

    threshold = float(artifact["selected_threshold"])
    return probability, probability >= threshold, threshold