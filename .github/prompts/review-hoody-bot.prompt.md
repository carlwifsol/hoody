---
name: review-hoody-bot
description: Review the Hoody trading bot worker and related runtime files
argument-hint: Optional: describe the specific bug, feature, or area you want reviewed
agent: agent
---
Review the Hoody trading bot with extra attention on [swarm_worker.py](../../swarm_worker.py).

Always read these files first:
- [swarm_worker.py](../../swarm_worker.py)
- [live_main.py](../../live_main.py)
- [live_ml_listener.py](../../live_ml_listener.py)
- [config.json](../../config.json)

Then inspect any other relevant files in this workspace if they are needed to answer fully.

Instructions:
- Explain findings in plain English for a beginner.
- If you find a bug or risky behavior, point to the exact file and function involved.
- Prefer root-cause analysis over surface-level guesses.
- If code changes are requested, keep them surgical and safe.
- Call out how `SwarmWorkerAgent`, the live ML listener, and the runtime loop interact.
- Summarize any trading-risk implications separately from coding issues.

Output format:
1. What this part of the bot does
2. Important findings
3. Recommended next step
4. If code changes were made, list them clearly
