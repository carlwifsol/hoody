---
name: review-hoody-bot
description: Review or debug the Hoody trading bot runtime, especially swarm_worker.py and its live execution path.
---

# Review Hoody Bot

Use this skill when reviewing, debugging, or explaining the Hoody trading bot.

## First files to inspect

1. [swarm_worker.py](../../swarm_worker.py)
2. [live_main.py](../../live_main.py)
3. [live_ml_listener.py](../../live_ml_listener.py)
4. [config.json](../../config.json)

Then inspect any other file needed to confirm the runtime path.

## What to check

- How `SwarmWorkerAgent` gates trades
- Whether live execution actually uses the worker's admission logic
- Whether threshold values come from one source or several conflicting sources
- Whether the runtime can start cleanly
- Whether trade release uses the right state field or helper

## Common Hoody pitfalls

- `SwarmWorkerAgent.active_trades` is a dictionary; there is no single `active_trade` slot.
- `live_main.py` may call `predict_probability` directly and bypass the worker.
- Config thresholds can drift from hardcoded runtime cutoffs.
- Shadow/reporting code can look active while not affecting live trades.

## Output format

1. What this part of the bot does
2. Important findings
3. Trading-risk implications
4. Recommended next step
5. Code changes made, if any

## Learnings

- Prompt files are useful for local slash commands, but Agent Host does not use them. Keep a skill for reusable automation you want available in Copilot agent workflows.
- When reviewing Hoody, always verify the actual execution path in `live_main.py`; a helper in `swarm_worker.py` may exist without being wired into live entry decisions.

