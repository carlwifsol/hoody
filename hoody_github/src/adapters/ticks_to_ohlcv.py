from __future__ import annotations

from collections import defaultdict
from typing import Any, Dict, Iterable, List


def ticks_to_ohlcv(ticks: Iterable[Dict[str, Any]], interval_seconds: int = 60) -> List[Dict[str, Any]]:
    """Aggregate tick data into OHLCV buckets without touching live execution code."""

    buckets: Dict[int, Dict[str, Any]] = {}
    for tick in ticks:
        timestamp = float(tick.get("timestamp", 0.0))
        bucket_start = int(timestamp // interval_seconds) * interval_seconds
        current = buckets.setdefault(
            bucket_start,
            {
                "time": bucket_start,
                "open": float(tick.get("price", 0.0)),
                "high": float(tick.get("price", 0.0)),
                "low": float(tick.get("price", 0.0)),
                "close": float(tick.get("price", 0.0)),
                "volume": 0.0,
            },
        )
        price = float(tick.get("price", current["close"]))
        current["high"] = max(current["high"], price)
        current["low"] = min(current["low"], price)
        current["close"] = price
        current["volume"] += float(tick.get("volume", 0.0))

    return [
        {
            "time": bucket["time"],
            "open": bucket["open"],
            "high": bucket["high"],
            "low": bucket["low"],
            "close": bucket["close"],
            "volume": bucket["volume"],
        }
        for bucket in sorted(buckets.values(), key=lambda item: item["time"])
    ]
