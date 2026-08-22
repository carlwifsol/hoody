from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Dict, List


@dataclass
class ScoringResult:
    score: float
    passed: bool
    reason: str = ""
    threshold: float = 0.6
    required_multiple: float = 2.0
    metadata: Dict[str, Any] = field(default_factory=dict)


class BaseScoringModel:
    """Minimal deterministic score model used by shadow-only agent evaluation."""

    def __init__(self, threshold: float = 0.6, required_multiple: float = 2.0, shadow_mode: bool = True):
        self.threshold = float(threshold)
        self.required_multiple = float(required_multiple)
        self.shadow_mode = bool(shadow_mode)

    def passes_2x_gate(self, score: float, threshold: float | None = None) -> bool:
        gate_threshold = float(threshold if threshold is not None else self.threshold)
        return float(score) >= (gate_threshold * self.required_multiple)

    def evaluate(self, telemetry: Dict[str, Any]) -> ScoringResult:
        score = float(telemetry.get("signal_score", 0.0))
        score = max(0.0, min(score, 10.0))
        reasons: List[str] = []

        if not self.shadow_mode:
            reasons.append("shadow mode disabled")
        if not self.passes_2x_gate(score):
            reasons.append(f"score {score:.3f} below required 2x threshold ({self.threshold * self.required_multiple:.3f})")

        passed = self.shadow_mode and self.passes_2x_gate(score)
        reason = "2x gate passed" if passed else "; ".join(reasons) if reasons else "score below threshold"
        return ScoringResult(
            score=score,
            passed=passed,
            reason=reason,
            threshold=self.threshold,
            required_multiple=self.required_multiple,
            metadata={"shadow_mode": self.shadow_mode, "signal_score": score},
        )
