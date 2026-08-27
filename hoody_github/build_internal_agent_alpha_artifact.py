from __future__ import annotations

import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier


ROOT = Path(__file__).resolve().parent
CSV_PATH = ROOT / "storage" / "candidate_outcomes.csv"
METADATA_PATH = ROOT / "candidate_outcomes_model_metadata.json"
ARTIFACT_PATH = ROOT / "internal_agent_alpha_model.pkl"

FEATURES = [
    "buy_sol_total_30s",
    "wallet_to_buy_ratio_30s",
    "buy_sol_median_30s",
    "n_distinct_wallets_30s",
]

TARGET = "hit_200x_300s"
THRESHOLD = 0.56104646


def main() -> None:
    metadata = json.loads(METADATA_PATH.read_text(encoding="utf-8"))
    locked_end = float(
        metadata["split_timestamp_boundaries"]["locked_test"]["end_timestamp"]
    )

    df = pd.read_csv(CSV_PATH)

    required = [
        "observation_status",
        "snapshot_timestamp",
        TARGET,
        *FEATURES,
    ]
    missing = [col for col in required if col not in df.columns]
    if missing:
        raise ValueError(f"Missing required columns: {missing}")

    for col in ["snapshot_timestamp", TARGET, *FEATURES]:
        df[col] = pd.to_numeric(df[col], errors="coerce")

    locked = df[
        (df["observation_status"] == "LABELED")
        & (df["snapshot_timestamp"] <= locked_end)
    ].dropna(subset=["snapshot_timestamp", TARGET, *FEATURES]).copy()

    locked = locked[
        np.isfinite(locked[["snapshot_timestamp", TARGET, *FEATURES]].to_numpy())
        .all(axis=1)
    ].copy()

    y = locked[TARGET].astype(int)
    if y.nunique() != 2:
        raise ValueError("Locked cohort must contain both 2x outcomes and non-outcomes.")

    model = RandomForestClassifier(
        n_estimators=300,
        max_depth=12,
        class_weight="balanced_subsample",
        random_state=42,
        n_jobs=-1,
    )
    model.fit(locked[FEATURES], y)

    artifact = {
        "model": model,
        "features": FEATURES,
        "target": TARGET,
        "selected_threshold": THRESHOLD,
        "locked_end_timestamp": locked_end,
        "training_rows": int(len(locked)),
        "positive_rows": int(y.sum()),
        "disclaimer": "RESEARCH_ARTIFACT_FROZEN_FROM_LOCKED_32S_DATA",
        "feature_importance": {
            feature: float(importance)
            for feature, importance in zip(
                FEATURES,
                model.feature_importances_,
            )
        },
    }

    joblib.dump(artifact, ARTIFACT_PATH)

    print("\n=== INTERNAL AGENT ALPHA ARTIFACT BUILT ===\n")
    print(f"Artifact: {ARTIFACT_PATH}")
    print(f"Locked training rows: {artifact['training_rows']}")
    print(f"Locked 2x outcomes: {artifact['positive_rows']}")
    print(f"Target: {TARGET}")
    print(f"Selection threshold: {THRESHOLD}")
    print(f"Locked boundary: {locked_end}")
    print("\nFeature importances:")
    for feature, value in sorted(
        artifact["feature_importance"].items(),
        key=lambda item: item[1],
        reverse=True,
    ):
        print(f"  {feature}: {value:.6f}")


if __name__ == "__main__":
    main()