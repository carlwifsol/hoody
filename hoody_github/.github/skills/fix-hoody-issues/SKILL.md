---
name: fix-hoody-issues
description: Fix Hoody trading bot issues safely, with surgical code changes and validation.
---

# Fix Hoody Issues

Use this skill when the user wants code changes, bug fixes, or runtime repairs in the Hoody trading bot.

## First files to inspect

1. [swarm_worker.py](../../swarm_worker.py)
2. [live_main.py](../../live_main.py)
3. [live_ml_listener.py](../../live_ml_listener.py)
4. [config.json](../../config.json)

Then inspect any other file needed to confirm the fix end-to-end.

## Fixing rules

- Fix the real runtime path, not just helper code.
- Keep edits small and targeted.
- Preserve existing behavior unless the user asked to change it.
- Do not leave dead code paths that look active but are never called.
- If a helper exists but `live_main.py` does not use it, either wire it in intentionally or explain why it should stay unused.
- If a threshold exists in multiple places, consolidate it or clearly define the source of truth.

## Hoody-specific checks

- `SwarmWorkerAgent.active_trades` must be updated through its own helpers or dictionary logic.
- Live entry decisions must be traced from `live_main.py` to the actual scoring function.
- A compile or syntax break in the runtime file takes priority over all other fixes.
- Any trade-release fix must match the state structure the worker really uses.

## Safe change procedure

1. Reproduce or identify the bug in the exact file and function.
2. Trace the call path across runtime files.
3. Make the smallest correct edit.
4. Validate with the smallest existing test, lint, or run command that covers the change.
5. Re-read the changed code to confirm the fix matches the intent.

## Output format

1. What was broken
2. What changed
3. How it was validated
4. Remaining risks

## Learnings

- The Hoody worker can contain useful logic that is not actually live unless `live_main.py` calls it.
- Fixes should prefer the runtime authority path first, then helpers, to avoid repairing the wrong layer.

