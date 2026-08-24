# Shadow-only agent runbook

This repo adds a shadow-only scoring scaffold that is intentionally designed to avoid live execution. The default operating policy is:

- SHADOW_MODE=true
- ENABLE_LIVE_ORDERS=false
- no direct live-order execution from new agent code

## Files added

- src/agents/agent_interface.py
- src/agents/fib_agent.py
- src/agents/grid_agent.py
- src/agents/agent_registry.py
- src/scoring/base_scoring.py
- src/adapters/agent_telemetry_writer.py
- src/adapters/ticks_to_ohlcv.py
- src/execution/order_manager.py
- tests/test_agents_and_scoring.py
- config.example.json
- .github/workflows/ci-shadow-tests.yml

## How to run tests

```bash
python -m pytest tests/test_agents_and_scoring.py -q
```

## Shadow run instructions

1. Keep SHADOW_MODE=true.
2. Keep ENABLE_LIVE_ORDERS=false.
3. Run the agent suite with unit tests only.
4. Review telemetry output in `.shadow/agent_telemetry.jsonl`.
5. Run in shadow-review mode for 72 hours recommended before enabling any live execution.

## Human approval checklist

- [ ] SHADOW_MODE remains true
- [ ] ENABLE_LIVE_ORDERS remains false
- [ ] All scans remain read-only and no live order paths are enabled
- [ ] Unit tests pass without network access
- [ ] Human reviewer approves the shadow-only launch

Exact one-line approval template:

APPROVAL: Shadow-only release approved by <name> on <date>; live execution remains disabled and SHADOW_MODE=true.

## Safety rules

- No existing runtime or risk files are modified.
- New code defaults to shadow mode.
- No secrets are included in any sample config or documentation.
