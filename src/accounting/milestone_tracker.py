"""Persistent roadmap and milestone tracker for H00DY Alpha."""

from __future__ import annotations

import json
import logging
import os
import sqlite3
import time
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any, Dict, List, Optional

try:
    from PyQt6.QtCore import QPoint, QTimer, Qt, pyqtSignal, pyqtSlot, QObject
    from PyQt6.QtGui import QMouseEvent, QScreen
    from PyQt6.QtWidgets import QApplication, QLabel, QVBoxLayout, QWidget
    HAS_PYQT6 = True
except ImportError:
    HAS_PYQT6 = False
    class QWidget:  # type: ignore
        def __init__(self, *args, **kwargs): pass
        def show(self): pass
        def hide(self): pass
        def close(self): pass
        def resize(self, *args): pass
        def move(self, *args): pass
        def setStyleSheet(self, *args): pass
        def setAttribute(self, *args): pass
        def setWindowFlags(self, *args): pass
    class QObject:  # type: ignore
        def __init__(self, *args, **kwargs): pass
    class pyqtSignal:  # type: ignore
        def __init__(self, *args, **kwargs): pass
        def emit(self, *args, **kwargs): pass
        def connect(self, *args, **kwargs): pass
    def pyqtSlot(*args, **kwargs):  # type: ignore
        return lambda fn: fn
    class Qt:  # type: ignore
        class WindowType:
            WindowStaysOnTopHint = 0
            FramelessWindowHint = 0
            Tool = 0
        class WidgetAttribute:
            WA_ShowWithoutActivating = 0
            WA_TranslucentBackground = 0
    class QApplication:  # type: ignore
        @staticmethod
        def primaryScreen(): return None
    class QLabel:  # type: ignore
        def __init__(self, *args, **kwargs): pass
        def setStyleSheet(self, *args): pass
        def setWordWrap(self, *args): pass
    class QVBoxLayout:  # type: ignore
        def __init__(self, *args, **kwargs): pass
        def addWidget(self, *args): pass
        def setContentsMargins(self, *args): pass
        def setSpacing(self, *args): pass
    class QTimer:  # type: ignore
        @staticmethod
        def singleShot(*args): pass
    class QPoint:  # type: ignore
        def __init__(self, *args): pass
    class QMouseEvent:  # type: ignore
        pass
    class QScreen:  # type: ignore
        pass


logger = logging.getLogger("accounting.milestone_tracker")

PROJECT_ROOT = Path(__file__).resolve().parents[2]

ROADMAP_PATH = (
    PROJECT_ROOT / "storage" / "milestone_roadmap.json"
)

STATE_PATH = (
    PROJECT_ROOT / "storage" / "milestone_state.json"
)

PORTFOLIO_STATE_PATH = (
    PROJECT_ROOT / "storage" / "paper_portfolio_state.json"
)

CANDIDATE_DB_PATH = (
    PROJECT_ROOT / "storage" / "candidate_observations.db"
)

LEARNING_REPORT_PATH = (
    PROJECT_ROOT / "agent_learning_report.json"
)


class FloatingNotificationPopup(QWidget):
    """Non-blocking milestone notification controlled by the Qt main thread."""

    def __init__(
        self,
        title: str,
        description: str,
        duration_ms: int = 7000,
    ):
        super().__init__()

        self.setWindowFlags(
            Qt.WindowType.WindowStaysOnTopHint
            | Qt.WindowType.FramelessWindowHint
            | Qt.WindowType.Tool
        )

        self.setAttribute(
            Qt.WidgetAttribute.WA_ShowWithoutActivating,
            True,
        )

        self.setAttribute(
            Qt.WidgetAttribute.WA_TranslucentBackground,
            True,
        )

        self.resize(420, 120)

        layout = QVBoxLayout(self)
        layout.setContentsMargins(14, 12, 14, 12)
        layout.setSpacing(4)

        self.setStyleSheet(
            """
            QWidget {
                background-color: rgba(9, 13, 22, 0.96);
                border: 2px solid #00f0ff;
                border-radius: 10px;
            }
            """
        )

        title_label = QLabel(f">> {title.upper()} <<")
        title_label.setStyleSheet(
            "color: #00ffaa; font-family: Consolas; "
            "font-weight: bold; font-size: 11px; "
            "border: none; background: transparent;"
        )

        layout.addWidget(title_label)

        description_label = QLabel(description)
        description_label.setWordWrap(True)
        description_label.setStyleSheet(
            "color: #e0f7fc; font-family: Consolas; "
            "font-size: 10px; border: none; "
            "background: transparent;"
        )

        layout.addWidget(description_label)

        self.timer = QTimer(self)
        self.timer.setSingleShot(True)
        self.timer.timeout.connect(self.close)
        self.timer.start(duration_ms)

    def mousePressEvent(
        self,
        a0: Optional[QMouseEvent],
    ) -> None:
        self.close()


@dataclass
class GoalCompletion:
    goal_id: str
    phase_id: str
    name: str
    achieved_at: float
    metric_path: str
    observed_value: Any
    target: Any


class MilestoneTracker(QWidget):
    """
    Persistent, metric-driven roadmap tracker.

    This tracker observes and records system progress. It never alters:
    - Alpha probability
    - Entry selection
    - Position size
    - TP/SL logic
    - Wallet balances
    """

    signal_milestone_unlocked = pyqtSignal(dict)
    signal_roadmap_updated = pyqtSignal(dict)

    def __init__(
        self,
        is_simulation: bool = True,
        roadmap_path: Path | str = ROADMAP_PATH,
        state_path: Path | str = STATE_PATH,
    ) -> None:
        super().__init__()

        self.is_simulation = is_simulation
        self.roadmap_path = Path(roadmap_path)
        self.state_path = Path(state_path)

        self.active_popups: List[
            FloatingNotificationPopup
        ] = []

        self._last_evaluation_at = 0.0
        self._evaluation_interval_seconds = 2.0

        self.roadmap = self._load_json(
            self.roadmap_path,
            {},
        )

        self.state = self._load_json(
            self.state_path,
            {},
        )

        self._initialize_state()
        self._save_state()

    @staticmethod
    def _load_json(
        path: Path,
        default: Dict[str, Any],
    ) -> Dict[str, Any]:
        try:
            if path.exists():
                with path.open(
                    "r",
                    encoding="utf-8",
                ) as handle:
                    data = json.load(handle)

                return data if isinstance(data, dict) else default

        except Exception as error:
            logger.warning(
                "[ROADMAP] Could not read %s: %s",
                path,
                error,
            )

        return default

    def _save_state(self) -> None:
        self.state_path.parent.mkdir(
            parents=True,
            exist_ok=True,
        )

        self.state["updated_at"] = time.time()

        temporary_path = self.state_path.with_suffix(
            ".tmp"
        )

        with temporary_path.open(
            "w",
            encoding="utf-8",
        ) as handle:
            json.dump(
                self.state,
                handle,
                indent=4,
            )

        os.replace(
            temporary_path,
            self.state_path,
        )

    def _initialize_state(self) -> None:
        now = time.time()

        self.state.setdefault("version", 1)

        self.state.setdefault(
            "roadmap_version",
            self.roadmap.get("version", 1),
        )

        self.state.setdefault(
            "roadmap_name",
            self.roadmap.get(
                "roadmap_name",
                "H00DY Roadmap",
            ),
        )

        self.state.setdefault(
            "initialized_at",
            now,
        )

        self.state.setdefault(
            "active_phase_id",
            self.roadmap.get("active_phase_id"),
        )

        self.state.setdefault(
            "last_metrics_snapshot",
            {},
        )

        self.state.setdefault(
            "completed_goal_ids",
            [],
        )

        self.state.setdefault(
            "goal_states",
            {},
        )

        self.state.setdefault(
            "milestone_history",
            [],
        )

        self.state.setdefault(
            "last_reconciliation_status",
            "NEVER",
        )

        self.state.setdefault(
            "last_reconciliation_at",
            None,
        )

        self.state.setdefault(
            "notes",
            [],
        )

    @staticmethod
    def _read_portfolio_state() -> Dict[str, Any]:
        try:
            if PORTFOLIO_STATE_PATH.exists():
                with PORTFOLIO_STATE_PATH.open(
                    "r",
                    encoding="utf-8",
                ) as handle:
                    return json.load(handle)

        except Exception as error:
            logger.warning(
                "[ROADMAP] Portfolio state read failed: %s",
                error,
            )

        return {}

    @staticmethod
    def _read_calibrator_report() -> Dict[str, Any]:
        try:
            if LEARNING_REPORT_PATH.exists():
                with LEARNING_REPORT_PATH.open(
                    "r",
                    encoding="utf-8",
                ) as handle:
                    return json.load(handle)

        except Exception as error:
            logger.warning(
                "[ROADMAP] Learning report read failed: %s",
                error,
            )

        return {}

    @staticmethod
    def _candidate_metrics() -> Dict[str, Any]:
        defaults = {
            "status": "OFFLINE",
            "labeled_candidates": 0,
            "positive_labels": 0,
            "negative_labels": 0,
            "class_coverage": [],
            "selection_cohorts_ready": False,
        }

        if not CANDIDATE_DB_PATH.exists():
            return defaults

        try:
            connection = sqlite3.connect(
                CANDIDATE_DB_PATH
            )

            cursor = connection.cursor()

            row = cursor.execute(
                """
                SELECT
                    COUNT(*) AS labeled_candidates,
                    COALESCE(
                        SUM(entry_edge_label),
                        0
                    ) AS positive_labels,
                    COALESCE(
                        SUM(
                            CASE
                                WHEN entry_edge_label = 0
                                THEN 1
                                ELSE 0
                            END
                        ),
                        0
                    ) AS negative_labels,
                    COALESCE(
                        SUM(
                            CASE
                                WHEN alpha_selected = 1
                                THEN 1
                                ELSE 0
                            END
                        ),
                        0
                    ) AS selected_count,
                    COALESCE(
                        SUM(
                            CASE
                                WHEN alpha_selected = 0
                                THEN 1
                                ELSE 0
                            END
                        ),
                        0
                    ) AS rejected_count
                FROM candidate_observations
                WHERE observation_status = 'LABELED'
                """
            ).fetchone()

            connection.close()

            (
                labeled,
                positive,
                negative,
                selected,
                rejected,
            ) = row

            coverage = []

            if int(negative) > 0:
                coverage.append(0)

            if int(positive) > 0:
                coverage.append(1)

            return {
                "status": "ONLINE",
                "labeled_candidates": int(labeled),
                "positive_labels": int(positive),
                "negative_labels": int(negative),
                "class_coverage": coverage,
                "selection_cohorts_ready": bool(
                    selected > 0 and rejected > 0
                ),
            }

        except Exception as error:
            logger.warning(
                "[ROADMAP] Candidate DB read failed: %s",
                error,
            )

            return defaults

    def _build_metrics(
        self,
        payload: Dict[str, Any],
    ) -> Dict[str, Any]:
        portfolio = self._read_portfolio_state()

        calibrator = self._read_calibrator_report()

        candidate_observer = self._candidate_metrics()

        active_trades = payload.get(
            "active_trades",
            [],
        ) or []

        recovery = {
            "restored_positions": len(active_trades),
            "last_reconciliation_status": portfolio.get(
                "last_reconciliation_status",
                "NEVER",
            ),
            "last_reconciliation_at": portfolio.get(
                "last_reconciliation_at"
            ),
        }

        return {
            "portfolio_state": {
                "exists": PORTFOLIO_STATE_PATH.exists(),
                "liquid_balance_sol": portfolio.get(
                    "liquid_balance_sol",
                    0.0,
                ),
                "realized_pnl_sol": portfolio.get(
                    "realized_pnl_sol",
                    0.0,
                ),
                "closed_trade_count": portfolio.get(
                    "closed_trade_count",
                    0,
                ),
            },
            "recovery": recovery,
            "candidate_observer": candidate_observer,
            "calibrator": {
                "training_status": calibrator.get(
                    "training_status",
                    "OFFLINE",
                ),
                "threshold_oof_support": calibrator.get(
                    "threshold_oof_support",
                    0,
                ),
                "threshold_calibrated_from_oof": calibrator.get(
                    "threshold_calibrated_from_oof",
                    False,
                ),
                "selected_threshold": calibrator.get(
                    "selected_threshold"
                ),
            },
        }

    @staticmethod
    def _resolve_path(
        payload: Dict[str, Any],
        path: str,
    ) -> Any:
        current: Any = payload

        for segment in path.split("."):
            if not isinstance(current, dict):
                return None

            current = current.get(segment)

        return current

    @staticmethod
    def _goal_met(
        observed: Any,
        operator: str,
        target: Any,
    ) -> bool:
        try:
            if operator == "equals":
                return observed == target

            if operator == "greater_than_or_equal":
                return float(observed) >= float(target)

            if operator == "in":
                return observed in target

            if operator == "contains_all":
                return set(target).issubset(
                    set(observed or [])
                )

        except (TypeError, ValueError):
            return False

        return False

    def _active_phase(self) -> Optional[Dict[str, Any]]:
        active_id = self.state.get("active_phase_id")

        for phase in self.roadmap.get("phases", []):
            if phase.get("id") == active_id:
                return phase

        return None

    def _advance_phase_if_complete(self) -> None:
        phases = self.roadmap.get("phases", [])

        active_phase = self._active_phase()

        if not active_phase:
            return

        goal_ids = [
            goal.get("id")
            for goal in active_phase.get("goals", [])
        ]

        completed = set(
            self.state.get(
                "completed_goal_ids",
                [],
            )
        )

        if not goal_ids or not set(goal_ids).issubset(
            completed
        ):
            return

        active_index = next(
            (
                index
                for index, phase in enumerate(phases)
                if phase.get("id") == active_phase.get("id")
            ),
            -1,
        )

        if (
            active_index < 0
            or active_index + 1 >= len(phases)
        ):
            return

        next_phase = phases[active_index + 1]

        self.state["active_phase_id"] = next_phase.get(
            "id"
        )

        logger.info(
            "[ROADMAP] Advanced to phase: %s",
            next_phase.get("name"),
        )

    def _complete_goal(
        self,
        phase: Dict[str, Any],
        goal: Dict[str, Any],
        observed: Any,
    ) -> None:
        goal_id = str(goal.get("id"))

        if goal_id in self.state["completed_goal_ids"]:
            return

        completion = GoalCompletion(
            goal_id=goal_id,
            phase_id=str(phase.get("id")),
            name=str(goal.get("name", goal_id)),
            achieved_at=time.time(),
            metric_path=str(goal.get("metric_path")),
            observed_value=observed,
            target=goal.get("target"),
        )

        self.state["completed_goal_ids"].append(
            goal_id
        )

        self.state["goal_states"][goal_id] = {
            "status": "COMPLETED",
            "achieved_at": completion.achieved_at,
            "observed_value": completion.observed_value,
        }

        self.state["milestone_history"].append(
            asdict(completion)
        )

        logger.info(
            "🏆 [ROADMAP] Goal completed: %s",
            completion.name,
        )

        self.render_popup_notification(
            f"Goal Completed: {completion.name}",
            (
                f"Observed {completion.metric_path} = "
                f"{completion.observed_value}"
            ),
        )

        self.signal_milestone_unlocked.emit(
            asdict(completion)
        )

    def evaluate(
        self,
        payload: Dict[str, Any],
    ) -> None:
        metrics = self._build_metrics(payload)

        phase = self._active_phase()

        if phase is None:
            return

        completed = set(
            self.state.get(
                "completed_goal_ids",
                [],
            )
        )

        for goal in phase.get("goals", []):
            goal_id = str(goal.get("id"))

            if goal_id in completed:
                continue

            metric_path = str(
                goal.get(
                    "metric_path",
                    "",
                )
            )

            observed = self._resolve_path(
                metrics,
                metric_path,
            )

            if self._goal_met(
                observed,
                str(goal.get("operator")),
                goal.get("target"),
            ):
                self._complete_goal(
                    phase,
                    goal,
                    observed,
                )

                completed.add(goal_id)

        self._advance_phase_if_complete()

        self.state["last_metrics_snapshot"] = metrics

        self.state["last_reconciliation_status"] = (
            metrics["recovery"][
                "last_reconciliation_status"
            ]
        )

        self.state["last_reconciliation_at"] = (
            metrics["recovery"][
                "last_reconciliation_at"
            ]
        )

        self._save_state()

        self.signal_roadmap_updated.emit(
            self.get_roadmap_snapshot()
        )

    @pyqtSlot(dict)
    def process_state_update(
        self,
        payload: Dict[str, Any],
    ) -> None:
        if not payload:
            return

        now = time.time()

        if (
            now - self._last_evaluation_at
            < self._evaluation_interval_seconds
        ):
            return

        self._last_evaluation_at = now

        self.evaluate(payload)

    def get_roadmap_snapshot(self) -> Dict[str, Any]:
        phase = self._active_phase() or {}

        completed = set(
            self.state.get(
                "completed_goal_ids",
                [],
            )
        )

        goals = []

        for goal in phase.get("goals", []):
            goal_id = str(goal.get("id"))

            goals.append(
                {
                    "id": goal_id,
                    "name": goal.get("name"),
                    "status": (
                        "COMPLETED"
                        if goal_id in completed
                        else "ACTIVE"
                    ),
                    "metric_path": goal.get(
                        "metric_path"
                    ),
                    "target": goal.get("target"),
                }
            )

        return {
            "active_phase_id": phase.get("id"),
            "active_phase_name": phase.get("name"),
            "goals": goals,
            "completed_goal_ids": list(completed),
            "last_metrics_snapshot": self.state.get(
                "last_metrics_snapshot",
                {},
            ),
        }

    def render_popup_notification(
        self,
        title: str,
        description: str,
    ) -> None:
        popup = FloatingNotificationPopup(
            title,
            description,
        )

        self.active_popups = [
            popup
            for popup in self.active_popups
            if popup.isVisible()
        ]

        primary_screen: Optional[QScreen] = (
            QApplication.primaryScreen()
        )

        if primary_screen is None:
            popup.move(QPoint(30, 30))

        else:
            geometry = primary_screen.geometry()

            popup.move(
                QPoint(
                    geometry.width() - popup.width() - 30,
                    40 + len(self.active_popups) * 125,
                )
            )

        popup.show()

        self.active_popups.append(popup)