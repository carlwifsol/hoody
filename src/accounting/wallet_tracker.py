"""Restart-safe wallet and paper-portfolio accounting."""

from __future__ import annotations

import json
import logging
import os
import time
from typing import Any, Dict, Iterable, List, Optional

from src.accounting.portfolio_state_store import PortfolioStateStore


logger = logging.getLogger("accounting.wallet_tracker")


class WalletTracker:
    """
    Tracks durable paper liquid balance separately from open-position value.

    PositionTracker owns token positions in open_positions_state.json.
    WalletTracker owns liquid paper SOL and durable portfolio metadata in:
    storage/paper_portfolio_state.json.
    """

    __slots__ = (
        "initial_balance",
        "current_balance",
        "open_position_val_sol",
        "net_pnl",
        "position_footprint",
        "rpc_url",
        "start_time",
        "trade_count",
        "chart_datapoints",
        "read_live_balance",
        "mock_mode",
        "state_store",
    )

    def __init__(
        self,
        initial_balance: float = 10.0,
        rpc_url: Optional[str] = None,
    ) -> None:
        settings = self._load_global_settings()

        self.read_live_balance = bool(
            settings.get(
                "READ_LIVE_WALLET_BALANCE",
                False,
            )
        )

        self.mock_mode = bool(
            settings.get(
                "MOCK_SHADOW_MODE",
                True,
            )
        )

        self.position_footprint = float(
            settings.get(
                "INITIAL_POSITION_SIZE_SOL",
                0.025,
            )
        )

        self.rpc_url = rpc_url
        self.start_time = time.time()
        self.chart_datapoints: List[Dict[str, float]] = []
        self.open_position_val_sol = 0.0

        self.state_store = PortfolioStateStore()

        configured_initial = float(initial_balance)

        if self.mock_mode:
            persistent = self.state_store.load(
                configured_initial
            )

            self.initial_balance = (
                persistent.initial_balance_sol
            )

            self.current_balance = (
                persistent.liquid_balance_sol
            )

            self.net_pnl = (
                self.current_balance
                - self.initial_balance
            )

            self.trade_count = (
                persistent.closed_trade_count
            )

            restored = True

        else:
            self.initial_balance = configured_initial
            self.current_balance = configured_initial
            self.net_pnl = 0.0
            self.trade_count = 0
            restored = False

        self._capture_snapshot()

        logger.info(
            "🏦 Wallet Tracker Initialized | Mock: %s | "
            "Persisted: %s | Liquid: %.6f SOL",
            self.mock_mode,
            restored,
            self.current_balance,
        )

    @staticmethod
    def _load_global_settings() -> Dict[str, Any]:
        for path in (
            "config.json",
            "../config.json",
        ):
            if not os.path.exists(path):
                continue

            try:
                with open(
                    path,
                    "r",
                    encoding="utf-8",
                ) as handle:
                    config = json.load(handle)

                return config.get(
                    "GLOBAL_SETTINGS",
                    {},
                ) or {}

            except Exception:
                continue

        return {}

    @property
    def current_wallet_sol(self) -> float:
        return self.current_balance

    @property
    def initial_sol(self) -> float:
        return self.initial_balance

    @property
    def total_portfolio_equity(self) -> float:
        return (
            self.current_balance
            + self.open_position_val_sol
        )

    def restore_open_position_value(
        self,
        positions: Iterable[Any],
    ) -> float:
        """
        Rebuild active capital from restored PositionTracker positions.

        This runs at boot after PositionTracker loads
        open_positions_state.json.
        """
        total_value = 0.0

        for position in positions:
            remaining = float(
                getattr(
                    position,
                    "remaining_tokens",
                    0.0,
                )
            )

            current_price = float(
                getattr(
                    position,
                    "current_price",
                    0.0,
                )
            )

            position_size = float(
                getattr(
                    position,
                    "position_size_sol",
                    0.0,
                )
            )

            marked_value = remaining * current_price

            total_value += (
                marked_value
                if marked_value > 0.0
                else position_size
            )

        self.open_position_val_sol = max(
            0.0,
            total_value,
        )

        self.net_pnl = (
            self.total_portfolio_equity
            - self.initial_balance
        )

        self._capture_snapshot()
        self.persist()

        logger.info(
            "[WALLET_RESTORE] Open position value rebuilt: %.6f SOL",
            self.open_position_val_sol,
        )

        return self.open_position_val_sol

    def reserve_for_entry(
        self,
        amount_sol: float,
    ) -> None:
        """
        Move paper SOL from liquid balance into marked active capital.

        The orchestrator calls this only after a paper position opens.
        """
        amount = max(0.0, float(amount_sol))

        self.current_balance = max(
            0.0,
            self.current_balance - amount,
        )

        self.open_position_val_sol += amount

        self.net_pnl = (
            self.total_portfolio_equity
            - self.initial_balance
        )

        self._capture_snapshot()
        self.persist()

    def apply_exit(
        self,
        recovered_sol: float,
        released_open_value_sol: float,
        is_final_close: bool,
    ) -> None:
        """
        Apply a paper TP, SL, or stale-close settlement and persist it.

        Partial TP rungs return SOL to liquid balance but do not increment the
        closed-trade count. Final closes increment it once.
        """
        self.current_balance += max(
            0.0,
            float(recovered_sol),
        )

        self.open_position_val_sol = max(
            0.0,
            self.open_position_val_sol
            - max(
                0.0,
                float(released_open_value_sol),
            ),
        )

        if is_final_close:
            self.trade_count += 1

        self.net_pnl = (
            self.total_portfolio_equity
            - self.initial_balance
        )

        self._capture_snapshot()
        self.persist()

    def refresh_open_position_value(
        self,
        positions: Iterable[Any],
    ) -> float:
        """Mark active portfolio value from current position prices."""
        return self.restore_open_position_value(
            positions
        )

    def persist(self) -> None:
        """Persist mock-wallet liquid state and session metadata."""
        if self.mock_mode:
            self.state_store.sync_from_wallet_tracker(
                self
            )

    def mark_clean_shutdown(self) -> None:
        """
        Persist final wallet state and shutdown timestamp before Ctrl+C exits.
        """
        if self.mock_mode:
            self.state_store.mark_clean_shutdown(
                self
            )

    def sync_blockchain_balance(
        self,
        force: bool = False,
    ) -> float:
        """
        Live-wallet hook.

        Paper mode intentionally returns persisted liquid SOL. A real RPC
        balance implementation will be added only for non-mock mode.
        """
        return self.current_balance

    def _capture_snapshot(self) -> None:
        elapsed = time.time() - self.start_time
        equity = self.total_portfolio_equity

        self.chart_datapoints.append(
            {
                "x_time_elapsed": round(
                    elapsed,
                    2,
                ),
                "y_sol_balance": round(
                    equity,
                    6,
                ),
                "timestamp": round(
                    elapsed,
                    2,
                ),
                "balance": round(
                    equity,
                    6,
                ),
                "meta_trade_index": self.trade_count,
            }
        )

        if len(self.chart_datapoints) > 500:
            self.chart_datapoints.pop(0)

    def register_trade(
        self,
        is_win: bool,
        pnl_amount: float,
        actual_wallet_balance: Optional[float] = None,
        engaged_sol_delta: float = 0.0,
    ) -> None:
        """
        Compatibility API for legacy callers.

        New orchestrator code should use:
        - reserve_for_entry()
        - apply_exit()
        """
        if not self.mock_mode:
            if actual_wallet_balance is not None:
                self.current_balance = float(
                    actual_wallet_balance
                )
            else:
                self.sync_blockchain_balance(
                    force=True
                )

            self.net_pnl = (
                self.current_balance
                - self.initial_balance
            )

            self.trade_count += 1
            self._capture_snapshot()

            return

        self.current_balance += float(pnl_amount)

        self.open_position_val_sol = max(
            0.0,
            self.open_position_val_sol
            + float(engaged_sol_delta),
        )

        self.trade_count += 1

        self.net_pnl = (
            self.total_portfolio_equity
            - self.initial_balance
        )

        self._capture_snapshot()
        self.persist()

    def get_chart_stream(self) -> Dict[str, Any]:
        return {
            "mode": (
                "simulation"
                if self.mock_mode
                else "mainnet"
            ),
            "metrics": {
                "balance": self.current_balance,
                "portfolio_equity": (
                    self.total_portfolio_equity
                ),
                "initial": self.initial_balance,
                "net_pnl": self.net_pnl,
                "open_position_value": (
                    self.open_position_val_sol
                ),
                "closed_trade_count": self.trade_count,
            },
            "chart_data": self.chart_datapoints,
        }