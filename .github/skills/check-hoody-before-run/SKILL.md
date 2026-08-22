---
name: check-hoody-before-run
description: Run a read-only preflight safety check before launching the Hoody trading bot.
---

# Check Hoody Before Run

Use this skill before starting the Hoody bot or any live trading path.

This is a read-only safety check. It may run syntax checking, JSON validation, and dry-run inspection, but it must not mutate files, delete logs, trigger live bot behavior, or change bot state.

## Required files to inspect

1. [swarm_worker.py](../../swarm_worker.py)
2. [live_main.py](../../live_main.py)
3. [live_ml_listener.py](../../live_ml_listener.py)
4. [config.json](../../config.json)
5. [candidate_outcomes_ranker.py](../../candidate_outcomes_ranker.py)

Then inspect any other relevant file needed to confirm readiness, such as recent logs or runtime artifacts.

## /plan and /goals

This skill should operate in explicit stages.

### /plan

1. Verify the runtime files exist and parse cleanly.
2. Confirm the config file loads and contains required keys.
3. Confirm the live execution path is internally consistent.
4. Check for obvious blockers such as syntax errors, missing imports, bad thresholds, or mismatched state names.
5. Check whether the bot is safe to run in dry-run or paper mode only.
6. Report readiness, blockers, or required fixes with exact file references.

### /goals

- Confirm the bot will not crash immediately on startup.
- Confirm the live runtime path is wired correctly.
- Confirm the config and runtime logic are aligned.
- Confirm there are no obvious high-risk blockers before launch.
- Keep all validation read-only and non-destructive.

## Allowed checks

The skill may run these kinds of commands only:

- Python syntax checks such as `python -m py_compile ...`
- JSON parse validation for `config.json`
- file existence and import checks
- static inspection of relevant modules
- dry-run inspection of runtime logic without invoking live trade behavior
- log inspection for recent startup or runtime errors

## Forbidden actions

This skill must not:

- write files
- delete logs
- modify config values
- start the bot
- trigger market data streams
- trigger live execution or paper trading actions
- change state in storage or ledger files
- clear or reset active positions

## Safe output format

1. Plan
2. Current goals
3. Validation results
4. Blockers or warnings
5. Ready to run or not ready
6. Exact next step recommendation

## Decision logic

- If syntax fails, stop and report it as a blocker.
- If config is malformed or missing required sections, stop and report it as a blocker.
- If the live runtime path does not line up with the real decision flow, stop and report it as a blocker.
- If a risky or ambiguous state exists, report it and say why it should not be launched yet.
- Only declare ready when the checks are green and the runtime path is internally consistent.

## Learnings

- Before any runtime launch, the bot should be checked in a read-only preflight mode so safety failures are caught before state changes.
- In Hoody, a dry-run check is valuable because the runtime path is split across multiple files and some logic exists without being truly active in live execution.
- The `check-hoody-before-run` skill should emphasize proof, blockers, and clear next actions instead of guessing about readiness.
