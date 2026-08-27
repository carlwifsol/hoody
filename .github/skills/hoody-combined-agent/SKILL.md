---
name: hoody-combined-agent
description: Run and tune the CombinedFibonacciGrid live agent with outcome-based 2x+ take-profit tracking and per-run evidence collection.
---

# Hoody Combined Agent

Use this skill when running or tuning only the CombinedFibonacciGrid strategy in live paper mode.

## Runtime hooks

- Decision logic: [swarm_worker.py](../../swarm_worker.py)
- Runtime loop: [live_main.py](../../live_main.py)
- Tuning controls: [config.json](../../config.json)
- Reward signal: [ml_execution_ledger.jsonl](../../ml_execution_ledger.jsonl)

## Session setup

1. Set `GLOBAL_SETTINGS.STRATEGY_TEST_AGENT` to `combined` in [config.json](../../config.json).
2. Keep `AGENT_SELF_TUNING.enabled` set to `true`.
3. Run `python live_main.py --id Alpha --offset 0.0`.

## Evidence required

- `[WS_CONNECT] handshake successful` appears in runtime logs.
- Position-open events appear for candidates selected during the run.
- Terminal outcomes are recorded with `selected_agent`, `entry_price`, `exit_price`, and `trade_multiple`.

## KPI focus

- Count of exits with `trade_multiple >= 2.0`.
- Count of exits with `trade_multiple >= 5.0`.
- STOP_LOSS vs TTL_STALE mix.
- Average realized multiple for Combined-selected trades.
