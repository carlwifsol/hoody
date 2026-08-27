"""Live Alpha inference engine for candidate-universe entry selection.

Scores every completed 32-second Pump.fun candidate with the currently trained
entry-edge model. CandidateObserver records all outcomes; this module does not
apply secondary admission, density, market-cap, wallet, or ratio vetoes.
"""

from __future__ import annotations

import csv
import json
import logging
import os
import time
from pathlib import Path
from typing import Any, Dict, Tuple

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier


logger = logging.getLogger("live_ml_listener")

PROJECT_ROOT = Path(__file__).resolve().parent
DATASET_PATH = PROJECT_ROOT / "pump_historical_data.csv"
RESEARCH_LOG_PATH = PROJECT_ROOT / "market_research_audit.csv"
MODEL_PATH = PROJECT_ROOT / "live_adapted_model.pkl"

FEATURE_COLS = [
    "buy_sol_total_30s",
    "wallet_to_buy_ratio_30s",
    "buy_sol_median_30s",
    "n_distinct_wallets_30s",
]


class LiveMLDecisionEngine:
    """Alpha's final entry-selection inference layer."""

    def __init__(
        self,
        dataset_path: str | Path = DATASET_PATH,
        config_path: str | Path = "config.json",
    ) -> None:
        self.dataset_path = Path(dataset_path)
        self.config_path = Path(config_path)
        self.model: RandomForestClassifier | None = None
        self.feature_cols = list(FEATURE_COLS)
        self.optimal_threshold = 0.25
        self.last_model_time = 0.0
        self.last_config_time = 0.0

        self._load_config()
        self._initialize_model()
        self._init_research_logger()

    def _load_config(self) -> None:
        if not self.config_path.exists():
            return

        try:
            with self.config_path.open("r", encoding="utf-8") as handle:
                config = json.load(handle)

            self.optimal_threshold = float(
                config.get("EDGE_SELECTION", {}).get(
                    "min_outlier_score",
                    self.optimal_threshold,
                )
            )
        except Exception as error:
            logger.warning("Could not load Alpha threshold: %s", error)

    def _load_model_from_disk(self) -> bool:
        if not MODEL_PATH.exists():
            return False

        try:
            model = joblib.load(MODEL_PATH)

            if not hasattr(model, "predict_proba"):
                raise TypeError(
                    "Loaded artifact does not support predict_proba"
                )

            self.model = model
            self.last_model_time = MODEL_PATH.stat().st_mtime

            if hasattr(model, "feature_names_in_"):
                self.feature_cols = list(model.feature_names_in_)

            logger.info(
                "🧠 Loaded Alpha entry model | Features: %s",
                self.feature_cols,
            )

            return True

        except Exception as error:
            logger.warning(
                "Could not load Alpha entry model: %s",
                error,
            )
            return False

    def _initialize_model(self) -> None:
        logger.info("=== Initializing Alpha Entry Decision Engine ===")

        if self._load_model_from_disk():
            return

        if not self.dataset_path.exists():
            logger.warning(
                "No live model or historical fallback dataset found. "
                "Alpha will wait for CandidateObserver calibration."
            )
            return

        try:
            frame = pd.read_csv(self.dataset_path)
        except Exception as error:
            logger.error(
                "Could not read historical fallback dataset: %s",
                error,
            )
            return

        if "peak_multiple_vs_seed" not in frame.columns:
            logger.error(
                "Historical fallback lacks peak_multiple_vs_seed; "
                "no fallback model trained."
            )
            return

        frame["target_outlier"] = (
            frame["peak_multiple_vs_seed"].fillna(1.0) >= 2.0
        ).astype(int)

        for column in self.feature_cols:
            if column not in frame.columns:
                frame[column] = 0.0

            frame[column] = pd.to_numeric(
                frame[column],
                errors="coerce",
            ).fillna(0.0)

        labels = frame["target_outlier"]

        if labels.nunique() < 2:
            logger.error(
                "Historical fallback has one class; "
                "no fallback model trained."
            )
            return

        self.model = RandomForestClassifier(
            n_estimators=300,
            max_depth=12,
            class_weight="balanced_subsample",
            random_state=42,
            n_jobs=-1,
        )

        self.model.fit(
            frame[self.feature_cols],
            labels,
        )

        logger.info(
            "🧠 Trained temporary historical fallback model."
        )

    def _init_research_logger(self) -> None:
        if RESEARCH_LOG_PATH.exists():
            return

        try:
            with RESEARCH_LOG_PATH.open(
                "w",
                newline="",
                encoding="utf-8",
            ) as handle:
                writer = csv.writer(handle)

                writer.writerow([
                    "timestamp",
                    "mint",
                    "market_cap_usd",
                    "buy_sol_total_30s",
                    "n_pump_fun_txs_post_grad",
                    "n_distinct_wallets_30s",
                    "ml_probability",
                    "alpha_selected",
                    "decision_reason",
                ])

        except Exception as error:
            logger.warning(
                "Could not create ML audit log: %s",
                error,
            )

    def _hot_reload(self) -> None:
        if MODEL_PATH.exists():
            model_time = MODEL_PATH.stat().st_mtime

            if model_time > self.last_model_time:
                if self._load_model_from_disk():
                    logger.info(
                        "🔄 [HOT RELOAD] Alpha loaded "
                        "new entry-model weights."
                    )

        if self.config_path.exists():
            config_time = self.config_path.stat().st_mtime

            if config_time > self.last_config_time:
                self._load_config()
                self.last_config_time = config_time

                logger.info(
                    "🔄 [HOT RELOAD] Alpha threshold "
                    "updated to %.2f",
                    self.optimal_threshold,
                )

    @staticmethod
    def _number(
        value: Any,
        default: float = 0.0,
    ) -> float:
        try:
            number = float(value)

            if np.isfinite(number):
                return number

            return default
        except (TypeError, ValueError):
            return default

    @staticmethod
    def _integer(
        value: Any,
        default: int = 0,
    ) -> int:
        try:
            return int(value)
        except (TypeError, ValueError):
            return default

    def _feature_frame(
        self,
        telemetry: Dict[str, Any],
    ) -> pd.DataFrame:
        normalized = {
            "buy_sol_total_30s": self._number(
                telemetry.get(
                    "buy_sol_total_30s",
                    telemetry.get("vol", 0.0),
                )
            ),
            "wallet_to_buy_ratio_30s": self._number(
                telemetry.get(
                    "wallet_to_buy_ratio_30s",
                    telemetry.get("ratio", 0.0),
                )
            ),
            "buy_sol_median_30s": self._number(
                telemetry.get(
                    "buy_sol_median_30s",
                    telemetry.get("median", 0.0),
                )
            ),
            "n_distinct_wallets_30s": self._integer(
                telemetry.get(
                    "n_distinct_wallets_30s",
                    telemetry.get("wallets", 0),
                )
            ),
        }

        frame = pd.DataFrame([normalized])

        for column in self.feature_cols:
            if column not in frame.columns:
                frame[column] = 0.0

            frame[column] = pd.to_numeric(
                frame[column],
                errors="coerce",
            ).fillna(0.0)

        return frame[self.feature_cols]

    def _positive_probability(
        self,
        feature_frame: pd.DataFrame,
    ) -> float:
        if self.model is None:
            return 0.0

        probabilities = self.model.predict_proba(
            feature_frame
        )[0]

        classes = list(
            getattr(
                self.model,
                "classes_",
                [],
            )
        )

        if 1 not in classes:
            return 0.0

        return float(
            probabilities[
                classes.index(1)
            ]
        )

    def log_research_event(
        self,
        telemetry: Dict[str, Any],
        probability: float,
        selected: bool,
        reason: str,
    ) -> None:
        try:
            with RESEARCH_LOG_PATH.open(
                "a",
                newline="",
                encoding="utf-8",
            ) as handle:
                writer = csv.writer(handle)

                writer.writerow([
                    time.time(),
                    telemetry.get("mint", "unknown_mint"),
                    self._number(
                        telemetry.get("market_cap_usd")
                    ),
                    self._number(
                        telemetry.get("buy_sol_total_30s")
                    ),
                    self._integer(
                        telemetry.get(
                            "n_pump_fun_txs_post_grad"
                        )
                    ),
                    self._integer(
                        telemetry.get(
                            "n_distinct_wallets_30s"
                        )
                    ),
                    probability,
                    selected,
                    reason,
                ])

        except Exception as error:
            logger.warning(
                "Could not append ML audit event: %s",
                error,
            )

    def evaluate(
        self,
        live_telemetry: Dict[str, Any],
    ) -> Tuple[float, bool, str]:
        """
        Score every completed candidate.

        Alpha probability compared with Alpha's calibrated threshold is the
        only selection cutoff in this module.
        """
        self._hot_reload()

        if self.model is None:
            reason = (
                "MODEL_UNAVAILABLE_"
                "WAITING_FOR_CANDIDATE_CALIBRATION"
            )

            self.log_research_event(
                live_telemetry,
                0.0,
                False,
                reason,
            )

            return 0.0, False, reason

        features = self._feature_frame(
            live_telemetry
        )

        probability = self._positive_probability(
            features
        )

        selected = (
            probability >= self.optimal_threshold
        )

        reason = (
            "APPROVED_BY_ALPHA_ENTRY_MODEL"
            if selected
            else "REJECTED_BY_ALPHA_ENTRY_PROBABILITY"
        )

        self.log_research_event(
            telemetry=live_telemetry,
            probability=probability,
            selected=selected,
            reason=reason,
        )

        return probability, selected, reason