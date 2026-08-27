from __future__ import annotations

from typing import Dict, Iterable, List

from src.agents.agent_interface import AgentInterface
from src.agents.fib_agent import FibAgent
from src.agents.grid_agent import GridAgent
from src.agents.combined_agent import CombinedAgent


class AgentRegistry:
    """Simple registry for available shadow-only agent implementations."""

    def __init__(self):
        self._agents: Dict[str, AgentInterface] = {}

    def register(self, agent: AgentInterface) -> AgentInterface:
        self._agents[agent.name] = agent
        return agent

    def get(self, name: str) -> AgentInterface:
        if name not in self._agents:
            raise KeyError(f"Unknown agent: {name}")
        return self._agents[name]

    def list_agents(self) -> List[AgentInterface]:
        return list(self._agents.values())

    def all_names(self) -> Iterable[str]:
        return tuple(self._agents.keys())


def build_default_registry() -> AgentRegistry:
    registry = AgentRegistry()
    registry.register(FibAgent())
    registry.register(GridAgent())
    registry.register(CombinedAgent())
    return registry
