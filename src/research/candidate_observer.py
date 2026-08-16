"""Forward-path observer for Pump.fun 32-second candidate snapshots."""

from __future__ import annotations

import csv
import json
import logging
import math
import sqlite3
import threading
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, Mapping, Optional, Sequence


logger = logging.getLogger("candidate_observer")


PROJECT_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_DB_PATH = PROJECT_ROOT / "storage" / "candidate_observations.db"
DEFAULT_EXPORT_PATH = PROJECT_ROOT / "storage" / "candidate_outcomes.csv"


FEATURE_COLUMNS = (
    "buy_sol_total_30s",
    "wallet_to_buy_ratio_30s",
    "buy_sol_median_30s",
    "n_distinct_wallets_30s",
    "capital_density_sol",
    "n_buys_30s",
    "buy_sol_avg_30s",
    "acceleration_ratio",
    "wallet_dispersion",
)


@dataclass(frozen=True)
class ObservationConfig:
    horizon_seconds: float = 300.0
    checkpoints_seconds: tuple[float, ...] = (
        30.0,
        60.0,
        120.0,
        180.0,
        300.0,
    )
    target_multiple: float = 1.50
    minimum_trough_multiple: float = 0.65


@dataclass
class PendingObservation:
    mint: str
    snapshot_timestamp: float
    entry_price: float
    expires_at: float


class CandidateObserver:
    """
    Stores all 32-second decision snapshots and labels their future price paths.

    This class is observation-only. It never filters, opens, closes, or alters
    trades. The stream owns tracker retention and calls finalize_due while the
    relevant TokenMomentumTracker instances remain available.
    """

    def __init__(
        self,
        db_path: Path | str = DEFAULT_DB_PATH,
        export_path: Path | str = DEFAULT_EXPORT_PATH,
        config: ObservationConfig = ObservationConfig(),
    ) -> None:
        self.db_path = Path(db_path)
        self.export_path = Path(export_path)
        self.config = config
        self._pending: Dict[str, PendingObservation] = {}
        self._lock = threading.RLock()

        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_database()
        self._restore_pending()

    def _connect(self) -> sqlite3.Connection:
        connection = sqlite3.connect(self.db_path)
        connection.row_factory = sqlite3.Row
        return connection

    def _init_database(self) -> None:
        with self._connect() as connection:
            connection.execute(
                """
                CREATE TABLE IF NOT EXISTS candidate_observations (
                    mint TEXT PRIMARY KEY,
                    snapshot_timestamp REAL NOT NULL,
                    labeled_timestamp REAL,
                    observation_status TEXT NOT NULL,

                    entry_price REAL NOT NULL,
                    entry_market_cap_usd REAL,

                    ml_probability REAL,
                    candidate_model_probability REAL,
                    candidate_model_selected INTEGER,
                    alpha_selected INTEGER NOT NULL,
                    position_opened INTEGER NOT NULL,
                    decision_reason TEXT,

                    buy_sol_total_30s REAL,
                    wallet_to_buy_ratio_30s REAL,
                    buy_sol_median_30s REAL,
                    n_distinct_wallets_30s INTEGER,
                    capital_density_sol REAL,
                    n_buys_30s INTEGER,
                    buy_sol_avg_30s REAL,
                    acceleration_ratio REAL,
                    wallet_dispersion REAL,

                    price_30s REAL,
                    price_60s REAL,
                    price_120s REAL,
                    price_180s REAL,
                    price_300s REAL,

                    peak_price_180s REAL,
                    trough_price_180s REAL,
                    peak_multiple_180s REAL,
                    trough_multiple_180s REAL,

                    hit_125x_180s INTEGER,
                    hit_150x_180s INTEGER,
                    hit_200x_180s INTEGER,

                    peak_price_300s REAL,
                    trough_price_300s REAL,
                    peak_multiple_300s REAL,
                    trough_multiple_300s REAL,

                    hit_125x_300s INTEGER,
                    hit_150x_300s INTEGER,
                    hit_200x_300s INTEGER,

                    entry_edge_label INTEGER,

                    raw_telemetry_json TEXT,
                    raw_decision_json TEXT
                )
                """
            )

            existing_columns = {
                row["name"]
                for row in connection.execute(
                    "PRAGMA table_info(candidate_observations)"
                ).fetchall()
            }

            required_columns = {
                "candidate_model_probability": "REAL",
                "candidate_model_selected": "INTEGER",
                "price_300s": "REAL",
                "peak_price_300s": "REAL",
                "trough_price_300s": "REAL",
                "peak_multiple_300s": "REAL",
                "trough_multiple_300s": "REAL",
                "hit_125x_300s": "INTEGER",
                "hit_150x_300s": "INTEGER",
                "hit_200x_300s": "INTEGER",
            }

            for column, column_type in required_columns.items():
                if column not in existing_columns:
                    connection.execute(
                        f"""
                        ALTER TABLE candidate_observations
                        ADD COLUMN {column} {column_type}
                        """
                    )

            connection.execute(
                """
                CREATE INDEX IF NOT EXISTS idx_candidate_status_timestamp
                ON candidate_observations (
                    observation_status,
                    snapshot_timestamp
                )
                """
            )

    def _restore_pending(self) -> None:
        now = time.time()

        with self._connect() as connection:
            rows = connection.execute(
                """
                SELECT mint, snapshot_timestamp, entry_price
                FROM candidate_observations
                WHERE observation_status = 'PENDING'
                """
            ).fetchall()

        for row in rows:
            snapshot_timestamp = float(row["snapshot_timestamp"])
            expires_at = snapshot_timestamp + self.config.horizon_seconds

            if expires_at > now:
                mint = str(row["mint"])

                self._pending[mint] = PendingObservation(
                    mint=mint,
                    snapshot_timestamp=snapshot_timestamp,
                    entry_price=float(row["entry_price"]),
                    expires_at=expires_at,
                )

    @staticmethod
    def _number(value: Any, default: float = 0.0) -> float:
        try:
            number = float(value)

            if math.isfinite(number):
                return number

            return default
        except (TypeError, ValueError):
            return default

    @staticmethod
    def _integer(value: Any, default: int = 0) -> int:
        try:
            return int(value)
        except (TypeError, ValueError):
            return default

    @staticmethod
    def _json(value: Mapping[str, Any]) -> str:
        return json.dumps(
            value,
            separators=(",", ":"),
            default=str,
        )

    def register_candidate(
        self,
        telemetry: Mapping[str, Any],
        decision: Mapping[str, Any],
        snapshot_timestamp: Optional[float] = None,
    ) -> bool:
        """
        Persist one completed 32-second candidate snapshot.

        Required telemetry:
        - mint
        - current_price

        Required decision fields:
        - ml_probability
        - alpha_selected
        - position_opened
        - decision_reason
        """
        mint = str(telemetry.get("mint", "")).strip()
        entry_price = self._number(telemetry.get("current_price"))

        if not mint or entry_price <= 0.0:
            logger.warning(
                "[OBSERVER_SKIP] Missing mint or non-positive entry price"
            )
            return False

        observed_at = float(snapshot_timestamp or time.time())

        pending = PendingObservation(
            mint=mint,
            snapshot_timestamp=observed_at,
            entry_price=entry_price,
            expires_at=observed_at + self.config.horizon_seconds,
        )

        row = {
            "mint": mint,
            "snapshot_timestamp": observed_at,
            "observation_status": "PENDING",

            "entry_price": entry_price,
            "entry_market_cap_usd": self._number(
                telemetry.get("market_cap_usd")
            ),

            "ml_probability": self._number(
                decision.get("ml_probability")
            ),
            "candidate_model_probability": (
                self._number(
                    decision.get("candidate_model_probability")
                )
                if decision.get("candidate_model_probability") is not None
                else None
            ),
            "candidate_model_selected": int(
                bool(decision.get("candidate_model_selected", False))
            ),
            "alpha_selected": int(
                bool(decision.get("alpha_selected", False))
            ),
            "position_opened": int(
                bool(decision.get("position_opened", False))
            ),
            "decision_reason": str(
                decision.get("decision_reason", "")
            ),

            "buy_sol_total_30s": self._number(
                telemetry.get("buy_sol_total_30s")
            ),
            "wallet_to_buy_ratio_30s": self._number(
                telemetry.get("wallet_to_buy_ratio_30s")
            ),
            "buy_sol_median_30s": self._number(
                telemetry.get("buy_sol_median_30s")
            ),
            "n_distinct_wallets_30s": self._integer(
                telemetry.get("n_distinct_wallets_30s")
            ),
            "capital_density_sol": self._number(
                telemetry.get("capital_density_sol")
            ),
            "n_buys_30s": self._integer(
                telemetry.get("n_buys_30s")
            ),
            "buy_sol_avg_30s": self._number(
                telemetry.get("buy_sol_avg_30s")
            ),
            "acceleration_ratio": self._number(
                telemetry.get("acceleration_ratio")
            ),
            "wallet_dispersion": self._number(
                telemetry.get("wallet_dispersion")
            ),

            "raw_telemetry_json": self._json(dict(telemetry)),
            "raw_decision_json": self._json(dict(decision)),
        }

        with self._lock, self._connect() as connection:
            existing = connection.execute(
                """
                SELECT observation_status
                FROM candidate_observations
                WHERE mint = ?
                """,
                (mint,),
            ).fetchone()

            if existing is not None:
                logger.debug(
                    "[OBSERVER_DUPLICATE] %s already observed",
                    mint[:12],
                )
                return False

            columns = ", ".join(row.keys())
            placeholders = ", ".join("?" for _ in row)

            connection.execute(
                f"""
                INSERT INTO candidate_observations
                ({columns})
                VALUES ({placeholders})
                """,
                tuple(row.values()),
            )

            self._pending[mint] = pending

        logger.info(
            "[OBSERVER_START] Mint: %s... | Alpha: %s | "
            "Prob: %.4f | Horizon: %.0fs",
            mint[:12],
            bool(decision.get("alpha_selected", False)),
            row["ml_probability"],
            self.config.horizon_seconds,
        )

        return True

    def pending_mints(self) -> set[str]:
        with self._lock:
            return set(self._pending)

    def next_expiry(self, mint: str) -> Optional[float]:
        with self._lock:
            pending = self._pending.get(mint)

            if pending is None:
                return None

            return pending.expires_at

    @staticmethod
    def _tracker_points(tracker: Any) -> list[tuple[float, float]]:
        timestamps = list(getattr(tracker, "timestamps", []))
        prices = list(getattr(tracker, "prices", []))

        points: list[tuple[float, float]] = []

        for timestamp, price in zip(timestamps, prices):
            try:
                ts = float(timestamp)
                px = float(price)
            except (TypeError, ValueError):
                continue

            if math.isfinite(ts) and math.isfinite(px) and px > 0.0:
                points.append((ts, px))

        return sorted(points, key=lambda item: item[0])

    @staticmethod
    def _price_at_or_before(
        points: Sequence[tuple[float, float]],
        target_timestamp: float,
        fallback: float,
    ) -> float:
        price = fallback

        for timestamp, value in points:
            if timestamp > target_timestamp:
                break

            price = value

        return price

    def _label_values(
        self,
        pending: PendingObservation,
        tracker: Any,
    ) -> Dict[str, Any]:
        all_points = [
            (timestamp, price)
            for timestamp, price in self._tracker_points(tracker)
            if (
                pending.snapshot_timestamp
                <= timestamp
                <= pending.expires_at
            )
        ]

        points_180s = [
            (timestamp, price)
            for timestamp, price in all_points
            if timestamp <= pending.snapshot_timestamp + 180.0
        ]

        path_prices_180s = [pending.entry_price]
        path_prices_180s.extend(
            price for _, price in points_180s
        )

        path_prices_300s = [pending.entry_price]
        path_prices_300s.extend(
            price for _, price in all_points
        )

        peak_price_180s = max(path_prices_180s)
        trough_price_180s = min(path_prices_180s)
        peak_multiple_180s = (
            peak_price_180s / pending.entry_price
        )
        trough_multiple_180s = (
            trough_price_180s / pending.entry_price
        )

        peak_price_300s = max(path_prices_300s)
        trough_price_300s = min(path_prices_300s)
        peak_multiple_300s = (
            peak_price_300s / pending.entry_price
        )
        trough_multiple_300s = (
            trough_price_300s / pending.entry_price
        )

        labels: Dict[str, Any] = {
            "labeled_timestamp": time.time(),
            "observation_status": "LABELED",

            "peak_price_180s": peak_price_180s,
            "trough_price_180s": trough_price_180s,
            "peak_multiple_180s": peak_multiple_180s,
            "trough_multiple_180s": trough_multiple_180s,
            "hit_125x_180s": int(peak_multiple_180s >= 1.25),
            "hit_150x_180s": int(peak_multiple_180s >= 1.50),
            "hit_200x_180s": int(peak_multiple_180s >= 2.00),

            "peak_price_300s": peak_price_300s,
            "trough_price_300s": trough_price_300s,
            "peak_multiple_300s": peak_multiple_300s,
            "trough_multiple_300s": trough_multiple_300s,
            "hit_125x_300s": int(peak_multiple_300s >= 1.25),
            "hit_150x_300s": int(peak_multiple_300s >= 1.50),
            "hit_200x_300s": int(peak_multiple_300s >= 2.00),

            "entry_edge_label": int(
                peak_multiple_180s >= self.config.target_multiple
                and trough_multiple_180s
                >= self.config.minimum_trough_multiple
            ),
        }

        for checkpoint in self.config.checkpoints_seconds:
            checkpoint_key = f"price_{int(checkpoint)}s"

            labels[checkpoint_key] = self._price_at_or_before(
                points=all_points,
                target_timestamp=(
                    pending.snapshot_timestamp + checkpoint
                ),
                fallback=pending.entry_price,
            )

        return labels

    def finalize_due(
        self,
        trackers: Mapping[str, Any],
        now: Optional[float] = None,
    ) -> list[str]:
        """
        Label all candidates whose observation horizon has elapsed.

        The caller must pass the stream's momentum registry:

            observer.finalize_due(stream.momentum_registry)
        """
        current_time = float(now or time.time())

        with self._lock:
            due = [
                pending
                for pending in self._pending.values()
                if current_time >= pending.expires_at
            ]

        completed: list[str] = []

        for pending in due:
            tracker = trackers.get(pending.mint)

            if tracker is None:
                self._mark_unavailable(pending.mint)
                completed.append(pending.mint)
                continue

            labels = self._label_values(
                pending=pending,
                tracker=tracker,
            )

            assignments = ", ".join(
                f"{column} = ?"
                for column in labels
            )

            with self._lock, self._connect() as connection:
                connection.execute(
                    f"""
                    UPDATE candidate_observations
                    SET {assignments}
                    WHERE mint = ?
                    """,
                    tuple(labels.values()) + (pending.mint,),
                )

                self._pending.pop(pending.mint, None)

            completed.append(pending.mint)

            logger.info(
                "[OBSERVER_LABEL] Mint: %s... | "
                "Peak180: %.3fx | Peak300: %.3fx | "
                "2x180: %s | 2x300: %s | Edge180: %s",
                pending.mint[:12],
                labels["peak_multiple_180s"],
                labels["peak_multiple_300s"],
                labels["hit_200x_180s"],
                labels["hit_200x_300s"],
                labels["entry_edge_label"],
            )

        return completed

    def _mark_unavailable(self, mint: str) -> None:
        with self._lock, self._connect() as connection:
            connection.execute(
                """
                UPDATE candidate_observations
                SET observation_status = 'UNAVAILABLE',
                    labeled_timestamp = ?
                WHERE mint = ?
                """,
                (time.time(), mint),
            )

            self._pending.pop(mint, None)

        logger.warning(
            "[OBSERVER_UNAVAILABLE] Tracker missing for %s...",
            mint[:12],
        )

    def export_labeled_csv(
        self,
        output_path: Path | str | None = None,
    ) -> Path:
        """
        Export fully labeled candidate rows for the master calibrator
        and offline entry-selection analysis.
        """
        destination = Path(output_path or self.export_path)
        destination.parent.mkdir(parents=True, exist_ok=True)

        with self._connect() as connection:
            rows = connection.execute(
                """
                SELECT *
                FROM candidate_observations
                WHERE observation_status = 'LABELED'
                ORDER BY snapshot_timestamp
                """
            ).fetchall()

        fieldnames = (
            list(rows[0].keys())
            if rows
            else self._fieldnames()
        )

        with destination.open(
            "w",
            newline="",
            encoding="utf-8",
        ) as handle:
            writer = csv.DictWriter(
                handle,
                fieldnames=fieldnames,
            )

            writer.writeheader()

            for row in rows:
                writer.writerow(dict(row))

        logger.info(
            "[OBSERVER_EXPORT] Exported %d labeled candidates to %s",
            len(rows),
            destination,
        )

        return destination

    @staticmethod
    def _fieldnames() -> list[str]:
        return [
            "mint",
            "snapshot_timestamp",
            "labeled_timestamp",
            "observation_status",

            "entry_price",
            "entry_market_cap_usd",

            "ml_probability",
            "candidate_model_probability",
            "candidate_model_selected",
            "alpha_selected",
            "position_opened",
            "decision_reason",

            *FEATURE_COLUMNS,

            "price_30s",
            "price_60s",
            "price_120s",
            "price_180s",
            "price_300s",

            "peak_price_180s",
            "trough_price_180s",
            "peak_multiple_180s",
            "trough_multiple_180s",

            "hit_125x_180s",
            "hit_150x_180s",
            "hit_200x_180s",

            "peak_price_300s",
            "trough_price_300s",
            "peak_multiple_300s",
            "trough_multiple_300s",

            "hit_125x_300s",
            "hit_150x_300s",
            "hit_200x_300s",

            "entry_edge_label",

            "raw_telemetry_json",
            "raw_decision_json",
        ]