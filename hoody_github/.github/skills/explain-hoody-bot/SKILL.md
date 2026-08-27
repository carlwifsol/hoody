---
name: explain-hoody-bot
description: Explain how the Hoody trading bot works in beginner-friendly language.
---

# Explain Hoody Bot

Use this skill when the user wants a plain-English explanation of the Hoody trading bot.

## First files to inspect

1. [swarm_worker.py](../../swarm_worker.py)
2. [live_main.py](../../live_main.py)
3. [live_ml_listener.py](../../live_ml_listener.py)
4. [config.json](../../config.json)

Then inspect any other file needed to explain the full flow.

## What to explain

- What each major component does
- How data moves from telemetry to a trade decision
- Where the worker, model, and runtime loop interact
- Which settings control behavior
- What the trading risks are

## Explanation rules

- Write for a beginner who knows nothing about Copilot or the bot.
- Use short, direct sentences.
- Define technical terms the first time they appear.
- Separate code behavior from trading-risk behavior.
- Point to exact files and functions when relevant.
- Avoid implying that a helper is live unless `live_main.py` actually uses it.

## Output format

1. What the bot does
2. How it works
3. What matters most
4. Trading risks
5. Next step

## Learnings

- Beginners do best when the explanation follows the real runtime path instead of the helper-only path.
- Hoody explanations should always distinguish between “exists in code” and “actually used at runtime.”

