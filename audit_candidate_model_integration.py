import ast
import json
import math
from pathlib import Path

import joblib
import pandas as pd

PROJECT_ROOT = Path(__file__).resolve().parent

LIVE_MAIN = PROJECT_ROOT / "live_main.py"
RANKER = PROJECT_ROOT / "candidate_outcomes_ranker.py"
TRAINER = PROJECT_ROOT / "train_candidate_outcomes_ranker.py"
OFFLINE_SCORER = PROJECT_ROOT / "score_fresh_candidate_outcomes.py"

MODEL_PATH = PROJECT_ROOT / "candidate_outcomes_model.pkl"
METADATA_PATH = PROJECT_ROOT / "candidate_outcomes_model_metadata.json"
OUTCOMES_PATH = PROJECT_ROOT / "storage" / "candidate_outcomes.csv"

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

EXPECTED_THRESHOLD = 0.60


def check(name, passed, detail):
    status = "PASS" if passed else "FAIL"
    print(f"[{status}] {name}: {detail}")
    return passed


def parse_python(path):
    try:
        ast.parse(path.read_text(encoding="utf-8"))
        return True, "syntax valid"
    except SyntaxError as error:
        return (
            False,
            f"line {error.lineno}: {error.msg}",
        )


def main():
    print("\n=== HOODY CANDIDATE-MODEL INTEGRATION AUDIT ===\n")

    checks = []

    required_files = [
        LIVE_MAIN,
        RANKER,
        TRAINER,
        OFFLINE_SCORER,
        MODEL_PATH,
        METADATA_PATH,
        OUTCOMES_PATH,
    ]

    for path in required_files:
        checks.append(
            check(
                f"Required file: {path.name}",
                path.exists(),
                str(path),
            )
        )

    python_files = [
        LIVE_MAIN,
        RANKER,
        TRAINER,
        OFFLINE_SCORER,
    ]

    for path in python_files:
        if path.exists():
            passed, detail = parse_python(path)
            checks.append(
                check(
                    f"Syntax: {path.name}",
                    passed,
                    detail,
                )
            )

    if not all(path.exists() for path in [MODEL_PATH, METADATA_PATH]):
        print("\nAudit stopped: model artifact or metadata is missing.")
        return

    artifact = joblib.load(MODEL_PATH)
    metadata = json.loads(
        METADATA_PATH.read_text(encoding="utf-8")
    )

    artifact_features = artifact.get("features")
    artifact_threshold = artifact.get("selected_threshold")
    model = artifact.get("model")

    checks.append(
        check(
            "Model artifact has model",
            model is not None,
            str(type(model)),
        )
    )

    checks.append(
        check(
            "Artifact feature order",
            artifact_features == EXPECTED_FEATURES,
            str(artifact_features),
        )
    )

    checks.append(
        check(
            "Artifact threshold",
            artifact_threshold == EXPECTED_THRESHOLD,
            str(artifact_threshold),
        )
    )

    checks.append(
        check(
            "Metadata feature order",
            metadata.get("features") == EXPECTED_FEATURES,
            str(metadata.get("features")),
        )
    )

    checks.append(
        check(
            "Metadata target",
            metadata.get("target") == "hit_200x_300s",
            str(metadata.get("target")),
        )
    )

    checks.append(
        check(
            "Metadata chosen threshold",
            metadata.get("chosen_threshold") == EXPECTED_THRESHOLD,
            str(metadata.get("chosen_threshold")),
        )
    )

    checks.append(
        check(
            "Research-only disclaimer",
            metadata.get("disclaimer")
            == "RESEARCH_ONLY_NOT_CONNECTED_TO_LIVE_EXECUTION",
            str(metadata.get("disclaimer")),
        )
    )

    locked_end = (
        metadata.get("split_timestamp_boundaries", {})
        .get("locked_test", {})
        .get("end_timestamp")
    )

    checks.append(
        check(
            "Locked-test end timestamp",
            locked_end is not None
            and math.isfinite(float(locked_end)),
            str(locked_end),
        )
    )

    if OUTCOMES_PATH.exists():
        df = pd.read_csv(OUTCOMES_PATH, nrows=5)

        missing_features = [
            feature
            for feature in EXPECTED_FEATURES
            if feature not in df.columns
        ]

        checks.append(
            check(
                "Outcome CSV feature schema",
                not missing_features,
                (
                    "all required features present"
                    if not missing_features
                    else f"missing: {missing_features}"
                ),
            )
        )

        checks.append(
            check(
                "Outcome CSV target schema",
                "hit_200x_300s" in df.columns,
                "hit_200x_300s",
            )
        )

        checks.append(
            check(
                "Outcome CSV timestamp schema",
                "snapshot_timestamp" in df.columns,
                "snapshot_timestamp",
            )
        )

    if RANKER.exists():
        ranker_text = RANKER.read_text(encoding="utf-8")

        checks.append(
            check(
                "Ranker exposes predict_probability",
                "def predict_probability" in ranker_text,
                "candidate_outcomes_ranker.py",
            )
        )

        checks.append(
            check(
                "Ranker returns None for invalid input",
                "return None" in ranker_text,
                "candidate_outcomes_ranker.py",
            )
        )

    if LIVE_MAIN.exists():
        live_text = LIVE_MAIN.read_text(encoding="utf-8")

        checks.append(
            check(
                "Live import exists",
                (
                    "from candidate_outcomes_ranker "
                    "import predict_probability"
                ) in live_text,
                "predict_probability import",
            )
        )

        checks.append(
            check(
                "Live model scoring exists",
                "candidate_probability = predict_probability(telemetry)"
                in live_text,
                "candidate probability call",
            )
        )

        checks.append(
            check(
                "Live threshold is 0.60",
                "candidate_probability >= 0.60"
                in live_text,
                "candidate model threshold",
            )
        )

        checks.append(
            check(
                "Legacy 11/10/5000 selector removed",
                (
                    "n_buys >= 11"
                    not in live_text
                    and "n_wallets >= 10"
                    not in live_text
                ),
                "no prior deterministic selector condition",
            )
        )

        checks.append(
            check(
                "Alpha approval preserved",
                "alpha_approved=True" in live_text,
                "orchestrator approval handoff",
            )
        )

        checks.append(
            check(
                "Research-only route preserved",
                'telemetry.get("research_only") is True'
                in live_text,
                "post-graduation route",
            )
        )

    passed_count = sum(checks)
    total_count = len(checks)

    print("\n=== AUDIT RESULT ===\n")
    print(f"Passed: {passed_count}/{total_count}")

    if passed_count == total_count:
        print(
            "RESULT: PASS — syntax, artifact, feature schema, "
            "threshold, and model-selector integration are aligned."
        )
    else:
        print(
            "RESULT: FAIL — do not restart yet. Paste every FAIL line."
        )


if __name__ == "__main__":
    main()