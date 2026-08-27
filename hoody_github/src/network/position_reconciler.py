"""Restart reconciliation for persisted open Pump.fun positions.

The reconciler replays chronological historical price events through the existing
MainEngine.on_price_tick path. It intentionally does not duplicate TP/SL logic;
PositionTracker remains the sole position-state authority.
"""

from __future__ import annotations

import json
import logging
import time
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import (
    Any,
    Callable,
    Dict,
    Iterable,
    List,
    Optional,
    Protocol,
    Sequence,
)

from src.accounting.portfolio_state_store import PortfolioStateStore


logger = logging.getLogger("position_reconciler")

PROJECT_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_AUDIT_PATH = (
    PROJECT_ROOT / "storage" / "reconciliation_history.jsonl"
)


@dataclass(frozen=True)
class HistoricalPriceEvent:
    timestamp: float
    mint: str
    price: float
    virtual_sol_reserves: float = 30.0
    source: str = "UNKNOWN"


class HistoricalPriceProvider(Protocol):
    """
    Adapter contract for Helius/Pump.fun historical event retrieval.

    A provider implementation will be connected later after we inspect the
    available Helius RPC data source and determine the exact replay format.
    """

    def fetch_price_events(
        self,
        mints: Sequence[str],
        since_timestamp: float,
    ) -> Iterable[HistoricalPriceEvent]:
        ...


@dataclass
class ReconciliationReport:
    started_at: float
    completed_at: float = 0.0
    restored_positions: int = 0
    fetched_events: int = 0
    replayed_events: int = 0
    closed_positions: int = 0
    rung_events: int = 0
    errors: List[str] = field(default_factory=list)
    status: str = "PENDING"


class PositionReconciler:
    """
    Replays missed price history before restored positions resume live streaming.

    MainEngine.on_price_tick() remains the only route that determines TP, SL,
    stale exit, wallet adjustment, and position closure.
    """

    def __init__(
        self,
        provider: HistoricalPriceProvider,
        portfolio_store: PortfolioStateStore,
        audit_path: Path | str = DEFAULT_AUDIT_PATH,
    ) -> None:
        self.provider = provider
        self.portfolio_store = portfolio_store
        self.audit_path = Path(audit_path)

        self.audit_path.parent.mkdir(
            parents=True,
            exist_ok=True,
        )

    def reconcile(
        self,
        engine: Any,
        since_timestamp: Optional[float],
        event_callback: Optional[
            Callable[[Dict[str, Any]], None]
        ] = None,
    ) -> ReconciliationReport:
        """
        Replay missed historical price events through MainEngine.on_price_tick().

        If the process was offline while a token crossed TP or SL levels, the
        chronological replay lets the existing PositionTracker apply those
        transitions in order before the live WebSocket stream begins.
        """
        report = ReconciliationReport(
            started_at=time.time()
        )

        positions = getattr(
            engine.position_tracker,
            "positions",
            {},
        )

        report.restored_positions = len(positions)

        if not positions:
            report.status = "NO_OPEN_POSITIONS"
            report.completed_at = time.time()

            self.portfolio_store.mark_reconciled(
                engine.wallet_tracker,
                report.status,
            )

            self._append_audit(report)

            return report

        if since_timestamp is None:
            report.status = "NO_SHUTDOWN_TIMESTAMP"
            report.completed_at = time.time()

            self.portfolio_store.mark_reconciled(
                engine.wallet_tracker,
                report.status,
            )

            self._append_audit(report)

            return report

        mints = list(positions.keys())

        try:
            events = list(
                self.provider.fetch_price_events(
                    mints,
                    since_timestamp,
                )
            )
        except Exception as error:
            report.errors.append(str(error))
            report.status = "HISTORY_FETCH_FAILED"
            report.completed_at = time.time()

            self.portfolio_store.mark_reconciled(
                engine.wallet_tracker,
                report.status,
            )

            self._append_audit(report)

            logger.error(
                "[RECONCILE] Historical event fetch failed: %s",
                error,
            )

            return report

        events.sort(
            key=lambda event: float(event.timestamp)
        )

        report.fetched_events = len(events)

        for event in events:
            if event.mint not in engine.position_tracker.positions:
                continue

            try:
                position = engine.position_tracker.positions[
                    event.mint
                ]

                position_snapshot = {
                    "entry_price": float(
                        position.entry_price
                    ),
                    "position_size_sol": float(
                        position.position_size_sol
                    ),
                    "entry_timestamp": float(
                        position.entry_timestamp
                    ),
                    "entry_telemetry": dict(
                        position.entry_telemetry or {}
                    ),
                }

                result = engine.on_price_tick(
                    event.mint,
                    float(event.price),
                    float(event.virtual_sol_reserves),
                )

                report.replayed_events += 1

                if isinstance(result, dict):
                    status = str(
                        result.get(
                            "status",
                            "",
                        )
                    )

                    if status == "RUNG_EXECUTED":
                        report.rung_events += 1

                    elif status in {
                        "CLOSED",
                        "EVICTED",
                    }:
                        report.closed_positions += 1

                        if event_callback is not None:
                            try:
                                event_callback(
                                    {
                                        "mint": event.mint,
                                        "timestamp": float(
                                            event.timestamp
                                        ),
                                        "exit_price": float(
                                            event.price
                                        ),
                                        "virtual_sol_reserves": float(
                                            event.virtual_sol_reserves
                                        ),
                                        "position": position_snapshot,
                                        "result": dict(result),
                                    }
                                )
                            except Exception as error:
                                report.errors.append(
                                    f"{event.mint[:12]} mirror: "
                                    f"{error}"
                                )

                                logger.exception(
                                    "[RECONCILE] Terminal mirror "
                                    "failed for %s",
                                    event.mint[:12],
                                )

            except Exception as error:
                report.errors.append(
                    f"{event.mint[:12]}: {error}"
                )

                logger.exception(
                    "[RECONCILE] Replay failed for %s",
                    event.mint[:12],
                )

        report.completed_at = time.time()

        report.status = (
            "RECONCILED"
            if not report.errors
            else "RECONCILED_WITH_ERRORS"
        )

        self.portfolio_store.mark_reconciled(
            engine.wallet_tracker,
            report.status,
        )

        self._append_audit(report)

        return report

    def _append_audit(
        self,
        report: ReconciliationReport,
    ) -> None:
        with self.audit_path.open(
            "a",
            encoding="utf-8",
        ) as handle:
            handle.write(
                json.dumps(
                    asdict(report)
                )
                + "\n"
            )