"""Shadow-only agent framework for Hoody scoring experiments."""

from .agent_interface import AgentDecision, AgentInterface
from .fib_agent import FibAgent
from .grid_agent import GridAgent
from .combined_agent import CombinedAgent
from .agent_registry import AgentRegistry, build_default_registry

__all__ = [
    "AgentDecision",
    "AgentInterface",
    "FibAgent",
    "GridAgent",
    "CombinedAgent",
    "AgentRegistry",
    "build_default_registry",
]
