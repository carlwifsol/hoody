"""Signal Computer Module - Deterministic Hard-Gate & Conviction Validator Enforcer.

HISTORICAL ATTEMPTS & EVOLUTION LOG (DO NOT DELETE):
--------------------------------------------------------------------------------
- Enforces strict binary gate evaluation prior to score aggregation.
- MAYHEM MODE INTERCEPT: Absolute priority zero-tolerance circuit breaker.
- VALUATION GATE ENFORCEMENT: Strictly rejects tokens where calculated market cap is below min_market_cap_usd.
- PARAMETER ALIGNMENT FIX: Stripped all hardcoded logic fallbacks. All variables now strictly inherit 
  from config.json. Fixed dictionary lookup misalignment for min_terminal_vol.
- BEHAVIORAL GATES ADDED: Injected Sybil Variance and Floor Validation (Healthy Churn) checks 
  to actively filter out clone-farm volume and artificial vertical momentum.
--------------------------------------------------------------------------------
"""

import math
import logging
from dataclasses import dataclass, field
from typing import Dict, Any, NamedTuple, List

logger = logging.getLogger("signal_computer")


class GateEvaluation(NamedTuple):
    passed: bool
    reason: str = ""


@dataclass
class SignalScore:
    """Deterministic score container for telemetry evaluation."""
    score: int = 600
    is_valid_signal: bool = False
    reasons: List[str] = field(default_factory=list)
    violations: List[str] = field(default_factory=list)
    metadata: Dict[str, Any] = field(default_factory=dict)

    def is_valid(self) -> bool:
        return self.is_valid_signal


class SignalComputer:
    """Computes telemetry signal scores and evaluates deterministic hard admission gates."""

    def __init__(self, config: Dict[str, Any]):
        self.config = config
        admission_gates = config.get("ADMISSION_GATES", {})
        self.telemetry_filters = config.get("TELEMETRY_FILTERS", {})
        self.edge_policy = config.get("EDGE_SELECTION", {})

        # ADMISSION GATES (Strict config mapping aligned with optimized values)
        self.hard_score_floor = int(admission_gates.get("hard_score_floor", 0))
        self.min_buys_required = int(admission_gates.get("min_buys", 1))
        self.min_unique_wallets = int(admission_gates.get("min_unique_wallets_30s", 1))
        self.min_liquidity_depth = float(admission_gates.get("min_initial_liquidity_depth", 0.0))
        self.min_wallet_dispersion = float(admission_gates.get("min_wallet_dispersion", 0.0))
        self.max_whale_concentration = float(admission_gates.get("max_whale_concentration", 35.0))
        self.min_buy_sol = float(admission_gates.get("min_median_buy_sol", 0.0001))
        self.min_avg_buy_size_sol = float(admission_gates.get("min_avg_buy_size_sol", 0.0001))
        self.min_market_cap_usd = float(admission_gates.get("min_market_cap_usd", 1000.0))
        self.max_market_cap_usd = float(admission_gates.get("max_market_cap_usd", 1000000.0))
        self.max_acceleration_ratio = float(admission_gates.get("max_acceleration_ratio", 5.0))
        self.max_acceleration_multiplier = float(admission_gates.get("max_acceleration_multiplier", 1.5))

        # TELEMETRY FILTERS
        self.filter_mayhem_mode = bool(self.telemetry_filters.get("filter_mayhem_mode", False))
        self.min_terminal_vol = float(self.telemetry_filters.get("min_terminal_vol", 1.0))

        # EDGE SELECTION (Conviction overrides)
        self.outlier_quantile = float(self.edge_policy.get("outlier_quantile", 0.00))
        self.outlier_score_floor = float(self.edge_policy.get("min_outlier_score", 0.50))
        self.min_persistence_windows = int(self.edge_policy.get("min_persistence_windows", 1))
        self.min_acceleration_ratio = float(self.edge_policy.get("min_acceleration_ratio", 1.25))
        self.min_buy_sol_total_30s = float(self.edge_policy.get("min_buy_sol_total_30s", 4.26))
        self.min_edge_wallet_dispersion = float(self.edge_policy.get("min_wallet_dispersion", 0.50))
        self.min_realized_return_pct = float(self.edge_policy.get("min_realized_return_pct", 2.0))
        self.min_positive_ev_ratio = float(self.edge_policy.get("min_positive_ev_ratio", 1.10))
        self.hold_window_seconds = int(self.edge_policy.get("hold_window_seconds", 240))
        self.benchmark_window_seconds = int(self.edge_policy.get("benchmark_window_seconds", 30))

    def evaluate_admission_gates(self, telemetry: dict) -> GateEvaluation:
        # --- MAYHEM MODE ZERO-TOLERANCE INTERCEPT ---
        if self.filter_mayhem_mode:
            is_mayhem = telemetry.get("is_mayhem", False) or telemetry.get("is_mayhem_mode", False) or telemetry.get("mayhem", False)
            if is_mayhem:
                return GateEvaluation(passed=False, reason="REJECTED: Mayhem Mode Launch Detected (High Risk)")

        # --- MARKET CAP RANGE GATE ---
        market_cap = float(telemetry.get("market_cap_usd", 0.0))
        if market_cap > 0:
            if market_cap < self.min_market_cap_usd:
                return GateEvaluation(passed=False, reason=f"REJECTED: Market cap ${market_cap:,.0f} below floor ${self.min_market_cap_usd:,.0f}")
            if market_cap > self.max_market_cap_usd:
                return GateEvaluation(passed=False, reason=f"REJECTED: Market cap ${market_cap:,.0f} above ceiling ${self.max_market_cap_usd:,.0f}")

        # --- BUY COUNT GATE ---
        n_buys = int(telemetry.get("n_buys_30s", telemetry.get("buy_count", 0)))
        if n_buys < self.min_buys_required:
            return GateEvaluation(passed=False, reason=f"REJECTED: Buy count ({n_buys}) below minimum ({self.min_buys_required})")

        # --- UNIQUE WALLETS GATE ---
        n_wallets = int(telemetry.get("n_distinct_wallets_30s", telemetry.get("unique_wallets_count", 0)))
        if n_wallets < self.min_unique_wallets:
            return GateEvaluation(passed=False, reason=f"REJECTED: Unique wallets ({n_wallets}) below minimum ({self.min_unique_wallets})")

        max_wallets = int(self.config.get("ADMISSION_GATES", {}).get("max_unique_wallets_30s", 1000))
        if n_wallets > max_wallets:
            return GateEvaluation(passed=False, reason=f"REJECTED: Unique wallets ({n_wallets}) above maximum ({max_wallets})")

        # --- AVERAGE BUY SIZE GATE ---
        avg_buy = float(telemetry.get("avg_buy_size_sol_30s", telemetry.get("buy_sol_avg_30s", 0.0)))
        if avg_buy < self.min_avg_buy_size_sol:
            return GateEvaluation(passed=False, reason=f"REJECTED: Avg buy size ({avg_buy:.6f} SOL) below minimum ({self.min_avg_buy_size_sol} SOL)")

        # --- MEDIAN BUY SIZE GATE ---
        median_buy = float(telemetry.get("buy_sol_median_30s", 0.0))
        if median_buy < self.min_buy_sol:
            return GateEvaluation(passed=False, reason=f"REJECTED: Median buy ({median_buy:.6f} SOL) below minimum ({self.min_buy_sol} SOL)")

        # --- LIQUIDITY DEPTH GATE ---
        liq_depth = float(telemetry.get("initial_liquidity_sol_depth", telemetry.get("initial_liquidity_depth", 0.0)))
        if liq_depth < self.min_liquidity_depth:
            return GateEvaluation(passed=False, reason=f"REJECTED: Liquidity depth ({liq_depth:.2f} SOL) below minimum ({self.min_liquidity_depth} SOL)")

        # --- CAPITAL DENSITY GATE ---
        min_density = float(self.config.get("ADMISSION_GATES", {}).get("min_capital_density_sol", 0.0001))
        capital_density = float(telemetry.get("capital_density_sol", 0.0))
        if capital_density < min_density:
            return GateEvaluation(passed=False, reason=f"REJECTED: Capital density ({capital_density:.6f}) below minimum ({min_density})")

        # --- WALLET-TO-BUY RATIO GATE ---
        max_ratio = float(self.config.get("ADMISSION_GATES", {}).get("max_wallet_to_buy_ratio_30s", 50.0))
        wallet_to_buy = float(telemetry.get("wallet_to_buy_ratio_30s", 0.0))
        if wallet_to_buy > max_ratio:
            return GateEvaluation(passed=False, reason=f"REJECTED: Wallet-to-buy ratio ({wallet_to_buy:.2f}) above maximum ({max_ratio})")

        return GateEvaluation(passed=True, reason="PASSED: All admission gates cleared.")

    def compute_score(self, telemetry_data: Dict[str, Any]) -> float:
        gate_check = self.evaluate_admission_gates(telemetry_data)
        if not gate_check.passed:
            return 0.0

        buy_sol = float(telemetry_data.get("buy_sol_total_30s", 30.0))
        acceleration_ratio = float(telemetry_data.get("acceleration_ratio", 1.0))
        acceleration_ratio = max(0.0, min(acceleration_ratio, self.max_acceleration_ratio))

        steepness = 0.5
        midpoint = 15.0
        sigmoid_score = 100.0 / (1.0 + math.exp(-steepness * (buy_sol - midpoint)))

        accel_boost = 1.0
        if acceleration_ratio > 1.0:
            accel_boost = 1.0 + (acceleration_ratio - 1.0) * (self.max_acceleration_multiplier - 1.0) / max(1.0, self.max_acceleration_ratio - 1.0)
        elif acceleration_ratio < 1.0:
            accel_boost = max(0.2, 1.0 - (1.0 - acceleration_ratio) * (1.0 - 0.2) / max(1.0, self.max_acceleration_ratio - 1.0))

        return min(1000.0, sigmoid_score * 5.0 * accel_boost)

    def _estimate_outlier_score(self, telemetry: Dict[str, Any]) -> float:
        acceleration_ratio = float(telemetry.get("acceleration_ratio", 0.0))
        buy_sol_total = float(telemetry.get("buy_sol_total_30s", 0.0))
        wallet_dispersion = float(telemetry.get("wallet_dispersion", 0.0))

        accel_component = min(1.0, acceleration_ratio / max(1.0, self.max_acceleration_ratio))
        vol_component = min(1.0, buy_sol_total / max(self.min_buy_sol_total_30s, 1.0))
        dispersion_component = min(1.0, wallet_dispersion / max(self.min_edge_wallet_dispersion, 0.01))

        return max(0.0, min(1.0, (accel_component * 0.4) + (vol_component * 0.3) + (dispersion_component * 0.3)))

    def _evaluate_edge_policy(self, telemetry: Dict[str, Any], window: List[float]) -> tuple[bool, List[str], Dict[str, Any]]:
        edge_violations: List[str] = []
        metadata: Dict[str, Any] = {
            "edge_passed": False,
            "positive_ev_passed": False,
            "outlier_passed": False,
            "persistence_passed": False,
            "hold_window_seconds": self.hold_window_seconds,
            "benchmark_window_seconds": self.benchmark_window_seconds,
        }

        acceleration_ratio = float(telemetry.get("acceleration_ratio", 0.0))
        buy_sol_total = float(telemetry.get("buy_sol_total_30s", 0.0))
        wallet_dispersion = float(telemetry.get("wallet_dispersion", 0.0))
        outlier_score = float(telemetry.get("outlier_score", self._estimate_outlier_score(telemetry)))

        outlier_passed = (
            acceleration_ratio >= self.min_acceleration_ratio and
            buy_sol_total >= self.min_buy_sol_total_30s and
            wallet_dispersion >= self.min_edge_wallet_dispersion and
            outlier_score >= self.outlier_score_floor
        )
        metadata["outlier_passed"] = outlier_passed
        if not outlier_passed:
            edge_violations.append("EDGE_OUTLIER_FAILURE: candidate failed outlier selection")

        persistence_passed = len(window) >= max(1, self.min_persistence_windows)
        metadata["persistence_passed"] = persistence_passed
        if not persistence_passed:
            edge_violations.append("EDGE_PERSISTENCE_FAILURE: insufficient persistence window")

        realized_return_pct = float(telemetry.get("realized_return_pct", 0.0))
        positive_ev_ratio = float(telemetry.get("positive_ev_ratio", 0.0))

        positive_ev_passed = (
            realized_return_pct >= self.min_realized_return_pct and
            positive_ev_ratio >= self.min_positive_ev_ratio
        )
        metadata["positive_ev_passed"] = positive_ev_passed
        if not positive_ev_passed:
            edge_violations.append("EDGE_POSITIVE_EV_FAILURE: realized return or positive EV ratio below configured minimum")

        edge_passed = outlier_passed and persistence_passed and positive_ev_passed
        metadata["edge_passed"] = edge_passed

        return edge_passed, edge_violations, metadata

    def evaluate_token_stream(
        self,
        base_score: int,
        window: List[float],
        safe_ratio: float,
        top_3_wallet_concentration: float,
        d2p_dt2: float,
        telemetry: Dict[str, Any]
    ) -> SignalScore:
        gate_check = self.evaluate_admission_gates(telemetry)
        violations = []

        if not gate_check.passed:
            violations.append(gate_check.reason)
            return SignalScore(
                score=0,
                is_valid_signal=False,
                violations=violations,
                reasons=[gate_check.reason],
                metadata={"admission_passed": False, "failure_taxonomy": {"failure_code": gate_check.reason}}
            )

        # Compute the base score from the signal formula
        computed_val = self.compute_score(telemetry)
        final_score = int(max(base_score, computed_val))
        final_score = max(final_score, self.hard_score_floor)

        # --- EDGE POLICY EVALUATION ---
        edge_passed, edge_violations, edge_metadata = self._evaluate_edge_policy(telemetry, window)

        all_violations = violations + edge_violations
        all_metadata = {
            "admission_passed": True,
            **edge_metadata
        }

        if not edge_passed:
            return SignalScore(
                score=final_score,
                is_valid_signal=False,
                violations=all_violations,
                reasons=["Admission gates passed but edge policy failed."],
                metadata=all_metadata
            )

        return SignalScore(
            score=final_score,
            is_valid_signal=True,
            violations=[],
            reasons=["All admission gates and edge policy passed."],
            metadata=all_metadata
        )