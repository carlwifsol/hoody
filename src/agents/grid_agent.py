from __future__ import annotations

from typing import Any, Dict

from src.agents.agent_interface import AgentDecision, AgentInterface
from src.scoring.base_scoring import BaseScoringModel


class GridAgent(AgentInterface):
    """Shadow-only grid agent that scores momentum and volatility density."""

    def __init__(self, threshold: float = 0.6, shadow_mode: bool | None = None, scoring_model: BaseScoringModel | None = None):
        super().__init__(name="grid_agent", threshold=threshold, shadow_mode=shadow_mode)
        self.scoring_model = scoring_model or BaseScoringModel(threshold=threshold, shadow_mode=self.shadow_mode)

    def evaluate(self, telemetry: Dict[str, Any]) -> AgentDecision:
        volatility = float(telemetry.get("volatility", 0.0))
        trending = float(telemetry.get("trend_strength", 0.0))
        signal_score = float(telemetry.get("signal_score", volatility + trending))
        score = self.scoring_model.evaluate({"signal_score": signal_score, "volatility": volatility, "trend_strength": trending})

        accepted = bool(score.passed and self.live_execution_disabled)
        reason = "grid momentum accepted for shadow review" if accepted else score.reason
        return AgentDecision(accepted=accepted, score=score.score, reason=reason, metadata={"agent": self.name, "volatility": volatility, "trend_strength": trending})
