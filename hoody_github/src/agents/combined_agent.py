from __future__ import annotations

from typing import Any, Dict, Optional

from src.agents.agent_interface import AgentDecision, AgentInterface
from src.scoring.base_scoring import BaseScoringModel


class CombinedAgent(AgentInterface):
    """
    CombinedAgent Carl: Master multi-agent consensus orchestrator.
    Synthesizes Fibonacci retracement triggers (Fred), Grid volatility bounds (Greg),
    and Random Forest 8-feature ML alpha probability (>= 0.60 threshold).
    """

    def __init__(
        self,
        threshold: float = 0.60,
        strict_threshold: float = 0.85,
        shadow_mode: Optional[bool] = None,
        scoring_model: Optional[BaseScoringModel] = None,
    ):
        super().__init__(name="combined_agent", threshold=threshold, shadow_mode=shadow_mode)
        self.strict_threshold = strict_threshold
        self.alias = "Carl"
        self.scoring_model = scoring_model or BaseScoringModel(threshold=threshold, shadow_mode=self.shadow_mode)

    def evaluate(self, telemetry: Dict[str, Any]) -> AgentDecision:
        # Extract components
        ml_prob = float(telemetry.get("candidate_model_probability", telemetry.get("ml_probability", 0.0)))
        fib_alignment = float(telemetry.get("fib_alignment", 0.0))
        volatility = float(telemetry.get("volatility", 0.0))
        trend_strength = float(telemetry.get("trend_strength", 0.0))
        capital_density = float(telemetry.get("capital_density_sol", 0.0))
        wallet_dispersion = float(telemetry.get("wallet_dispersion", 0.0))
        current_pnl_pct = float(telemetry.get("pnl_pct", 0.0))

        # Multi-agent consensus weighted score: 35% Fib + 35% Grid + 30% ML Alpha
        fib_component = max(0.0, min(1.0, fib_alignment))
        grid_component = max(0.0, min(1.0, (volatility + trend_strength) / 2.0))
        ml_component = max(0.0, min(1.0, ml_prob))

        consensus_score = (0.35 * fib_component) + (0.35 * grid_component) + (0.30 * ml_component)

        # Baseline gate verification
        n_buys = int(telemetry.get("n_buys_30s", 0))
        passes_admission = n_buys >= 8 or consensus_score >= self.threshold or ml_prob >= 0.60
        is_high_conviction = consensus_score >= self.strict_threshold

        # Direct Action Mapping: BUY, HOLD, SELL, TAKE_PROFIT
        if current_pnl_pct >= 25.0:
            action = "TAKE_PROFIT"
            reason = f"Carl consensus Take-Profit (+{current_pnl_pct:.1f}% >= 25.0% Target)"
            accepted = True
        elif current_pnl_pct <= -10.0:
            action = "SELL"
            reason = f"Carl consensus Stop-Loss triggered (PnL {current_pnl_pct:.1f}% <= -10.0% Max Drawdown)"
            accepted = True
        elif passes_admission and (consensus_score >= self.threshold or ml_prob >= 0.60 or fib_component >= 0.6):
            action = "BUY"
            reason = (
                f"Carl consensus high-conviction BUY (Score {consensus_score:.3f} >= {self.strict_threshold})"
                if is_high_conviction
                else f"Carl consensus BUY passed (Score {consensus_score:.3f}, ML Prob {ml_prob:.3f})"
            )
            accepted = True
        else:
            action = "HOLD"
            reason = f"Carl consensus holding (Score {consensus_score:.3f} below threshold {self.threshold})"
            accepted = False

        return AgentDecision(
            accepted=accepted,
            score=consensus_score,
            action=action,
            reason=reason,
            metadata={
                "agent": self.name,
                "alias": self.alias,
                "action": action,
                "consensus_score": consensus_score,
                "ml_probability": ml_prob,
                "fib_component": fib_component,
                "grid_component": grid_component,
                "high_conviction": is_high_conviction,
                "capital_density_sol": capital_density,
                "wallet_dispersion": wallet_dispersion,
            },
        )

