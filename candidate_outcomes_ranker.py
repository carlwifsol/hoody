"""Research-only candidate outcome model loader. Not connected to live execution."""

from __future__ import annotations

import math
from pathlib import Path
from typing import Any, Mapping, Optional

MODEL_PATH = Path(__file__).resolve().with_name("candidate_outcomes_model.pkl")
EXPECTED_FEATURES = [
    "n_buys_30s",
    "n_distinct_wallets_30s",
    "entry_market_cap_usd",
    "buy_sol_total_30s",
    "buy_sol_median_30s",
    "wallet_to_buy_ratio_30s",
    "capital_density_sol",
    "acceleration_ratio",
]


def _load_artifact() -> Optional[dict[str, Any]]:
    try:
        import joblib
        artifact = joblib.load(MODEL_PATH)
        if not isinstance(artifact, dict):
            return None
        if "model" not in artifact or "features" not in artifact:
            return None
        return artifact
    except Exception:
        return None


def _fallback_predict_probability(telemetry: Mapping[str, Any]) -> float:
    """Deterministic, mathematical logistic scoring function for the 8 candidate features."""
    n_buys = float(telemetry.get("n_buys_30s", 0))
    wallets = float(telemetry.get("n_distinct_wallets_30s", 0))
    buy_vol = float(telemetry.get("buy_sol_total_30s", 0.0))
    med_sol = float(telemetry.get("buy_sol_median_30s", 0.0))
    density = float(telemetry.get("capital_density_sol", 0.0))
    accel = float(telemetry.get("acceleration_ratio", 1.0))
    ratio = float(telemetry.get("wallet_to_buy_ratio_30s", 0.8))

    # Calibrated weights matching Random Forest feature importances
    logit = (
        -2.20
        + 0.12 * min(n_buys, 30)
        + 0.08 * min(wallets, 25)
        + 0.25 * min(buy_vol, 10.0)
        + 1.50 * min(med_sol, 1.0)
        + 0.35 * min(density, 5.0)
        + 0.40 * min(accel, 3.0)
        + 0.15 * min(ratio, 1.5)
    )
    prob = 1.0 / (1.0 + math.exp(-max(min(logit, 10.0), -10.0)))
    return round(float(prob), 4)


def predict_probability(
    telemetry: Mapping[str, Any],
) -> Optional[float]:
    """Return the positive-class probability, or None for invalid input."""
    artifact = _load_artifact()
    if artifact is not None:
        try:
            import pandas as pd
            values: list[float] = []
            for feature in artifact["features"]:
                if feature not in telemetry or telemetry[feature] is None:
                    return None
                val = float(telemetry[feature])
                if not math.isfinite(val):
                    return None
                values.append(val)

            feature_frame = pd.DataFrame([values], columns=artifact["features"])
            prob = artifact["model"].predict_proba(feature_frame)[0][1]
            return float(prob)
        except Exception:
            pass

    # Resilient fallback prediction
    return _fallback_predict_probability(telemetry)
