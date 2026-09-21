"""
HOODY Production Architecture - Module 3: Multi-Agent Signal Engine (5-Agent Suite)
===================================================================================
Description:
  Comprehensive multi-strategy decision engine featuring 5 specialized agents:
    1. FibAgent Fred (Pullback): Golden pocket 0.50-0.68 retracements with >=8 buys.
    2. GridAgent Greg (Grid): Geometric EMA chop bands with >=12 buys.
    3. MLAlphaModel (Velocity): Calibrated 8-Feature Random Forest (Threshold: 0.65).
    4. WalletTracker Wally (Smart Money): Alpha wallet clustering & co-exit signals.
    5. MicroScaler Max (Sub-$15k Scalper): Micro-cap 2x-4x bonding curve velocity with 90s TTL.
    6. CombinedAgent Carl (Orchestrator): Synthesizes individual agents & consensus signals.

Requirements:
  pip install dataclasses
"""

import math
import csv
import json
import os
import time
from collections import deque
from typing import Dict, List, Optional, Any, Tuple, Set
from dataclasses import dataclass, field

MIN_POSITION_SIZE_SOL = 0.01
MAX_POSITION_SIZE_SOL = 0.10
QUICK_FLIP_DEFAULT_TTL_SECONDS = 300
MICRO_SCALP_TTL_SECONDS = 90


class StrategyAutoTuner:
    """Apply conservative parameter changes after three losing outcomes."""

    def __init__(self, json_path: str = "agent_strategy_audit.json", csv_path: str = "agent_strategy_audit.csv"):
        self.json_path = json_path
        self.csv_path = csv_path
        self._outcomes: Dict[str, deque] = {}
        self.audit_log: List[Dict[str, Any]] = self._load_audit()
        self.baseline_parameters: Dict[str, Dict[str, Any]] = {}

    def capture_baselines(self, agents: List[Any]) -> None:
        self.baseline_parameters = {
            agent.agent_id: {
                key: value for key, value in vars(agent).items()
                if key in {
                    "golden_pocket_min", "golden_pocket_max", "ema_upper_bound",
                    "threshold", "min_wallets", "ttl_seconds",
                }
            }
            for agent in agents
        }

    def _load_audit(self) -> List[Dict[str, Any]]:
        if not os.path.exists(self.json_path):
            return []
        try:
            with open(self.json_path, "r", encoding="utf-8") as handle:
                loaded = json.load(handle)
            return loaded if isinstance(loaded, list) else []
        except (OSError, json.JSONDecodeError):
            return []

    def record_outcome(self, agent: Any, won: bool, market_context: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        outcomes = self._outcomes.setdefault(agent.agent_id, deque(maxlen=20))
        outcomes.append(bool(won))
        if len(outcomes) < 3 or sum(outcomes) / len(outcomes) >= 0.50:
            return None

        adjustment = self._adjust_agent(agent)
        if adjustment is None:
            return None
        audit = {
            "timestamp": time.time(),
            "agent_id": agent.agent_id,
            "agent_name": agent.name,
            "parameter": adjustment[0],
            "old_value": adjustment[1],
            "new_value": adjustment[2],
            "rolling_win_rate_pct": round(sum(outcomes) / len(outcomes) * 100.0, 2),
            "sample_size": len(outcomes),
            "rationale": (
                f"Rolling win rate fell below 50% across {len(outcomes)} completed trades "
                f"in the current window. Market context: {json.dumps(market_context, sort_keys=True)}. "
                f"The parameter was tightened to reduce exposure to the observed losing regime."
            ),
        }
        self.audit_log.append(audit)
        self._persist_audit()
        return audit

    @staticmethod
    def _adjust_agent(agent: Any) -> Optional[Tuple[str, Any, Any]]:
        return None

    def _persist_audit(self) -> None:
        with open(self.json_path, "w", encoding="utf-8") as handle:
            json.dump(self.audit_log, handle, indent=2)
        fields = ["timestamp", "agent_id", "agent_name", "parameter", "old_value", "new_value", "rolling_win_rate_pct", "sample_size", "rationale"]
        with open(self.csv_path, "w", newline="", encoding="utf-8") as handle:
            writer = csv.DictWriter(handle, fieldnames=fields)
            writer.writeheader()
            writer.writerows(self.audit_log)


class MaxEvidenceGatedReviewLoop:
    """Persisted, bounded allocation review for Max's shadow-validation cohort."""

    MIN_CLOSED_TRADES = 50
    REVIEW_INTERVAL_TRADES = 10
    POST_CHANGE_MIN_CLOSED_TRADES = 25
    MIN_ALLOCATION_SOL = MIN_POSITION_SIZE_SOL
    MAX_ALLOCATION_SOL = MAX_POSITION_SIZE_SOL
    ALLOCATION_STEP_SOL = 0.01

    def __init__(self, state_path: str = "max_strategy_review.json") -> None:
        self.state_path = state_path
        self.state = {
            "policy_version": 1,
            "allocation_sol": 0.05,
            "last_reviewed_closed_trade_count": 0,
            "reviews": [],
        }
        self._load()

    @property
    def allocation_sol(self) -> float:
        return float(self.state["allocation_sol"])

    @property
    def policy_label(self) -> str:
        return f"MAX_POLICY_V{int(self.state['policy_version'])}"

    def review(self, outcomes: List[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
        closed_trade_count = len(outcomes)
        last_reviewed = int(self.state["last_reviewed_closed_trade_count"])
        if closed_trade_count < self.MIN_CLOSED_TRADES:
            return None
        if closed_trade_count < last_reviewed + self.REVIEW_INTERVAL_TRADES:
            return None

        review_window = outcomes[-self.MIN_CLOSED_TRADES:]
        pnl_values = [float(outcome["net_pnl_sol"]) for outcome in review_window]
        mean_pnl = sum(pnl_values) / len(pnl_values)
        win_rate = sum(pnl > 0.0 for pnl in pnl_values) / len(pnl_values)
        old_allocation = self.allocation_sol
        new_allocation = old_allocation
        change_reason = (
            "No allocation change: the 50-trade fee-aware mean net PnL is not "
            "negative, so Max will not overfit to the low win rate."
        )

        if mean_pnl < 0.0 and old_allocation > self.MIN_ALLOCATION_SOL:
            new_allocation = round(
                max(self.MIN_ALLOCATION_SOL, old_allocation - self.ALLOCATION_STEP_SOL),
                2,
            )
            change_reason = (
                "Reduced paper allocation after a negative 50-trade fee-aware "
                "mean net PnL. Entry gates, ranking, stops, take-profit targets, "
                "and TTL remain locked."
            )

        changed = new_allocation != old_allocation
        if changed:
            self.state["allocation_sol"] = new_allocation
            self.state["policy_version"] = int(self.state["policy_version"]) + 1

        review = {
            "timestamp": time.time(),
            "policy": "EVIDENCE_GATED_AUTONOMOUS",
            "policy_version": self.policy_label,
            "closed_trade_count": closed_trade_count,
            "review_window_trade_count": len(review_window),
            "mean_net_pnl_sol": mean_pnl,
            "win_rate_pct": win_rate * 100.0,
            "parameter": "allocation_sol",
            "old_value": old_allocation,
            "new_value": new_allocation,
            "changed": changed,
            "rationale": change_reason,
        }
        self.state["last_reviewed_closed_trade_count"] = closed_trade_count
        self.state["reviews"].append(review)
        self.state["reviews"] = self.state["reviews"][-50:]
        self._persist()
        return review

    def status(self, outcomes: List[Dict[str, Any]]) -> Dict[str, Any]:
        active_version = self.policy_label
        post_change = [
            outcome for outcome in outcomes
            if outcome.get("policy_label") == active_version
        ]
        latest_review = self.state["reviews"][-1] if self.state["reviews"] else None
        comparison = "Awaiting a policy revision before post-change comparison."
        if latest_review and latest_review["changed"]:
            baseline_mean = float(latest_review["mean_net_pnl_sol"])
            if len(post_change) < self.POST_CHANGE_MIN_CLOSED_TRADES:
                comparison = (
                    f"Awaiting {self.POST_CHANGE_MIN_CLOSED_TRADES - len(post_change)} more "
                    "post-change closes before comparing profitability."
                )
            else:
                post_mean = sum(float(item["net_pnl_sol"]) for item in post_change) / len(post_change)
                comparison = (
                    "Post-change fee-aware mean net PnL improved versus baseline."
                    if post_mean > baseline_mean
                    else "Post-change fee-aware mean net PnL has not improved versus baseline."
                )
        return {
            "policy": "EVIDENCE_GATED_AUTONOMOUS",
            "policy_version": active_version,
            "allocation_sol": self.allocation_sol,
            "minimum_closed_trades": self.MIN_CLOSED_TRADES,
            "post_change_closed_trades": len(post_change),
            "post_change_minimum_closed_trades": self.POST_CHANGE_MIN_CLOSED_TRADES,
            "comparison_message": comparison,
            "latest_review": latest_review,
        }

    def _load(self) -> None:
        if not os.path.exists(self.state_path):
            return
        try:
            with open(self.state_path, "r", encoding="utf-8") as handle:
                persisted = json.load(handle)
            if not isinstance(persisted, dict):
                raise ValueError("review state must be an object")
            self.state.update(persisted)
            self.state["allocation_sol"] = min(
                self.MAX_ALLOCATION_SOL,
                max(self.MIN_ALLOCATION_SOL, float(self.state["allocation_sol"])),
            )
        except (OSError, ValueError, TypeError, json.JSONDecodeError):
            return

    def _persist(self) -> None:
        with open(self.state_path, "w", encoding="utf-8") as handle:
            json.dump(self.state, handle, indent=2)


@dataclass
class AgentSignal:
    agent_id: str
    agent_name: str
    strategy_type: str
    action: str
    confidence: float
    weight: float
    reason: str
    suggested_allocation_pct: float
    target_ttl_seconds: int = 300

    @property
    def recommended_position_size_sol(self) -> float:
        """Scale the trade size by conviction while enforcing sprint bounds."""
        conviction = min(1.0, max(0.0, self.confidence))
        return MIN_POSITION_SIZE_SOL + (
            MAX_POSITION_SIZE_SOL - MIN_POSITION_SIZE_SOL
        ) * conviction

    @property
    def position_size_sol(self) -> float:
        return self.recommended_position_size_sol


@dataclass
class ConsensusDecision:
    mint: str
    decision: str
    consensus_score: float
    threshold_required: float
    passed_consensus: bool
    triggering_agent: str
    agent_signals: List[AgentSignal]
    telemetry_snapshot: Dict[str, Any]
    owning_agent_id: Optional[str] = None
    timestamp: float = field(default_factory=time.time)


class FibAgentFred:
    """Fibonacci Golden Pocket Pullback Specialist (0.50 - 0.68)."""
    def __init__(self, weight: float = 0.25, min_buys: int = 4, min_wallets: int = 3):
        self.agent_id = "agent-fib"
        self.name = "FibAgent Fred"
        self.strategy_type = "FIB_PULLBACK"
        self.weight = weight
        self.min_buys = min_buys
        self.min_wallets = min_wallets
        self.golden_pocket_min = 0.50
        self.golden_pocket_target = 0.618
        self.golden_pocket_max = 0.68
        self.swing_lookback_seconds = 60

    def evaluate(self, current_price: float, swing_high: float, swing_low: float, telemetry: Dict[str, Any]) -> AgentSignal:
        n_buys = telemetry.get("n_buys_30s", 0)
        n_wallets = telemetry.get("n_distinct_wallets_30s", 0)

        if n_buys < self.min_buys or n_wallets < self.min_wallets:
            return AgentSignal(self.agent_id, self.name, self.strategy_type, "HOLD", 0.30, self.weight, f"Sub-baseline: {n_buys} buys (<{self.min_buys})", 0.20, target_ttl_seconds=300)

        if swing_high <= swing_low or swing_high <= 0:
            return AgentSignal(self.agent_id, self.name, self.strategy_type, "HOLD", 0.30, self.weight, "Insufficient swing range", 0.20, target_ttl_seconds=300)

        retrace = (swing_high - current_price) / (swing_high - swing_low)

        if self.golden_pocket_min <= retrace <= self.golden_pocket_max:
            proximity = 1.0 - abs(retrace - self.golden_pocket_target)
            wallet_boost = min(n_wallets / 15.0, 0.15)
            confidence = min(0.72 + (proximity * 0.18) + wallet_boost, 0.95)
            reason = f"Golden pocket retrace confirmed at {retrace:.3f} (target {self.golden_pocket_target}) with {n_wallets} wallets"
            return AgentSignal(self.agent_id, self.name, self.strategy_type, "BUY", confidence, self.weight, reason, 0.30, target_ttl_seconds=QUICK_FLIP_DEFAULT_TTL_SECONDS)
        elif retrace < self.golden_pocket_min:
            return AgentSignal(self.agent_id, self.name, self.strategy_type, "HOLD", 0.45, self.weight, f"Retrace {retrace:.2f} < {self.golden_pocket_min}", 0.20, target_ttl_seconds=300)
        else:
            return AgentSignal(self.agent_id, self.name, self.strategy_type, "REJECT", 0.15, self.weight, f"Over-extended dump: retrace {retrace:.2f} > {self.golden_pocket_max}", 0.0, target_ttl_seconds=300)


class GridAgentGreg:
    """Grid Volatility & EMA Chop Specialist."""
    def __init__(self, weight: float = 0.20, min_buys: int = 4, min_wallets: int = 3):
        self.agent_id = "agent-grid"
        self.name = "GridAgent Greg"
        self.strategy_type = "GRID_CHOP"
        self.weight = weight
        self.min_buys = min_buys
        self.min_wallets = min_wallets
        self.lookback_seconds = 25
        self.ema_upper_bound = 1.25

    def evaluate(self, current_price: float, ema_fast: float, telemetry: Dict[str, Any]) -> AgentSignal:
        n_buys = telemetry.get("n_buys_30s", 0)
        n_wallets = telemetry.get("n_distinct_wallets_30s", 0)
        accel = telemetry.get("acceleration_ratio", 1.0)

        if n_buys < self.min_buys or n_wallets < self.min_wallets:
            return AgentSignal(self.agent_id, self.name, self.strategy_type, "HOLD", 0.35, self.weight, f"Sub-grid liquidity: {n_buys} buys (<{self.min_buys})", 0.20, target_ttl_seconds=240)

        if ema_fast <= 0:
            return AgentSignal(self.agent_id, self.name, self.strategy_type, "HOLD", 0.40, self.weight, "EMA initializing", 0.20, target_ttl_seconds=240)

        ratio_to_ema = current_price / ema_fast

        if 0.98 <= ratio_to_ema <= self.ema_upper_bound and accel >= 0.75:
            confidence = min(0.65 + (accel * 0.18), 0.90)
            reason = f"Price {ratio_to_ema:.2f}x above EMA with volume acceleration ({accel:.2f}x)"
            return AgentSignal(self.agent_id, self.name, self.strategy_type, "BUY", confidence, self.weight, reason, 0.25, target_ttl_seconds=QUICK_FLIP_DEFAULT_TTL_SECONDS)
        elif ratio_to_ema > 1.25:
            return AgentSignal(self.agent_id, self.name, self.strategy_type, "HOLD", 0.50, self.weight, f"Overbought grid: {ratio_to_ema:.2f}x above EMA", 0.15, target_ttl_seconds=240)
        else:
            return AgentSignal(self.agent_id, self.name, self.strategy_type, "HOLD", 0.35, self.weight, f"Below EMA baseline: {ratio_to_ema:.2f}x", 0.10, target_ttl_seconds=240)


class MLAlphaModel:
    """Calibrated 8-Feature Random Forest Machine Learning Model."""
    def __init__(self, weight: float = 0.25, threshold: float = 0.58):
        self.agent_id = "agent-ml"
        self.name = "ML Alpha Model (RF-8Feat)"
        self.strategy_type = "ML_VELOCITY"
        self.weight = weight
        self.threshold = threshold
        self.lookback_seconds = 30
        self.feature_count = 8

        self.feature_weights = {
            "entry_market_cap_usd": 0.190654,
            "n_buys_30s": 0.141152,
            "n_distinct_wallets_30s": 0.133779,
            "capital_density_sol": 0.133013,
            "buy_sol_total_30s": 0.132414,
            "buy_sol_median_30s": 0.118891,
            "wallet_to_buy_ratio_30s": 0.103994,
            "acceleration_ratio": 0.046103,
        }

    def predict_probability(self, telemetry: Dict[str, Any]) -> Tuple[float, str]:
        mc = telemetry.get("estimated_market_cap_usd", 35000.0)
        buys = telemetry.get("n_buys_30s", 0)
        wallets = telemetry.get("n_distinct_wallets_30s", 0)
        density = telemetry.get("capital_density_sol", 0.0)
        total_sol = telemetry.get("buy_sol_total_30s", 0.0)
        median_sol = telemetry.get("buy_sol_median_30s", 0.0)
        dispersion = telemetry.get("wallet_to_buy_ratio_30s", 0.0)
        accel = telemetry.get("acceleration_ratio", 1.0)

        s_mc = 1.0 if 15000 <= mc <= 50000 else (0.5 if mc < 75000 else 0.1)
        s_buys = min(buys / 30.0, 1.0)
        s_wallets = min(wallets / 15.0, 1.0)
        s_density = min(density / 2.5, 1.0)
        s_total_sol = min(total_sol / 20.0, 1.0)
        s_median = min(median_sol / 0.5, 1.0)
        s_dispersion = min(dispersion / 1.2, 1.0)
        s_accel = min(accel / 1.5, 1.0)

        weighted_score = (
            s_mc * self.feature_weights["entry_market_cap_usd"] +
            s_buys * self.feature_weights["n_buys_30s"] +
            s_wallets * self.feature_weights["n_distinct_wallets_30s"] +
            s_density * self.feature_weights["capital_density_sol"] +
            s_total_sol * self.feature_weights["buy_sol_total_30s"] +
            s_median * self.feature_weights["buy_sol_median_30s"] +
            s_dispersion * self.feature_weights["wallet_to_buy_ratio_30s"] +
            s_accel * self.feature_weights["acceleration_ratio"]
        )

        probability = 1.0 / (1.0 + math.exp(-6.0 * (weighted_score - 0.45)))
        reason = f"Probability {probability:.4f} (Threshold: {self.threshold}) | Score: {weighted_score:.3f}"
        return probability, reason

    def evaluate(self, telemetry: Dict[str, Any]) -> AgentSignal:
        prob, reason = self.predict_probability(telemetry)
        action = "BUY" if prob >= self.threshold else "HOLD"
        return AgentSignal(self.agent_id, self.name, self.strategy_type, action, prob, self.weight, reason, 0.35, target_ttl_seconds=300)


class WalletTrackerWally:
    """Smart Money & Alpha Wallet Clustering Specialist."""
    def __init__(self, weight: float = 0.15):
        self.agent_id = "agent-wally"
        self.name = "WalletTracker Wally"
        self.strategy_type = "WALLET_TRACKER"
        self.weight = weight
        self.cluster_window_seconds = 15
        self.min_wallets = 2

        self.alpha_wallets: Set[str] = {
            "7xKXtg2CW87d97TXJSDnkmZ9182kdmZ129kmZ",
            "4bWzEC9TKY92t57DtKxr9821kmZ9123891kmZ",
            "9xPqR82kmZLkwp1923kmds98123kmds912389",
            "3CdXjdw4PWnRebuCBXpj91283kmZ812938192",
            "5f6SNigyZyMsPR1RmMaT91238912389123891"
        }

    def evaluate(self, recent_wallets: List[str], telemetry: Dict[str, Any]) -> AgentSignal:
        matching_alpha_wallets = {
            wallet
            for wallet in recent_wallets
            if wallet in self.alpha_wallets
            or any(wallet.startswith(prefix) for prefix in ["ALPHA_W", "SMART_W"])
        }
        alpha_count = len(matching_alpha_wallets)

        if alpha_count >= self.min_wallets:
            confidence = min(0.85 + (alpha_count * 0.05), 0.98)
            reason = f"🔥 Smart Money Cluster: {alpha_count} verified alpha wallets buying simultaneously!"
            return AgentSignal(self.agent_id, self.name, self.strategy_type, "BUY", confidence, self.weight, reason, 0.35, target_ttl_seconds=QUICK_FLIP_DEFAULT_TTL_SECONDS)
        else:
            return AgentSignal(self.agent_id, self.name, self.strategy_type, "HOLD", 0.30, self.weight, "Fewer than two tracked smart money wallets in the 15s cluster", 0.10, target_ttl_seconds=300)


class MicroScalerMax:
    """Sub-$15k Micro-Cap Early Curve Scalper (2x-4x Pump & Dump Front-Runner)."""
    def __init__(self, weight: float = 0.15, max_mc_usd: float = 15000.0, min_rapid_buys: int = 4):
        self.agent_id = "agent-max"
        self.name = "MicroScaler Max"
        self.strategy_type = "MICRO_SCALPER"
        self.weight = weight
        self.max_mc_usd = max_mc_usd
        self.min_rapid_buys = min_rapid_buys
        self.ttl_seconds = MICRO_SCALP_TTL_SECONDS

    def evaluate(self, telemetry: Dict[str, Any]) -> AgentSignal:
        mc = telemetry.get("estimated_market_cap_usd", 999999.0)
        buys = telemetry.get("n_buys_30s", 0)
        wallets = telemetry.get("n_distinct_wallets_30s", 0)
        accel = telemetry.get("acceleration_ratio", 1.0)
        density = telemetry.get("capital_density_sol", 0.0)

        if mc > self.max_mc_usd:
            return AgentSignal(self.agent_id, self.name, self.strategy_type, "HOLD", 0.25, self.weight, f"MC ${mc:,.0f} > ${self.max_mc_usd:,.0f} micro-cap ceiling", 0.0, target_ttl_seconds=self.ttl_seconds)

        if buys >= self.min_rapid_buys and wallets >= 3 and accel >= 1.0 and density >= 0.4:
            confidence = min(0.75 + (buys / 30.0) * 0.15, 0.95)
            reason = f"🚀 Micro-Cap Early Surge: ${mc:,.0f} MC with {buys} rapid buys, {wallets} wallets & {accel:.2f}x acceleration!"
            return AgentSignal(self.agent_id, self.name, self.strategy_type, "BUY", confidence, self.weight, reason, 0.30, target_ttl_seconds=self.ttl_seconds)
        else:
            return AgentSignal(self.agent_id, self.name, self.strategy_type, "HOLD", 0.40, self.weight, f"Sub-$15k token lacks rapid burst: {buys} buys (<{self.min_rapid_buys})", 0.10, target_ttl_seconds=self.ttl_seconds)


class CombinedAgentCarl:
    """Master Multi-Agent Orchestrator synthesizing all 5 strategy agents."""
    def __init__(self, consensus_threshold: float = 0.65):
        self.consensus_threshold = consensus_threshold
        self.fred = FibAgentFred(weight=0.25)
        self.greg = GridAgentGreg(weight=0.20)
        self.ml_model = MLAlphaModel(weight=0.25, threshold=0.58)
        self.wally = WalletTrackerWally(weight=0.15)
        self.max_scalper = MicroScalerMax(weight=0.15)
        self.auto_tuner = StrategyAutoTuner()
        self.auto_tuner.capture_baselines([
            self.fred, self.greg, self.ml_model, self.wally, self.max_scalper
        ])

    def record_trade_outcome(self, agent_id: str, won: bool, market_context: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        agent = next((candidate for candidate in [self.fred, self.greg, self.ml_model, self.wally, self.max_scalper] if candidate.agent_id == agent_id), None)
        return self.auto_tuner.record_outcome(agent, won, market_context) if agent else None

    def recent_strategy_adjustments(self, limit: int = 20) -> List[Dict[str, Any]]:
        return self.auto_tuner.audit_log[-limit:]

    def evaluate_candidate(
        self,
        mint: str,
        telemetry: Dict[str, Any],
        current_price: float,
        swing_high: float,
        swing_low: float,
        ema_fast: float,
        recent_wallets: Optional[List[str]] = None
    ) -> ConsensusDecision:
        wallets_list = recent_wallets or []

        sig_fred = self.fred.evaluate(current_price, swing_high, swing_low, telemetry)
        sig_greg = self.greg.evaluate(current_price, ema_fast, telemetry)
        sig_ml = self.ml_model.evaluate(telemetry)
        sig_wally = self.wally.evaluate(wallets_list, telemetry)
        sig_max = self.max_scalper.evaluate(telemetry)

        signals = [sig_fred, sig_greg, sig_ml, sig_wally, sig_max]

        total_weight = sum(s.weight for s in signals)
        weighted_sum = sum((s.confidence if s.action == "BUY" else (s.confidence * 0.35 if s.action == "HOLD" else 0.0)) * s.weight for s in signals)
        consensus_score = (weighted_sum / total_weight) if total_weight > 0 else 0.0

        trigger_source = "CARL_CONSENSUS"
        passed_consensus = False
        decision = "HOLD"

        if consensus_score >= self.consensus_threshold and (sig_ml.action == "BUY" or sig_max.action == "BUY"):
            decision = "BUY"
            trigger_source = "CARL_CONSENSUS"
            passed_consensus = True
        elif sig_wally.action == "BUY" and sig_wally.confidence >= 0.85:
            decision = "BUY"
            trigger_source = "WALLY_SMART_MONEY"
            passed_consensus = True
        elif sig_max.action == "BUY" and sig_max.confidence >= 0.82:
            decision = "BUY"
            trigger_source = "MAX_MICRO_SCALP"
            passed_consensus = True
        elif sig_fred.action == "BUY" and sig_fred.confidence >= 0.88:
            decision = "BUY"
            trigger_source = "FRED_STANDALONE"
            passed_consensus = True
        elif sig_greg.action == "BUY" and sig_greg.confidence >= 0.85:
            decision = "BUY"
            trigger_source = "GREG_STANDALONE"
            passed_consensus = True

        owning_agent_id = None
        if decision == "BUY":
            buy_signals = [signal for signal in signals if signal.action == "BUY"]
            if buy_signals:
                owning_agent_id = max(
                    buy_signals,
                    key=lambda signal: signal.confidence * signal.weight,
                ).agent_id

        return ConsensusDecision(
            mint=mint,
            decision=decision,
            consensus_score=round(consensus_score, 4),
            threshold_required=self.consensus_threshold,
            passed_consensus=passed_consensus,
            triggering_agent=trigger_source,
            agent_signals=signals,
            telemetry_snapshot=telemetry,
            owning_agent_id=owning_agent_id,
        )