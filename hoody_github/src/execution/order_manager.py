from __future__ import annotations

import os
from dataclasses import dataclass, field
from typing import Any, Dict, Optional


@dataclass
class ShadowOrder:
    symbol: str
    side: str
    quantity: float
    mode: str = "shadow"
    metadata: Dict[str, Any] = field(default_factory=dict)


class OrderManager:
    """Shadow-only order manager that blocks live execution by default."""

    def __init__(self, shadow_mode: Optional[bool] = None, allow_live_orders: Optional[bool] = None):
        if shadow_mode is None:
            raw = os.getenv("SHADOW_MODE", "true")
            shadow_mode = str(raw).lower() not in {"0", "false", "off"}
        if allow_live_orders is None:
            allow_live_orders = os.getenv("ENABLE_LIVE_ORDERS", "false").strip().lower() in {"1", "true", "yes", "on"}
        self.shadow_mode = bool(shadow_mode)
        self.allow_live_orders = bool(allow_live_orders)

    def can_execute_live(self) -> bool:
        return bool(self.allow_live_orders and not self.shadow_mode)

    def submit(self, order: Dict[str, Any]) -> Dict[str, Any]:
        if not self.can_execute_live():
            return {
                "accepted": True,
                "mode": "shadow",
                "shadow_only": True,
                "status": "queued_for_review",
                "order": order,
                "reason": "live order execution disabled by configuration",
            }

        return {
            "accepted": True,
            "mode": "live",
            "shadow_only": False,
            "status": "submitted",
            "order": order,
        }

    def build_shadow_order(self, symbol: str, side: str, quantity: float, metadata: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        order = ShadowOrder(symbol=symbol, side=side, quantity=float(quantity), mode="shadow", metadata=metadata or {})
        return self.submit({"symbol": order.symbol, "side": order.side, "quantity": order.quantity, "metadata": order.metadata})
