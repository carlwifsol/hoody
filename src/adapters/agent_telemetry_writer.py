from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict, Optional


def write_agent_telemetry(payload: Dict[str, Any], target_path: Optional[str | Path] = None) -> str:
    """Append a shadow-only telemetry event to a JSONL file."""

    path = Path(target_path) if target_path is not None else Path(".shadow/agent_telemetry.jsonl")
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", encoding="utf-8") as handle:
        handle.write(json.dumps(payload, sort_keys=True) + "\n")
    return str(path)
