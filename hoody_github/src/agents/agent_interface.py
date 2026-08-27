from __future__ import annotations

import os
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any, Dict, Optional


@dataclass
class AgentDecision:
    """Outcome of an agent evaluation containing direct action orders."""

    accepted: bool
    score: float
    reason: str = ""
    action: str = "HOLD"  # BUY, HOLD, SELL, TAKE_PROFIT
    metadata: Dict[str, Any] = field(default_factory=dict)


class AgentInterface(ABC):
    """Common contract for admissible autonomous trading agents."""

    def __init__(self, name: str, threshold: float = 0.6, shadow_mode: Optional[bool] = None):
        self.name = name
        self.threshold = float(threshold)
        self.shadow_mode = shadow_mode
        if self.shadow_mode is None:
            raw = os.getenv("SHADOW_MODE", "true")
            self.shadow_mode = str(raw).lower() not in {"0", "false", "off"}

    @property
    def live_execution_disabled(self) -> bool:
        live_enabled = os.getenv("ENABLE_LIVE_ORDERS", "false").strip().lower() in {"1", "true", "yes", "on"}
        return bool(self.shadow_mode or not live_enabled)

    @abstractmethod
    def evaluate(self, telemetry: Dict[str, Any]) -> AgentDecision:
        """Return an autonomous execution decision for the supplied telemetry."""

    def should_run(self, telemetry: Dict[str, Any]) -> bool:
        decision = self.evaluate(telemetry)
        return bool(decision.accepted)

