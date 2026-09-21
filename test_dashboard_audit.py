"""Integration smoke test for the Python bridge dashboard telemetry contract."""

from __future__ import annotations

import asyncio
import base64
import json
import os
import tempfile
from pathlib import Path

import websockets

from main_bot import HoodyMasterBot
from module_3_signal_engine import StrategyAutoTuner


async def run_audit() -> None:
    os.environ["HOODY_TEST_MODE"] = "1"
    bot = HoodyMasterBot(shadow_mode=True, bridge_port=0)
    bot.execution_guard._execution_delay = lambda: None

    with tempfile.TemporaryDirectory() as directory:
        audit_dir = Path(directory)
        bot.signal_engine.auto_tuner = StrategyAutoTuner(
            audit_dir / "agent_strategy_audit.json",
            audit_dir / "agent_strategy_audit.csv",
        )
        captured = []

        async with websockets.serve(bot._ws_bridge_handler, "localhost", 0) as server:
            assigned_port = server.sockets[0].getsockname()[1]
            async with websockets.connect(f"ws://localhost:{assigned_port}") as client:
                await client.recv()

                for index in range(5):
                    mint_bytes = bytes([index + 1]) * 32
                    event_bytes = b"\x00" * 8 + mint_bytes + (500_000_000).to_bytes(8, "little") + b"\x00" * 65
                    await client.send(json.dumps({
                        "type": "simulated_trade",
                        "source": "pump.fun",
                        "event_type": "BUY",
                        "signature": f"dashboard-test-{index}",
                        "raw_logs": ["Program data: " + base64.b64encode(event_bytes).decode("ascii")],
                    }))
                    while True:
                        frame = json.loads(await client.recv())
                        if frame.get("type") == "telemetry_update":
                            captured.append(frame)
                            break

                agent_ids = ("agent-fib", "agent-grid", "agent-ml", "agent-wally", "agent-max")
                opened_positions = []
                for index, agent_id in enumerate(agent_ids):
                    token = f"0xTEST{index:02d}"
                    position = bot.execution_guard.open_position(
                        mint=token,
                        signal_price=0.0000035,
                        entry_market_cap_usd=38_000.0,
                        agent_id=agent_id,
                        strategy_source="DASHBOARD_AUDIT",
                        allocation_sol=0.02,
                    )
                    assert position is not None
                    opened_positions.append(position)
                    bot.token_price_tracker[token] = position.effective_entry_price * 2.1
                    bot.execution_guard.update_price_tick(token, bot.token_price_tracker[token])

                # Complete each shadow trade after TP1 so the audit proves the
                # close path and outcome accounting, not only position opening.
                for position in opened_positions:
                    bot.execution_guard.update_price_tick(
                        position.mint,
                        position.effective_entry_price * 1.05,
                    )

                for _ in range(3):
                    bot.signal_engine.record_trade_outcome(
                        "agent-fib", False, {"source": "dashboard_audit", "regime": "tp1_test"}
                    )
                await asyncio.sleep(0)

        assert len(captured) == 5
        for payload in captured:
            assert payload["type"] == "telemetry_update"
            assert {"portfolio", "agents", "positions", "strategy_adjustments"}.issubset(payload)
            assert len(payload["agents"]) == 5
            assert payload["portfolio"]["currency"] == "SOL"

        assert len(bot.signal_engine.recent_strategy_adjustments()) == 1
        assert (audit_dir / "agent_strategy_audit.json").exists()
        assert (audit_dir / "agent_strategy_audit.csv").exists()
        portfolio = bot.execution_guard.portfolio
        assert portfolio.total_trades_count == 5
        assert not portfolio.open_positions
        assert {agent.agent_id for agent in portfolio.agent_portfolios.values() if agent.trades_completed} == set(agent_ids)
        assert all(agent.total_trades_count == 1 for agent in portfolio.agent_portfolios.values())
        print("dashboard audit passed: 5 bridge agents, 5 completed shadow trades, TP1 ticks, SOL history, and tuner audit verified")
        for agent_id in agent_ids:
            agent = portfolio.agent_portfolios[agent_id]
            print(f"  proof {agent_id}: completed={agent.trades_completed} wins={agent.winning_trades_count} losses={agent.losing_trades_count} liquid={agent.liquid_balance_sol:.4f} SOL")


if __name__ == "__main__":
    asyncio.run(run_audit())
