"""24-Hour Agent ROI Drawdown Alert Trigger Service.

Monitors rolling 24-hour return metrics for FibAgent Fred, GridAgent Greg, and CombinedAgent Carl.
Fires an immediate alert if any agent experiences a drawdown of >= 10.0% from its 24-hour peak ROI.
"""

from __future__ import annotations

import logging
import time
from dataclasses import dataclass, field
from typing import Callable, Dict, List, Optional

try:
    from src.telegram_notifier import notify_agent_drawdown
except ImportError:
    try:
        from telegram_notifier import notify_agent_drawdown  # type: ignore
    except ImportError:
        def notify_agent_drawdown(*args, **kwargs): pass  # type: ignore

logger = logging.getLogger("risk.drawdown_trigger")


@dataclass
class AgentRoiPoint:
    timestamp: float
    roi_pct: float


@dataclass
class AgentDrawdownState:
    agent_id: str
    agent_name: str
    history_24h: List[AgentRoiPoint] = field(default_factory=list)
    peak_roi_24h: float = 0.0
    last_roi: float = 0.0
    last_alert_timestamp: float = 0.0


class AgentDrawdownMonitor:
    """
    Monitors 24h rolling ROI and detects >= 10% drawdowns across all trading agents.
    """

    def __init__(
        self,
        threshold_pct: float = 10.0,
        retention_window_seconds: float = 86400.0,  # 24 hours
        alert_throttle_seconds: float = 900.0,      # 15 minutes
        on_alert_callback: Optional[Callable[[Dict], None]] = None,
    ):
        self.threshold_pct = float(threshold_pct)
        self.retention_window_seconds = float(retention_window_seconds)
        self.alert_throttle_seconds = float(alert_throttle_seconds)
        self.on_alert_callback = on_alert_callback
        self.agents: Dict[str, AgentDrawdownState] = {
            "agent-fib": AgentDrawdownState(agent_id="agent-fib", agent_name="FibAgent Fred"),
            "agent-grid": AgentDrawdownState(agent_id="agent-grid", agent_name="GridAgent Greg"),
            "agent-combined": AgentDrawdownState(agent_id="agent-combined", agent_name="CombinedAgent Carl"),
        }

    def record_roi_point(
        self,
        agent_id: str,
        current_roi_pct: float,
        agent_name: Optional[str] = None,
        timestamp: Optional[float] = None,
    ) -> Optional[Dict]:
        """
        Records a new ROI observation for an agent and checks if 10%+ 24h drawdown has occurred.
        Returns alert payload dict if triggered, otherwise None.
        """
        now = timestamp or time.time()
        agent_key = agent_id.lower()

        if agent_key not in self.agents:
            self.agents[agent_key] = AgentDrawdownState(
                agent_id=agent_key,
                agent_name=agent_name or agent_id,
            )

        state = self.agents[agent_key]
        if agent_name and not state.agent_name:
            state.agent_name = agent_name

        state.last_roi = float(current_roi_pct)
        state.history_24h.append(AgentRoiPoint(timestamp=now, roi_pct=state.last_roi))

        # Prune older than 24h
        cutoff = now - self.retention_window_seconds
        state.history_24h = [p for p in state.history_24h if p.timestamp >= cutoff]

        # Calculate peak in 24h window
        peak_roi = max((p.roi_pct for p in state.history_24h), default=state.last_roi)
        state.peak_roi_24h = peak_roi

        drawdown_pct = peak_roi - state.last_roi

        if drawdown_pct >= self.threshold_pct:
            time_since_last_alert = now - state.last_alert_timestamp
            if time_since_last_alert >= self.alert_throttle_seconds:
                state.last_alert_timestamp = now
                alert_payload = {
                    "event": "AGENT_DRAWDOWN_ALERT",
                    "agent_id": state.agent_id,
                    "agent_name": state.agent_name,
                    "drawdown_pct": round(drawdown_pct, 2),
                    "threshold_pct": self.threshold_pct,
                    "current_roi_pct": round(state.last_roi, 2),
                    "peak_roi_24h_pct": round(peak_roi, 2),
                    "timestamp": now,
                }

                logger.warning(
                    f"⚠️ [DRAWDOWN_ALERT] {state.agent_name} experienced -{drawdown_pct:.2f}% drawdown "
                    f"(Peak: {peak_roi:+.2f}%, Current: {state.last_roi:+.2f}%) exceeding {self.threshold_pct}% threshold!"
                )

                # Dispatch Telegram alert
                try:
                    notify_agent_drawdown(
                        agent_name=state.agent_name,
                        drawdown_pct=drawdown_pct,
                        current_roi=state.last_roi,
                        peak_roi=peak_roi,
                        timeframe="24-hour",
                    )
                except Exception as e:
                    logger.debug(f"Drawdown telegram dispatch notice: {e}")

                if self.on_alert_callback:
                    try:
                        self.on_alert_callback(alert_payload)
                    except Exception as e:
                        logger.error(f"Drawdown callback failed: {e}")

                return alert_payload

        return None
