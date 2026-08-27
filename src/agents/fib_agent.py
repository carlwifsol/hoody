from __future__ import annotations

from typing import Any, Dict

from src.agents.agent_interface import AgentDecision, AgentInterface
from src.scoring.base_scoring import BaseScoringModel


class FibAgent(AgentInterface):
    """Fibonacci agent that executes BUY at golden pocket retracements, HOLDs during trend, and SELLs on breakdown."""

    def __init__(self, threshold: float = 0.6, shadow_mode: bool | None = None, scoring_model: BaseScoringModel | None = None):
        super().__init__(name="fib_agent", threshold=threshold, shadow_mode=shadow_mode)
        self.scoring_model = scoring_model or BaseScoringModel(threshold=threshold, shadow_mode=self.shadow_mode)

    def evaluate(self, telemetry: Dict[str, Any]) -> AgentDecision:
        confidence = float(telemetry.get("confidence", 0.0))
        fib_alignment = float(telemetry.get("fib_alignment", 0.0))
        signal_score = float(telemetry.get("signal_score", confidence + fib_alignment))
        score = self.scoring_model.evaluate({"signal_score": signal_score, "confidence": confidence, "fib_alignment": fib_alignment})

        current_pnl_pct = float(telemetry.get("pnl_pct", 0.0))
        fib_ratio = float(telemetry.get("fib_ratio", 0.618))

        # Direct Action Mapping: BUY, HOLD, SELL, TAKE_PROFIT
        if current_pnl_pct >= 25.0:
            action = "TAKE_PROFIT"
            reason = f"Fib target hit (+{current_pnl_pct:.1f}% >= 25% TP target)"
            accepted = True
        elif current_pnl_pct <= -12.0 or fib_alignment < -0.5:
            action = "SELL"
            reason = f"Fib breakdown level breached (PnL {current_pnl_pct:.1f}%)"
            accepted = True
        elif score.passed or fib_alignment >= 0.5 or (0.55 <= fib_ratio <= 0.68 and confidence >= 0.5):
            action = "BUY"
            reason = f"Fibonacci 0.618 golden pocket confluence (score {score.score:.2f}, alignment {fib_alignment:.2f})"
            accepted = True
        else:
            action = "HOLD"
            reason = f"Fibonacci alignment holding (score {score.score:.2f})"
            accepted = False

        return AgentDecision(
            accepted=accepted,
            score=score.score,
            action=action,
            reason=reason,
            metadata={"agent": self.name, "fib_alignment": fib_alignment, "fib_ratio": fib_ratio, "action": action}
        )

