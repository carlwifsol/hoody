from __future__ import annotations

from typing import Any, Dict

from src.agents.agent_interface import AgentDecision, AgentInterface
from src.scoring.base_scoring import BaseScoringModel


class GridAgent(AgentInterface):
    """Adaptive grid market maker agent that executes BUY at lower grid bands, SELL/TP at upper bounds, and dynamic rebalances."""

    def __init__(self, threshold: float = 0.6, shadow_mode: bool | None = None, scoring_model: BaseScoringModel | None = None):
        super().__init__(name="grid_agent", threshold=threshold, shadow_mode=shadow_mode)
        self.scoring_model = scoring_model or BaseScoringModel(threshold=threshold, shadow_mode=self.shadow_mode)

    def evaluate(self, telemetry: Dict[str, Any]) -> AgentDecision:
        volatility = float(telemetry.get("volatility", 0.0))
        trending = float(telemetry.get("trend_strength", 0.0))
        grid_pos = float(telemetry.get("grid_band_position", 0.5))  # 0.0 = bottom band, 1.0 = top band
        current_pnl_pct = float(telemetry.get("pnl_pct", 0.0))

        raw_score = float(telemetry.get("signal_score", (volatility + trending) / 2.0 if (volatility or trending) else 0.0))
        signal_score = max(0.0, min(1.0, raw_score))
        score = self.scoring_model.evaluate({"signal_score": signal_score, "volatility": volatility, "trend_strength": trending})
        norm_score = max(0.0, min(1.0, score.score))

        # Direct Action Mapping: BUY, HOLD, SELL, TAKE_PROFIT
        if current_pnl_pct >= 20.0 or grid_pos >= 0.90:
            action = "TAKE_PROFIT"
            reason = f"Grid upper band boundary reached (+{current_pnl_pct:.1f}% PnL, band {grid_pos:.2f})"
            accepted = True
        elif current_pnl_pct <= -15.0 or (grid_pos < 0.05 and volatility > 0.8):
            action = "SELL"
            reason = f"Grid volatility floor breached (PnL {current_pnl_pct:.1f}%)"
            accepted = True
        elif grid_pos <= 0.35 or score.passed or trending >= 0.4:
            action = "BUY"
            reason = f"Grid entry band active (band position {grid_pos:.2f}, score {norm_score:.2f})"
            accepted = True
        else:
            action = "HOLD"
            reason = f"Grid oscillating within median bounds (band {grid_pos:.2f})"
            accepted = False

        return AgentDecision(
            accepted=accepted,
            score=norm_score,
            action=action,
            reason=reason,
            metadata={"agent": self.name, "volatility": volatility, "trend_strength": trending, "grid_pos": grid_pos, "action": action}
        )

