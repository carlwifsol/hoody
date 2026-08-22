---
description: Hoody trading bot runtime rules for the worker, live loop, and ML listener
applyTo: '**/{swarm_worker.py,live_main.py,live_ml_listener.py,config.json}'
---

# Hoody trading bot instructions

When any of the Hoody runtime files are attached, follow these rules:

- Inspect [swarm_worker.py](../../swarm_worker.py), [live_main.py](../../live_main.py), [live_ml_listener.py](../../live_ml_listener.py), and [config.json](../../config.json) before making conclusions.
- Prefer the real runtime path over helper code. A function is only meaningful if `live_main.py` actually calls it.
- Explain issues in beginner-friendly language.
- Call out trading-risk implications separately from pure code issues.
- Keep changes surgical and safe.
- Do not assume `SwarmWorkerAgent` is the live authority unless `live_main.py` proves it.

## Learnings

- The worker can contain admission and adaptation logic that is not live unless `live_main.py` routes entry decisions through it.
- A prompt file is not the same thing as an agent skill; use a skill for reusable agent workflows that should survive local-only limitations.

