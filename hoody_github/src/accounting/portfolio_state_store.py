"""Durable paper-portfolio state storage.

Owns liquid wallet state and session metadata only. Open token positions remain
owned exclusively by PositionTracker in open_positions_state.json.
"""

from __future__ import annotations

import json
import logging
import os
import threading
import time
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any, Dict, Optional


logger = logging.getLogger("portfolio_state_store")

PROJECT_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_STATE_PATH = (
    PROJECT_ROOT / "storage" / "paper_portfolio_state.json"
)
STATE_VERSION = 1


@dataclass
class PortfolioState:
    version: int
    initial_balance_sol: float
    liquid_balance_sol: float
    realized_pnl_sol: float
    closed_trade_count: int
    created_at: float
    updated_at: float
    last_clean_shutdown_at: Optional[float] = None
    last_reconciliation_at: Optional[float] = None
    last_reconciliation_status: str = "NEVER"

    @classmethod
    def fresh(
        cls,
        initial_balance_sol: float,
    ) -> "PortfolioState":
        now = time.time()
        balance = float(initial_balance_sol)

        return cls(
            version=STATE_VERSION,
            initial_balance_sol=balance,
            liquid_balance_sol=balance,
            realized_pnl_sol=0.0,
            closed_trade_count=0,
            created_at=now,
            updated_at=now,
        )

    @classmethod
    def from_mapping(
        cls,
        payload: Dict[str, Any],
        fallback_initial_balance: float,
    ) -> "PortfolioState":
        now = time.time()

        initial = float(
            payload.get(
                "initial_balance_sol",
                fallback_initial_balance,
            )
        )

        return cls(
            version=int(
                payload.get(
                    "version",
                    STATE_VERSION,
                )
            ),
            initial_balance_sol=initial,
            liquid_balance_sol=float(
                payload.get(
                    "liquid_balance_sol",
                    initial,
                )
            ),
            realized_pnl_sol=float(
                payload.get(
                    "realized_pnl_sol",
                    0.0,
                )
            ),
            closed_trade_count=int(
                payload.get(
                    "closed_trade_count",
                    0,
                )
            ),
            created_at=float(
                payload.get(
                    "created_at",
                    now,
                )
            ),
            updated_at=float(
                payload.get(
                    "updated_at",
                    now,
                )
            ),
            last_clean_shutdown_at=payload.get(
                "last_clean_shutdown_at"
            ),
            last_reconciliation_at=payload.get(
                "last_reconciliation_at"
            ),
            last_reconciliation_status=str(
                payload.get(
                    "last_reconciliation_status",
                    "NEVER",
                )
            ),
        )


class PortfolioStateStore:
    """Atomic JSON state store for a restart-safe paper wallet."""

    def __init__(
        self,
        state_path: Path | str = DEFAULT_STATE_PATH,
    ) -> None:
        self.state_path = Path(state_path)
        self.state_path.parent.mkdir(
            parents=True,
            exist_ok=True,
        )
        self._lock = threading.RLock()

    def load(
        self,
        initial_balance_sol: float,
    ) -> PortfolioState:
        """
        Load existing wallet state or initialize it exactly once.

        This state is for liquid SOL, realized PnL, close count, and restart
        metadata. It must never duplicate open token position data.
        """
        with self._lock:
            if not self.state_path.exists():
                state = PortfolioState.fresh(
                    initial_balance_sol
                )
                self.save(state)

                logger.info(
                    "[PORTFOLIO_STATE] Created paper wallet state at %s",
                    self.state_path,
                )

                return state

            try:
                with self.state_path.open(
                    "r",
                    encoding="utf-8",
                ) as handle:
                    payload = json.load(handle)

                state = PortfolioState.from_mapping(
                    payload,
                    initial_balance_sol,
                )

                logger.info(
                    "[PORTFOLIO_STATE] Restored liquid %.6f SOL | "
                    "realized PnL %+.6f SOL | closes %d",
                    state.liquid_balance_sol,
                    state.realized_pnl_sol,
                    state.closed_trade_count,
                )

                return state

            except Exception as error:
                backup_path = self.state_path.with_suffix(
                    f".corrupt-{int(time.time())}.json"
                )

                try:
                    os.replace(
                        self.state_path,
                        backup_path,
                    )
                except OSError:
                    pass

                logger.error(
                    "[PORTFOLIO_STATE] Invalid state file moved to %s: %s",
                    backup_path,
                    error,
                )

                state = PortfolioState.fresh(
                    initial_balance_sol
                )

                self.save(state)

                return state

    def save(
        self,
        state: PortfolioState,
    ) -> None:
        """
        Atomically and durably persist JSON state.

        On Windows, antivirus, indexers, or another short-lived file handle can
        briefly lock the destination during os.replace(). Retry the atomic
        replace without ever writing directly to the live state file.
        """
        with self._lock:
            state.version = STATE_VERSION
            state.updated_at = time.time()

            temporary_path = self.state_path.with_suffix(
                ".tmp"
            )

            try:
                with temporary_path.open(
                    "w",
                    encoding="utf-8",
                ) as handle:
                    json.dump(
                        asdict(state),
                        handle,
                        indent=4,
                    )
                    handle.flush()
                    os.fsync(handle.fileno())

                last_error: Optional[PermissionError] = None

                for attempt in range(15):
                    try:
                        os.replace(
                            temporary_path,
                            self.state_path,
                        )
                        return

                    except PermissionError as error:
                        last_error = error

                        if attempt == 14:
                            raise

                        time.sleep(0.1)

                if last_error is not None:
                    raise last_error

            finally:
                if temporary_path.exists():
                    try:
                        temporary_path.unlink()
                    except OSError:
                        pass
                    
    def sync_from_wallet_tracker(
        self,
        tracker: Any,
    ) -> PortfolioState:
        """
        Persist liquid and realized values from WalletTracker after every
        paper-wallet state change.
        """
        initial = float(
            getattr(
                tracker,
                "initial_balance",
                0.0,
            )
        )

        state = self.load(initial)

        state.initial_balance_sol = initial
        state.liquid_balance_sol = float(
            getattr(
                tracker,
                "current_balance",
                0.0,
            )
        )
        state.realized_pnl_sol = (
            float(
                getattr(
                    tracker,
                    "current_balance",
                    0.0,
                )
            )
            - initial
        )
        state.closed_trade_count = int(
            getattr(
                tracker,
                "trade_count",
                0,
            )
        )

        self.save(state)

        return state

    def mark_clean_shutdown(
        self,
        tracker: Any,
    ) -> PortfolioState:
        """
        Save final paper-wallet state before application shutdown.

        The next startup uses this timestamp to determine the historical
        reconciliation window for persisted open positions.
        """
        state = self.sync_from_wallet_tracker(tracker)

        state.last_clean_shutdown_at = time.time()
        state.last_reconciliation_status = (
            "PENDING_RESTART_RECONCILIATION"
        )

        self.save(state)

        return state

    def mark_reconciled(
        self,
        tracker: Any,
        status: str,
    ) -> PortfolioState:
        """
        Save wallet state after replaying missed price events on restart.
        """
        state = self.sync_from_wallet_tracker(tracker)

        state.last_reconciliation_at = time.time()
        state.last_reconciliation_status = str(status)

        self.save(state)

        return state