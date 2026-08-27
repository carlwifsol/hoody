from __future__ import annotations

from src.adapters.ticks_to_ohlcv import ticks_to_ohlcv
from src.agents.agent_registry import build_default_registry
from src.agents.fib_agent import FibAgent
from src.agents.grid_agent import GridAgent
from src.agents.combined_agent import CombinedAgent
from src.scoring.base_scoring import BaseScoringModel


def test_agent_registry_includes_shadow_only_agents():
    registry = build_default_registry()
    names = {agent.name for agent in registry.list_agents()}
    assert {"fib_agent", "grid_agent", "combined_agent"}.issubset(names)


def test_agent_interface_shadow_mode_defaults_to_safe_mode():
    fib = FibAgent()
    decision = fib.evaluate({"confidence": 0.8, "fib_alignment": 0.8})
    assert fib.shadow_mode is True
    assert fib.live_execution_disabled is True
    assert decision.accepted is True


def test_base_scoring_model_applies_two_x_gate():
    model = BaseScoringModel(threshold=0.6, required_multiple=2.0, shadow_mode=True)
    assert model.passes_2x_gate(1.5)
    assert not model.passes_2x_gate(1.0)
    result = model.evaluate({"signal_score": 1.5})
    assert result.passed is True


def test_grid_agent_and_ohlcv_aggregation_work_without_network():
    agent = GridAgent(threshold=0.6, shadow_mode=True)
    decision = agent.evaluate({"volatility": 0.7, "trend_strength": 0.8, "signal_score": 1.7})
    assert decision.accepted is True

    ticks = [
        {"timestamp": 0, "price": 100.0, "volume": 1.0},
        {"timestamp": 30, "price": 105.0, "volume": 2.0},
        {"timestamp": 60, "price": 108.0, "volume": 3.0},
    ]
    data = ticks_to_ohlcv(ticks, interval_seconds=60)
    assert len(data) == 2
    assert data[0]["open"] == 100.0
    assert data[1]["close"] == 108.0


def test_combined_agent_carl_consensus_evaluation():
    carl = CombinedAgent(threshold=0.60, strict_threshold=0.80, shadow_mode=True)
    decision = carl.evaluate({
        "candidate_model_probability": 0.88,
        "fib_alignment": 0.85,
        "volatility": 0.75,
        "trend_strength": 0.80,
        "n_buys_30s": 14,
        "capital_density_sol": 2.1,
        "wallet_dispersion": 0.55,
    })
    assert carl.shadow_mode is True
    assert carl.live_execution_disabled is True
    assert decision.accepted is True
    assert decision.score >= 0.60
    assert decision.metadata["alias"] == "Carl"
    assert decision.metadata["high_conviction"] is True

