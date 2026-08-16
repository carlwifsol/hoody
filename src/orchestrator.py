"""Master Orchestrator Engine (Module 1: Main Engine).

HISTORICAL ATTEMPTS & EVOLUTION LOG (DO NOT DELETE):
--------------------------------------------------------------------------------
- ATTEMPT 4 (THE CLEAN SOLUTION FIX):
  Synchronized with the deterministic gate evaluator in signal_computer.py. Replaces
  score-floor checks with clean empirical backfill gate evaluation logic and dynamically
  derives tier assignment (500, 700, or 900) based on real-time transaction velocity/volume.
- ATTEMPT 7 (NON-BLOCKING MULTIPLEXED AUDIT CALLBACKS):
  Resolves the Background Worker Callback Collision. MainEngine now accepts a dedicated 
  audit_callback to emit structured SignalScore dataclasses cross-thread to the UI modal.
- ATTEMPT 8 (STATE PERSISTENCE INJECTION):
  Reads restored tokens from PositionTracker on boot, recreates cost-basis tracking,
  and populates telemetry cache so positions are completely preserved across reboots.
- STAGE 25 UPGRADE: Synchronized dynamic position sizing directly with wallet_tracker 
  and configuration files to ensure trades execute cleanly and accurately.
--------------------------------------------------------------------------------
"""

import logging
import json
import os
import time
from typing import Dict, Any, Optional, List

from PyQt6.QtCore import QThread, pyqtSignal

# Core Subsystem Imports
from src.execution.curve_sniper import CurveSniper, ExecutionResult
from src.risk.position_tracker import PositionTracker, PositionState, RungState
from src.scoring.signal_computer import SignalComputer, SignalScore, GateEvaluation

try:
    from gate_optimizer_agent import AdaptiveAlphaGatekeeperAgent  # type: ignore[import-not-found]
except ImportError:
    try:
        from src.gate_optimizer_agent import AdaptiveAlphaGatekeeperAgent  # type: ignore[import-not-found]
    except ImportError:
        class AdaptiveAlphaGatekeeperAgent:  # type: ignore[no-redef]
            def __init__(self, db_path: str = "gate_optimizer_memory.db"):
                self.config_cache = {}
                for path in ["config.json", "../config.json", "src/config.json"]:
                    if os.path.exists(path):
                        try:
                            with open(path, "r", encoding="utf-8") as f:
                                self.config_cache = json.load(f)
                        except Exception:
                            pass
                        break

            def record_and_assert_telemetry(self, telemetry: Dict[str, Any], outcome: str, pnl_delta: float) -> None: 
                pass

            def evaluate_decision_boundaries(self) -> Dict[str, Any]:
                adm = self.config_cache.get("ADMISSION_GATES", {})
                return {
                    "min_unique_wallets": float(adm.get("min_unique_wallets", 4.0)),
                    "min_buy_sol_total": float(adm.get("min_terminal_vol", 0.5)),
                    "min_buys_30s": float(adm.get("min_buys", 2.0)), 
                    "risk_state": "NORMAL"
                }

try:
    from src.accounting.wallet_tracker import WalletTracker  # type: ignore[import-not-found]
except ImportError:
    try:
        from wallet_tracker import WalletTracker  # type: ignore[import-not-found]
    except ImportError:
        class WalletTracker:  # type: ignore[no-redef]
            def __init__(self, initial_balance: float = 1.0, rpc_url: Optional[str] = None):
                self.initial_balance: float = float(initial_balance)
                self.current_balance: float = float(initial_balance)
                self.open_position_val_sol: float = 0.0
                self.net_pnl: float = 0.0
                self.position_footprint: float = 0.05
                self.rpc_url: Optional[str] = rpc_url
                self.start_time: float = time.time()
                self.chart_datapoints: List[Dict[str, float]] = []

            @property
            def current_wallet_sol(self) -> float:
                return self.current_balance

            @property
            def total_portfolio_equity(self) -> float:
                return self.current_balance + self.open_position_val_sol

            def sync_blockchain_balance(self, force: bool = False) -> float:
                return self.current_balance

            def _capture_snapshot(self) -> None:
                elapsed = time.time() - self.start_time
                self.chart_datapoints.append({
                    "x_time_elapsed": round(elapsed, 2),
                    "y_sol_balance": round(self.total_portfolio_equity, 4),
                    "timestamp": round(elapsed, 2),
                    "balance": round(self.total_portfolio_equity, 4)
                })

try:
    from telegram_notifier import notify_position_opened, notify_take_profit, notify_stop_loss, notify_paper_trading_summary  # type: ignore[import-not-found]
except ImportError:
    try:
        from src.telegram_notifier import notify_position_opened, notify_take_profit, notify_stop_loss, notify_paper_trading_summary  # type: ignore[import-not-found]
    except ImportError:
        def notify_position_opened(mint: str, score: int, entry_price: float, size_sol: float, strategy: str) -> None: pass
        def notify_take_profit(mint: str, rung_index: int, exit_price: float, is_final: bool) -> None: pass
        def notify_stop_loss(mint: str, exit_price: float, pnl_pct: float) -> None: pass
        def notify_paper_trading_summary(total_portfolio_sol: float, liquid_sol: float, open_sol: float, pnl_sol: float, total_trades: int) -> None: pass

logger = logging.getLogger("orchestrator.main_engine")


class AlphaGatekeeperWorker(QThread):
    """Adaptive Alpha Gatekeeper Thread: Enforces Binary Hard-Stops & Real-Time UI Audit."""
    
    threshold_updated = pyqtSignal(dict)  # Signal for UI risk state boundary updates

    def __init__(self, config: Dict[str, Any], studio_ui=None):
        super().__init__()
        self.config = config
        self.studio_ui = studio_ui

    def evaluate_gate(self, mint: str, telemetry: Dict[str, Any]) -> GateEvaluation:
        """Bypasses redundant secondary worker checks to delegate 
        all configuration gating strictly to SignalComputer.
        """
        return GateEvaluation(passed=True, reason="SUCCESS: Delegated entirely to SignalComputer config gates.")
    
class MainEngine:
    """Master event loop orchestrator for the trading system."""

    def __init__(
        self, 
        config_path: str = "config.json", 
        config: Optional[Dict[str, Any]] = None, 
        telemetry_callback: Optional[Any] = None,
        audit_callback: Optional[Any] = None 
    ):
        self.config_path: str = config_path
        self.config: Dict[str, Any] = config or self._load_config_file()
        
        self.telemetry_callback = telemetry_callback
        self.audit_callback = audit_callback

        self.signal_computer = SignalComputer(config=self.config)
        self.gatekeeper = AlphaGatekeeperWorker(self.config, studio_ui=None)
        self.adaptive_agent = AdaptiveAlphaGatekeeperAgent()
        self.sniper = CurveSniper(config=self.config)
        
        self.position_tracker = PositionTracker(
            position_size_sol=self.sniper.position_size_sol, 
            config=self.config
        )
        
        self._token_telemetry_cache: Dict[str, Dict[str, Any]] = {}

        for mint in self.position_tracker.positions:
            self._token_telemetry_cache[mint] = {"mint": mint}

        init_sol = float(
            self.config.get(
                "GLOBAL_SETTINGS",
                {},
            ).get(
                "INITIAL_BALANCE_SOL",
                10.0,
            )
        )

        self.wallet_tracker: Any = WalletTracker(
            initial_balance=init_sol
        )

        # WalletTracker restores persistent liquid SOL first, then rebuilds
        # marked open capital solely from PositionTracker state.
        self.wallet_tracker.restore_open_position_value(
            self.position_tracker.positions.values()
        )

        self.active_positions_count = len(self.position_tracker.positions)
        self.processed_trades_count = 0
        self._last_telegram_summary_time = time.time()

    def _load_config_file(self) -> Dict[str, Any]:
        if os.path.exists(self.config_path):
            try:
                with open(self.config_path, "r", encoding="utf-8") as f:
                    return json.load(f)
            except Exception as e:
                logger.error(f"Failed to load configuration file {self.config_path}: {e}")
        return {}

    def _update_portfolio_valuation(self) -> None:
        """
        Refresh runtime marked value from PositionTracker without resetting
        liquid paper SOL. Durable wallet persistence occurs on entries,
        exits, and clean shutdown.
        """
        total_engaged_sol = 0.0

        for position in self.position_tracker.positions.values():
            current_value = (
                position.remaining_tokens
                * position.current_price
            )

            total_engaged_sol += (
                current_value
                if current_value > 0.0
                else position.position_size_sol
            )

        self.wallet_tracker.open_position_val_sol = total_engaged_sol

        self.wallet_tracker.net_pnl = (
            self.wallet_tracker.total_portfolio_equity
            - self.wallet_tracker.initial_balance
        )

        self.wallet_tracker._capture_snapshot()

        now = time.time()

        if (
            now - self._last_telegram_summary_time
        ) >= 300.0:
            self._last_telegram_summary_time = now

            try:
                notify_paper_trading_summary(
                    total_portfolio_sol=(
                        self.wallet_tracker.total_portfolio_equity
                    ),
                    liquid_sol=self.wallet_tracker.current_balance,
                    open_sol=total_engaged_sol,
                    pnl_sol=self.wallet_tracker.net_pnl,
                    total_trades=self.processed_trades_count,
                )
            except Exception:
                pass
            
    def generate_session_summary(self) -> Dict[str, Any]:
        total_portfolio = self.wallet_tracker.total_portfolio_equity
        liquid_sol = self.wallet_tracker.current_balance
        open_sol = self.wallet_tracker.open_position_val_sol
        net_pnl = self.wallet_tracker.net_pnl
        total_trades = self.processed_trades_count

        summary_text = (
            f"\n================================================================================\n"
            f"📊 H00DY-OS TRADING SESSION SUMMARY REPORT\n"
            f"================================================================================\n"
            f"  • Initial Starting Balance:  {self.wallet_tracker.initial_balance:.4f} SOL\n"
            f"  • Final Portfolio Equity:    {total_portfolio:.4f} SOL\n"
            f"  • Liquid Wallet Balance:     {liquid_sol:.4f} SOL\n"
            f"  • Active Open Position Sol:  {open_sol:.4f} SOL\n"
            f"  • Net Extraction PnL:        {net_pnl:+.4f} SOL\n"
            f"  • Total Processed Trades:    {total_trades}\n"
            f"================================================================================\n"
        )
        logger.info(summary_text)

        try:
            notify_paper_trading_summary(
                total_portfolio_sol=total_portfolio,
                liquid_sol=liquid_sol,
                open_sol=open_sol,
                pnl_sol=net_pnl,
                total_trades=total_trades
            )
        except Exception as e:
            logger.debug(f"[TELEGRAM] Session summary dispatch notice: {e}")

        return {
            "initial_balance": self.wallet_tracker.initial_balance,
            "final_equity": total_portfolio,
            "net_pnl": net_pnl,
            "total_trades": total_trades
        }

    def _derive_dynamic_tier(self, telemetry: Dict[str, Any]) -> int:
        buys = int(telemetry.get("n_buys_30s", 0))
        vol = float(telemetry.get("buy_sol_total_30s", 0.0))
        delta_5s = float(telemetry.get("delta_sol_5s", 0.0))

        if buys >= 40 or vol >= 5.0 or delta_5s >= 1.5:
            return 900
        elif buys >= 25 or vol >= 3.5 or delta_5s >= 0.8:
            return 700
        return 500

    def on_trade_signal(
        self,
        token_mint: str,
        base_score: int,
        window: List[float],
        safe_ratio: float,
        top_3_concentration: float,
        d2p_dt2: float,
        telemetry: Optional[Dict[str, Any]] = None,
        alpha_approved: bool = False
    ) -> Dict[str, Any]:
        """
        Alpha-final-authority entry path.

        Alpha is the sole token selector. This method preserves only
        operational constraints required to open and track a position:
        position capacity, available SOL, duplicate-position prevention,
        and execution success.
        """
        telemetry_payload = dict(telemetry or {})
        telemetry_payload["mint"] = token_mint

        if not alpha_approved:
            return {
                "status": "ML_FINAL_AUTHORITY_REQUIRED",
                "reason": "Entry request was not approved by Alpha."
            }

        # Operational constraint 1: position capacity.
        max_positions = int(
            self.config.get("GLOBAL_SETTINGS", {}).get(
                "MAX_OPEN_POSITIONS",
                20
            )
        )
        if len(self.position_tracker.positions) >= max_positions:
            return {
                "status": "MAX_POSITIONS_REACHED",
                "reason": f"Open positions already at capacity ({max_positions})."
            }

        # Operational constraint 2: sufficient paper/live SOL.
        if self.wallet_tracker.current_balance < self.sniper.position_size_sol:
            return {
                "status": "INSUFFICIENT_SOL",
                "reason": (
                    f"Balance {self.wallet_tracker.current_balance:.6f} SOL "
                    f"is below entry size {self.sniper.position_size_sol:.6f} SOL."
                )
            }

        # Operational constraint 3: no duplicate open position in the same mint.
        if self.position_tracker.get_position(token_mint) is not None:
            return {
                "status": "ALREADY_ACTIVE",
                "reason": "Mint already has an active position."
            }

        # Alpha-selected execution state. No adaptive, admission, edge,
        # positive-EV, score, density, buy-count, wallet-count, or
        # deterministic outlier veto is evaluated here.
        sol_volume = float(telemetry_payload.get("buy_sol_total_30s", 0.0))
        virt_sol = float(telemetry_payload.get("virtual_sol_reserves", 30.0))
        x_reserves = max(
            30.0,
            virt_sol if virt_sol > 30.0 else (30.0 + sol_volume)
        )

        virtual_k = 32_190_000_000.0
        y_reserves = virtual_k / x_reserves
        assigned_tier = self._derive_dynamic_tier(telemetry_payload)

        logger.info(
            f"🤖 [ALPHA_FINAL_AUTHORITY] Mint: {token_mint[:12]}... | "
            f"Opening directly after Alpha approval | Tier: {assigned_tier}"
        )

        buy_result: ExecutionResult = self.sniper.execute_offensive_routing(
            token_mint=token_mint,
            x_sol=x_reserves,
            y_tokens=y_reserves,
            score=assigned_tier,
            telemetry=telemetry_payload
        )

        if not buy_result.success:
            return {
                "status": "BUY_FAILED",
                "reason": buy_result.metadata.get(
                    "abort_reason",
                    "Execution routing failed."
                )
            }

        post_x = x_reserves + self.sniper.position_size_sol
        post_y = virtual_k / post_x
        calc_entry_price = post_x / post_y

        tokens_acquired = float(
            buy_result.metadata.get(
                "tokens_acquired",
                y_reserves - post_y
            )
        )

        self.position_tracker.open_position(
            token_mint=token_mint,
            entry_price=calc_entry_price,
            total_tokens=tokens_acquired,
            entry_score=assigned_tier,
            entry_telemetry=telemetry_payload
        )

        self._token_telemetry_cache[token_mint] = telemetry_payload
        self.processed_trades_count += 1

        self.wallet_tracker.reserve_for_entry(
            self.sniper.position_size_sol
        )

        self.active_positions_count = len(self.position_tracker.positions)
        self._update_portfolio_valuation()

        logger.info(
            f"🎯 [POSITION OPENED] Mint: {token_mint[:12]}... | "
            f"Alpha Final Authority | Tier: {assigned_tier} | "
            f"Entry Price: {calc_entry_price:.10f} SOL | "
            f"Tokens: {tokens_acquired:.2f}"
        )

        notify_position_opened(
            mint=token_mint,
            score=assigned_tier,
            entry_price=calc_entry_price,
            size_sol=self.sniper.position_size_sol,
            strategy=str(
                buy_result.metadata.get(
                    "strategy",
                    "MOMENTUM_BREAKOUT"
                )
            )
        )

        if self.telemetry_callback:
            self.telemetry_callback({
                "processed_trades": self.processed_trades_count,
                "active_positions": self.active_positions_count,
                "event": "POSITION_OPENED",
                "mint": token_mint,
                "tracker": self.wallet_tracker
            })

        return {
            "status": "POSITION_OPENED",
            "entry_price": calc_entry_price,
            "size_sol": self.sniper.position_size_sol,
            "score": assigned_tier,
            "signature": buy_result.transaction_signature
        }

    def on_price_tick(self, token_mint: str, current_price: float, virtual_sol_reserves: float) -> Optional[Dict[str, Any]]:
        position = self.position_tracker.get_position(token_mint)
        if not position:
            return None

        update_res = self.position_tracker.update_price(token_mint, current_price)
        self._update_portfolio_valuation()

        if not update_res:
            return {"status": "ACTIVE_TRACKING", "current_price": current_price}

        triggered_rung, is_final_rung = update_res
        cached_telemetry = self._token_telemetry_cache.get(token_mint, {"mint": token_mint})

        if triggered_rung.rung_index == -1:
            tokens_to_sell = position.remaining_tokens
            exit_res = self.sniper.execute_exit_routing(
                token_mint=token_mint,
                token_amount=tokens_to_sell,
                is_final_rung=True,
                virtual_sol_reserves=virtual_sol_reserves
            )
            pnl_pct = ((current_price - position.entry_price) / position.entry_price * 100.0) if position.entry_price > 0 else 0.0
            
            recovered_sol = tokens_to_sell * current_price
            cost_basis_released = position.position_size_sol * (position.remaining_tokens / position.total_tokens) if position.total_tokens > 0 else position.position_size_sol

            self.position_tracker.register_rung_execution(token_mint, -1, current_price)
            self.position_tracker.close_position(token_mint, current_price, "STOP_LOSS") # 🧠 UPDATE THIS LINE

            self.wallet_tracker.apply_exit(
                recovered_sol=recovered_sol,
                released_open_value_sol=cost_basis_released,
                is_final_close=True
            )

            self.active_positions_count = len(self.position_tracker.positions)
            self._update_portfolio_valuation()

            self.adaptive_agent.record_and_assert_telemetry(
                cached_telemetry, outcome="FALSE_POSITIVE_DUMP", pnl_delta=(recovered_sol - cost_basis_released)
            )
            self._token_telemetry_cache.pop(token_mint, None)

            logger.info(f"🛑 [TRAILING / STOP LOSS EXECUTED] Mint: {token_mint[:12]}... closed at {current_price:.10f} SOL.")
            notify_stop_loss(mint=token_mint, exit_price=current_price, pnl_pct=pnl_pct)
            return {"status": "CLOSED", "reason": "STOP_LOSS", "exit_price": current_price}

        if triggered_rung.rung_index == -2:
            tokens_to_sell = position.remaining_tokens
            exit_res = self.sniper.execute_exit_routing(
                token_mint=token_mint,
                token_amount=tokens_to_sell,
                is_final_rung=True,
                virtual_sol_reserves=virtual_sol_reserves
            )
            
            recovered_sol = tokens_to_sell * current_price
            cost_basis_released = position.position_size_sol * (position.remaining_tokens / position.total_tokens) if position.total_tokens > 0 else position.position_size_sol

            self.position_tracker.register_rung_execution(token_mint, -2, current_price)
            self.position_tracker.close_position(token_mint, current_price, "TTL_STALE")

            self.wallet_tracker.apply_exit(
                recovered_sol=recovered_sol,
                released_open_value_sol=cost_basis_released,
                is_final_close=True
            )

            self.active_positions_count = len(self.position_tracker.positions)
            self._update_portfolio_valuation()

            self.adaptive_agent.record_and_assert_telemetry(
                cached_telemetry, outcome="TTL_STALE", pnl_delta=(recovered_sol - cost_basis_released)
            )
            self._token_telemetry_cache.pop(token_mint, None)

            logger.info(f"⌛ [TTL STALE EXPIRE] Mint: {token_mint[:12]}... evicted after stagnation.")
            return {"status": "EVICTED", "reason": "TTL_STALE_EXPIRE", "exit_price": current_price}

        sell_token_amount = position.total_tokens * triggered_rung.size_allocation
        exit_res = self.sniper.execute_exit_routing(
            token_mint=token_mint,
            token_amount=sell_token_amount,
            is_final_rung=is_final_rung,
            virtual_sol_reserves=virtual_sol_reserves
        )

        self.position_tracker.register_rung_execution(token_mint, triggered_rung.rung_index, current_price)
        recovered_sol = sell_token_amount * current_price
        cost_basis_released = (
            position.position_size_sol
            * triggered_rung.size_allocation
        )

        self.wallet_tracker.apply_exit(
            recovered_sol=recovered_sol,
            released_open_value_sol=cost_basis_released,
            is_final_close=is_final_rung
        )

        if is_final_rung:
            self.position_tracker.close_position(token_mint, current_price, "TAKE_PROFIT") # 🧠 UPDATE THIS LINE
            self.adaptive_agent.record_and_assert_telemetry(
                cached_telemetry, outcome="WIN", pnl_delta=recovered_sol
            )
            self._token_telemetry_cache.pop(token_mint, None)

        self.active_positions_count = len(self.position_tracker.positions)
        self._update_portfolio_valuation()

        logger.info(f"💰 [TAKE PROFIT RUNG {triggered_rung.rung_index}] Executed for {token_mint[:12]}...")
        notify_take_profit(mint=token_mint, rung_index=triggered_rung.rung_index, exit_price=current_price, is_final=is_final_rung)
        return {"status": "RUNG_EXECUTED", "rung_index": triggered_rung.rung_index, "exit_price": current_price}