"""Dynamic Position Tracker and Risk Safeguard Engine (Module 4: Risk).

HISTORICAL ATTEMPTS & EVOLUTION LOG (DO NOT DELETE):
--------------------------------------------------------------------------------
- Implements Phase-Shifted Exit Logic: Widens survival floor prior to Rung 0 clearance,
  activating high-precision trailing stops only after securing initial profits.
- Stage 24 Upgrade: Added State Persistence (`open_positions_state.json`) to safely 
  restore active positions, prices, and rungs across system reboots.
- QUANTITATIVE UPGRADE: Eliminated hardcoded trailing stop parameters. All decaying 
  drawdown allowances (d_base, d_terminal, delta_decay) now pull strictly from 
  config.json (RISK_MANAGEMENT) to prevent parameter drift and allow wider running room.
--------------------------------------------------------------------------------
"""

import logging
import math
import time
import json
import os
import csv
from typing import Dict, List, Optional, Tuple, Set, Any
from dataclasses import dataclass, field

logger = logging.getLogger("orchestrator.position_tracker")

# --- FIX: ABSOLUTE PATH RESOLUTION ---
# Guarantees the state file is always written to and read from the exact root folder
PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
STATE_FILE_PATH = os.path.join(PROJECT_ROOT, "open_positions_state.json")

DEFAULT_LADDER_MATRIX: Dict[int, List[Dict[str, float]]] = {
    500: [{"target": 2.50, "size": 0.50}, {"target": 6.00, "size": 0.30}],
    600: [{"target": 2.50, "size": 0.50}, {"target": 6.00, "size": 0.30}],
    700: [{"target": 2.50, "size": 0.50}, {"target": 6.00, "size": 0.30}],
    800: [{"target": 2.50, "size": 0.50}, {"target": 6.00, "size": 0.30}],
    900: [{"target": 2.50, "size": 0.50}, {"target": 6.00, "size": 0.30}]
}


@dataclass
class RungState:
    rung_index: int
    target_multiple: float
    size_allocation: float
    executed: bool = False
    execution_price: Optional[float] = None


@dataclass
class PositionState:
    token_mint: str
    entry_price: float
    total_tokens: float
    remaining_tokens: float
    entry_score: int
    highest_price_seen: float
    current_price: float
    position_size_sol: float
    entry_timestamp: float = field(default_factory=time.time)
    unrealized_pnl: float = 0.0
    rungs: List[RungState] = field(default_factory=list)
    executed_rungs: Set[int] = field(default_factory=set)
    # 🧠 Added entry_telemetry to store ML features for the life of the trade
    entry_telemetry: Dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "token_mint": self.token_mint,
            "entry_price": self.entry_price,
            "total_tokens": self.total_tokens,
            "remaining_tokens": self.remaining_tokens,
            "entry_score": self.entry_score,
            "highest_price_seen": self.highest_price_seen,
            "current_price": self.current_price,
            "position_size_sol": self.position_size_sol,
            "entry_timestamp": self.entry_timestamp,
            "unrealized_pnl": self.unrealized_pnl,
            "entry_telemetry": self.entry_telemetry, # Save ML features to state
            "rungs": [
                {
                    "rung_index": r.rung_index,
                    "target_multiple": r.target_multiple,
                    "size_allocation": r.size_allocation,
                    "executed": r.executed,
                    "execution_price": r.execution_price
                } for r in self.rungs
            ],
            "executed_rungs": list(self.executed_rungs)
        }

    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> "PositionState":
        pos = cls(
            token_mint=data["token_mint"],
            entry_price=data["entry_price"],
            total_tokens=data["total_tokens"],
            remaining_tokens=data.get("remaining_tokens", data["total_tokens"]),
            entry_score=data.get("entry_score", 500),
            highest_price_seen=data.get("highest_price_seen", data["entry_price"]),
            current_price=data.get("current_price", data["entry_price"]),
            position_size_sol=data.get("position_size_sol", 0.0375),
            entry_timestamp=data.get("entry_timestamp", time.time())
        )
        pos.unrealized_pnl = data.get("unrealized_pnl", 0.0)
        pos.entry_telemetry = data.get("entry_telemetry", {}) # Restore ML features
        
        rungs = []
        for r in data.get("rungs", []):
            rungs.append(RungState(
                rung_index=r["rung_index"],
                target_multiple=r["target_multiple"],
                size_allocation=r["size_allocation"],
                executed=r.get("executed", False),
                execution_price=r.get("execution_price")
            ))
        pos.rungs = rungs
        pos.executed_rungs = set(data.get("executed_rungs", []))
        return pos


class PositionTracker:
    """Tracks active asset positions with Phase-Shifted Exit Strategy and survival floor protection."""

    def __init__(self, position_size_sol: float = 0.05, config: Optional[Dict[str, Any]] = None):
        self.position_size_sol: float = position_size_sol
        self.config: Dict[str, Any] = config or {}
        
        risk_cfg: Dict[str, Any] = self.config.get("RISK_MANAGEMENT", {}) or {}
        # Update default stop_loss_multiple to 0.95 (reflecting the optimized -5% stop loss)
        self.stop_loss_multiple: float = float(risk_cfg.get("stop_loss_multiple", 0.95))
        self.tp_ladder_matrix: Dict[Any, Any] = risk_cfg.get("tp_ladder_matrix", DEFAULT_LADDER_MATRIX)
        self.ladder_matrix: Dict[Any, Any] = self.tp_ladder_matrix
        
        self.max_hold_seconds: float = float(risk_cfg.get("max_hold_seconds", 90.0))
        self.stale_min_multiple: float = float(risk_cfg.get("stale_min_multiple", 1.15))
        self.grace_period_seconds: float = float(risk_cfg.get("grace_period_seconds", 10.0))
        
        # Pull trailing parameters dynamically from config.json to avoid hardcoded parameter drift
        self.trailing_d_base: float = float(risk_cfg.get("trailing_d_base", 0.35))
        self.trailing_d_terminal: float = float(risk_cfg.get("trailing_d_terminal", 0.15))
        self.trailing_delta_decay: float = float(risk_cfg.get("trailing_delta_decay", 1.0))
        
        self.state_file = STATE_FILE_PATH
        self.positions: Dict[str, PositionState] = {}
        self._load_state()

    def _save_state(self) -> None:
        try:
            data = {mint: pos.to_dict() for mint, pos in self.positions.items()}
            with open(self.state_file, "w", encoding="utf-8") as f:
                json.dump(data, f, indent=4)
        except Exception as e:
            logger.debug(f"Failed to save positions state: {e}")

    def _load_state(self) -> None:
        if os.path.exists(self.state_file):
            try:
                with open(self.state_file, "r", encoding="utf-8") as f:
                    data = json.load(f)
                    for mint, pos_data in data.items():
                        self.positions[mint] = PositionState.from_dict(pos_data)
                if self.positions:
                    logger.info(f"🔄 [RISK_TRACKER] Restored {len(self.positions)} active positions from memory.")
            except Exception as e:
                logger.error(f"Failed to load positions state: {e}")

    def calculate_decaying_drawdown_allowance(self, price_multiple: float) -> float:
        """Calculates dynamic trailing stop using config.json variables."""
        if price_multiple < 1.0:
            return self.trailing_d_base
            
        decay_factor = math.exp(-self.trailing_delta_decay * (price_multiple - 1.0))
        allowable_drawdown = self.trailing_d_terminal + (self.trailing_d_base - self.trailing_d_terminal) * decay_factor
        return allowable_drawdown

    # 🧠 Updated to accept entry_telemetry safely
    def open_position(self, token_mint: str, entry_price: float, total_tokens: float, entry_score: int, entry_telemetry: Optional[Dict[str, Any]] = None) -> PositionState:
        assigned_tier = (entry_score // 100) * 100
        assigned_tier = max(500, min(assigned_tier, 900))

        rung_configs: List[Dict[str, float]] = (
            self.tp_ladder_matrix.get(str(assigned_tier)) or
            self.tp_ladder_matrix.get(assigned_tier) or
            DEFAULT_LADDER_MATRIX.get(assigned_tier, [])
        )

        rungs: List[RungState] = []
        for idx, cfg in enumerate(rung_configs):
            rungs.append(RungState(
                rung_index=idx,
                target_multiple=float(cfg.get("target", 1.40 if idx == 0 else 3.0)),
                size_allocation=float(cfg.get("size", 0.50))
            ))

        position = PositionState(
            token_mint=token_mint,
            entry_price=entry_price,
            total_tokens=total_tokens,
            remaining_tokens=total_tokens,
            entry_score=entry_score,
            highest_price_seen=entry_price,
            current_price=entry_price,
            position_size_sol=self.position_size_sol,
            entry_timestamp=time.time(),
            rungs=rungs,
            entry_telemetry=entry_telemetry or {} # Store ML data here
        )

        self.positions[token_mint] = position
        logger.info(f"✔️ [RISK_TRACKER] Tracking opened for {token_mint[:12]}... (Tier {assigned_tier})")
        self._save_state()
        return position

    def establish_position(self, token_mint: str, entry_price: float, total_tokens: float, score: int, entry_telemetry: Optional[Dict[str, Any]] = None) -> PositionState:
        return self.open_position(token_mint, entry_price, total_tokens, score, entry_telemetry)

    def get_position(self, token_mint: str) -> Optional[PositionState]:
        return self.positions.get(token_mint)

    def update_price(self, token_mint: str, current_price: float) -> Optional[Tuple[RungState, bool]]:
        position = self.positions.get(token_mint)
        if not position:
            return None

        position.current_price = current_price
        price_multiple = current_price / position.entry_price if position.entry_price > 0 else 1.0
        position.highest_price_seen = max(position.highest_price_seen, current_price)
        position.unrealized_pnl = (current_price - position.entry_price) * position.remaining_tokens
        
        elapsed_seconds = time.time() - position.entry_timestamp

        # --- TRUE ZERO BREAK-EVEN CALCULATION ---
        # Assuming ~0.002 SOL network fee + 1% slippage tolerance
        true_zero_multiple = 1.0 + (0.002 / position.position_size_sol) + 0.01
        
        # If we have doubled our money, the stop loss snaps to TRUE ZERO
        if position.highest_price_seen >= (position.entry_price * 2.0):
            dynamic_survival_floor = position.entry_price * true_zero_multiple
        else:
            dynamic_survival_floor = position.entry_price * self.stop_loss_multiple
        # ----------------------------------------

        # 1. Check Take-Profit Rungs
        for rung in position.rungs:
            if not rung.executed and price_multiple >= rung.target_multiple:
                rung.executed = True
                rung.execution_price = current_price
                position.executed_rungs.add(rung.rung_index)
                
                all_rungs_done = (len(position.executed_rungs) == len(position.rungs))
                has_moonbag = (position.remaining_tokens - (position.total_tokens * rung.size_allocation)) > (position.total_tokens * 0.01)
                is_final_rung = all_rungs_done and not has_moonbag
                
                if rung.rung_index == 0:
                    logger.info(f"🎯 [RUNG 0 EXECUTED] Target ({rung.target_multiple}x) hit for {token_mint[:12]}! True Zero Stop-Loss Active.")

                return rung, is_final_rung

        # 2. Phase-Shifted Exit Evaluation
        if len(position.executed_rungs) == 0:
            # Phase 1: Survival Mode (Dynamic Floor)
            if current_price <= dynamic_survival_floor and elapsed_seconds >= self.grace_period_seconds:
                logger.warning(
                    f"🚨 [SURVIVAL_FLOOR_HIT] Mint: {token_mint[:12]} | "
                    f"Current Price: {current_price:.8f} SOL | "
                    f"Survival Limit: {dynamic_survival_floor:.8f} SOL"
                )
                sl_rung = RungState(rung_index=-1, target_multiple=price_multiple, size_allocation=1.0)
                return sl_rung, True
        else:
            # Phase 2: Extraction Mode (Dynamic Trailing Stop after Rung 0)
            peak_multiple = position.highest_price_seen / position.entry_price if position.entry_price > 0 else 1.0
            allowable_drawdown = self.calculate_decaying_drawdown_allowance(peak_multiple)
            trailing_stop_price = max(dynamic_survival_floor, position.highest_price_seen * (1.0 - allowable_drawdown))

            if current_price < trailing_stop_price:
                logger.warning(
                    f"🚨 [TRAILING_EXIT_TRIGGERED] Mint: {token_mint[:12]} | "
                    f"Current Price: {current_price:.8f} SOL | Peak: {position.highest_price_seen:.8f} SOL | "
                    f"Trailing Limit: {trailing_stop_price:.8f} SOL"
                )
                sl_rung = RungState(rung_index=-1, target_multiple=price_multiple, size_allocation=1.0)
                return sl_rung, True

        # 3. TTL Stale Position Expiration
        if len(position.executed_rungs) == 0 and elapsed_seconds >= self.max_hold_seconds and price_multiple < self.stale_min_multiple:
            logger.info(
                f"⌛ [TTL_STALE_EXPIRED] Mint: {token_mint[:12]} held for {elapsed_seconds:.1f}s "
                f"with flat price multiple. Evicting position."
            )
            ttl_rung = RungState(rung_index=-2, target_multiple=price_multiple, size_allocation=1.0)
            return ttl_rung, True

        return None

    def update_position_price(self, token_mint: str, current_price: float) -> Tuple[bool, List[RungState]]:
        res = self.update_price(token_mint, current_price)
        if not res:
            return False, []
        rung, is_final = res
        return is_final, [rung]

    def register_rung_execution(self, token_mint: str, rung_index: int, exit_price: float, realized_pnl: float = 0.0) -> None:
        position = self.positions.get(token_mint)
        if not position:
            return

        if rung_index in [-1, -2]:
            position.remaining_tokens = 0.0
            logger.info(f"🛑 [RISK] Full exit registered (rung={rung_index}) for {token_mint[:12]}...")
            self._save_state()
            return

        for rung in position.rungs:
            if rung.rung_index == rung_index:
                rung.executed = True
                rung.execution_price = exit_price
                
                deduct_tokens = position.total_tokens * rung.size_allocation
                position.remaining_tokens = max(0.0, position.remaining_tokens - deduct_tokens)
                logger.info(
                    f"💰 [RISK] Rung {rung_index} executed for {token_mint[:12]} at {exit_price / position.entry_price:.2f}x. "
                    f"Remaining Tokens: {position.remaining_tokens:.2f} (Moonbag Active)."
                )
                break
        self._save_state()

    def log_trade_for_ml_agent(self, position: PositionState, final_price: float, exit_reason: str) -> None:
        """Logs the final outcome of a closed trade so the ML agent can self-optimize."""
        try:
            pnl_multiple = (final_price / position.entry_price) if position.entry_price > 0 else 1.0
            pnl_pct = (pnl_multiple - 1.0) * 100
            
            # Label as 1 (WIN) if we made a profit, otherwise 0 (LOSS)
            outcome_label = 1 if pnl_pct > 0 else 0
            
            # Ensure we have telemetry to log, default to zeroes if missing for some reason
            telemetry = position.entry_telemetry if position.entry_telemetry else {}
            
            log_entry = {
                "timestamp": time.time(),
                "mint": position.token_mint,
                "entry_price": position.entry_price,
                "exit_price": final_price,
                "pnl_pct": pnl_pct,
                "outcome": outcome_label,
                "exit_reason": exit_reason,
                "vol": telemetry.get("buy_sol_total_30s", 0.0),
                "ratio": telemetry.get("wallet_to_buy_ratio_30s", 0.0),
                "median": telemetry.get("buy_sol_median_30s", 0.0),
                "wallets": telemetry.get("n_distinct_wallets_30s", 0.0),
                "post_grad_txs": telemetry.get("n_pump_fun_txs_post_grad", 0.0)
            }
            
            # Save the JSON record for the agent_optimizer script
            ledger_path = os.path.join(PROJECT_ROOT, "ml_execution_ledger.jsonl")
            with open(ledger_path, "a") as f:
                f.write(json.dumps(log_entry) + "\n")
                
            logger.debug(f"[ML_AGENT] Logged trade outcome for {position.token_mint[:12]} (PnL: {pnl_pct:+.2f}%)")
        except Exception as e:
            logger.error(f"[ML_AGENT] Failed to log trade outcome: {e}")    

    def close_position(self, token_mint: str, final_price: Optional[float] = None, exit_reason: str = "UNKNOWN") -> None:
        position = self.positions.pop(token_mint, None)
        if position and final_price is not None:
            # 🧠 Send the data to the ML Ledger before destroying the position
            self.log_trade_for_ml_agent(position, final_price, exit_reason)
            
        logger.debug(f"[RISK] Untracked and closed position {token_mint[:12]}...")
        self._save_state()

    def portfolio_unrealized_pnl(self) -> float:
        return sum(pos.unrealized_pnl for pos in self.positions.values())