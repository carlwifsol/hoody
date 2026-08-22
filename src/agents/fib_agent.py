from __future__ import annotations

from typing import Any, Dict

from src.agents.agent_interface import AgentDecision, AgentInterface
from src.scoring.base_scoring import BaseScoringModel


class FibAgent(AgentInterface):
    """Shadow-only Fibonacci agent that scores retracement alignment."""

    def __init__(self, threshold: float = 0.6, shadow_mode: bool | None = None, scoring_model: BaseScoringModel | None = None):
        super().__init__(name="fib_agent", threshold=threshold, shadow_mode=shadow_mode)
        self.scoring_model = scoring_model or BaseScoringModel(threshold=threshold, shadow_mode=self.shadow_mode)

    def evaluate(self, telemetry: Dict[str, Any]) -> AgentDecision:
        confidence = float(telemetry.get("confidence", 0.0))
        fib_alignment = float(telemetry.get("fib_alignment", 0.0))
        signal_score = float(telemetry.get("signal_score", confidence + fib_alignment))
        score = self.scoring_model.evaluate({"signal_score": signal_score, "confidence": confidence, "fib_alignment": fib_alignment})

        accepted = bool(score.passed and self.live_execution_disabled)
        reason = "fib alignment accepted for shadow review" if accepted else score.reason
        return AgentDecision(accepted=accepted, score=score.score, reason=reason, metadata={"agent": self.name, "fib_alignment": fib_alignment})
