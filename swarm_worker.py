import os
import sys
import json
import time
import argparse
import logging
from typing import Any, Dict

from live_ml_listener import LiveMLDecisionEngine


logging.basicConfig(
    level=logging.INFO,
    format=(
        "%(asctime)s [%(levelname)s] "
        "(SwarmWorker) %(message)s"
    ),
)


# --- ADD TO: swarm_worker.py (Inside SwarmWorkerAgent class) ---
from datetime import datetime, timezone

class SwarmWorkerAgent:
    def __init__(self, worker_id: str, threshold_offset: float = 0.0) -> None:
        self.worker_id = worker_id
        self.base_threshold_offset = threshold_offset
        self.dynamic_threshold_offset = threshold_offset
        self.ledger_path = "ml_execution_ledger.jsonl"
        self.config_path = "config.json"
        
        self.max_concurrent_trades = self._load_max_concurrent_trades()
        self.active_trades: Dict[str, float] = {}
        
        # --- NEW: STRATEGY SUPERVISOR SCORECARD ---
        self.strategy_scorecard = {
            "Fibonacci": {"evals": 0, "eligible": 0, "wins": 0, "losses": 0, "net_pnl": 0.0, "rejections": {}},
            "AdaptiveGrid": {"evals": 0, "eligible": 0, "wins": 0, "losses": 0, "net_pnl": 0.0, "rejections": {}},
            "VolatilityBreakout": {"evals": 0, "eligible": 0, "wins": 0, "losses": 0, "net_pnl": 0.0, "rejections": {}}
        }
        self.min_adaptation_sample = 50
        # ------------------------------------------

        self.ml_engine = LiveMLDecisionEngine(config_path=self.config_path)
        logging.info("🤖 Agent [%s] Initialized...", self.worker_id)

    def evaluate_strategies(self, telemetry: Dict[str, Any]) -> str:
        """Evaluates multiple strategies and generates runtime text feedback."""
        mint = telemetry.get("mint", "UNKNOWN")
        run_id = f"run_{int(time.time()*1000)}_{mint[:6]}"
        timestamp = datetime.now(timezone.utc).isoformat()

        # 1. Fibonacci Pullback
        self.strategy_scorecard["Fibonacci"]["evals"] += 1
        fib_status, fib_code = "DATA_INSUFFICIENT", "MISSING_CAUSAL_PIVOTS"
        fib_reason = "Missing causal OHLCV series and high/low pivots to measure impulse."
        self.strategy_scorecard["Fibonacci"]["rejections"][fib_code] = self.strategy_scorecard["Fibonacci"]["rejections"].get(fib_code, 0) + 1

        # 2. Adaptive Grid
        self.strategy_scorecard["AdaptiveGrid"]["evals"] += 1
        grid_status, grid_code = "INACTIVE", "INSUFFICIENT_HISTORY_FRESH_GRADUATION"
        grid_reason = "Fresh graduation lacks multi-candle history to confirm ranging bounds."
        self.strategy_scorecard["AdaptiveGrid"]["rejections"][grid_code] = self.strategy_scorecard["AdaptiveGrid"]["rejections"].get(grid_code, 0) + 1

        # 3. Volatility Breakout
        self.strategy_scorecard["VolatilityBreakout"]["evals"] += 1
        brk_status, brk_code = "DATA_INSUFFICIENT", "MISSING_ATR_AND_CONSOLIDATION"
        brk_reason = "Missing volatility (ATR) metrics and confirmed consolidation bands."
        self.strategy_scorecard["VolatilityBreakout"]["rejections"][brk_code] = self.strategy_scorecard["VolatilityBreakout"]["rejections"].get(brk_code, 0) + 1

        # Write structured JSONL Event
        event_payload = {
            "run_id": run_id, "timestamp_utc": timestamp, "mint": mint, "mode": "SHADOW_ONLY",
            "strategies": {
                "Fibonacci": {"status": fib_status, "reason_code": fib_code, "missing_data": ["ohlcv", "pivots"]},
                "AdaptiveGrid": {"status": grid_status, "reason_code": grid_code, "missing_data": ["ohlcv", "history"]},
                "VolatilityBreakout": {"status": brk_status, "reason_code": brk_code, "missing_data": ["atr", "consolidation_bounds"]}
            }
        }
        with open("strategy_evaluations.jsonl", "a") as f:
            f.write(json.dumps(event_payload) + "\n")

        # Generate Verifiable Text Report
        fib_score = self.strategy_scorecard["Fibonacci"]
        grid_score = self.strategy_scorecard["AdaptiveGrid"]
        brk_score = self.strategy_scorecard["VolatilityBreakout"]

        report = f"""
================================================================================
STRATEGY SUPERVISOR REPORT
================================================================================
RUN ID            : {run_id}
UTC TIMESTAMP     : {timestamp}
TOKEN / MINT      : {mint}
DATA SOURCE       : solana_stream (32-second observation window)
STRATEGIES        : Fib, Grid, Breakout
DATA QUALITY      : INCOMPLETE (Missing: open, high, low, close, pivots, ATR)
MARKET REGIME     : UNKNOWN_FRESH_LAUNCH

[1] FIBONACCI PULLBACK
Status            : {fib_status}
Reason Code       : {fib_code}
Reason Text       : {fib_reason}
Calculations      : {{}}
Action            : NO_EXECUTION (SHADOW_ONLY)

[2] ADAPTIVE GRID
Status            : {grid_status}
Reason Code       : {grid_code}
Reason Text       : {grid_reason}
Calculations      : {{}}
Action            : NO_EXECUTION (SHADOW_ONLY)

[3] VOLATILITY BREAKOUT
Status            : {brk_status}
Reason Code       : {brk_code}
Reason Text       : {brk_reason}
Calculations      : {{}}
Action            : NO_EXECUTION (SHADOW_ONLY)

[ACTIVE STRATEGY RANKING & SCORECARD]
Fibonacci Pullback   -> Evals: {fib_score['evals']} | Eligible: {fib_score['eligible']} | Net PnL: {fib_score['net_pnl']:.2f} | Expectancy: INSUFFICIENT_EVIDENCE
Adaptive Grid        -> Evals: {grid_score['evals']} | Eligible: {grid_score['eligible']} | Net PnL: {grid_score['net_pnl']:.2f} | Expectancy: INSUFFICIENT_EVIDENCE
Volatility Breakout  -> Evals: {brk_score['evals']} | Eligible: {brk_score['eligible']} | Net PnL: {brk_score['net_pnl']:.2f} | Expectancy: INSUFFICIENT_EVIDENCE

[LEARNING & ADAPTATION DECISION]
Decision          : UNDER_TEST
Parameter Changes : None
Old/New Values    : N/A
Evidence Window   : Minimum sample size not met (0/{self.min_adaptation_sample}).
Warnings/Errors   : Live telemetry lacks structured historical candles for advanced strategies.
Next Evaluation   : Awaiting next market event from solana_stream.
================================================================================
"""
        with open("strategy_reports.log", "a") as f:
            f.write(report.strip() + "\n\n")

        return report.strip()

    def _load_max_concurrent_trades(self) -> int:
        default_capacity = 5

        if not os.path.exists(self.config_path):
            return default_capacity

        try:
            with open(
                self.config_path,
                "r",
                encoding="utf-8",
            ) as handle:
                config = json.load(handle)

            global_settings = (
                config.get("GLOBAL_SETTINGS", {})
                or {}
            )

            configured_capacity = int(
                global_settings.get(
                    "MAX_CONCURRENT_ALPHA_TRADES",
                    default_capacity,
                )
            )

            return max(1, configured_capacity)

        except Exception:
            return default_capacity

    def get_effective_threshold(self) -> float:
        base_threshold = 0.05

        if os.path.exists(self.config_path):
            try:
                with open(
                    self.config_path,
                    "r",
                    encoding="utf-8",
                ) as handle:
                    config = json.load(handle)

                base_threshold = float(
                    config.get(
                        "EDGE_SELECTION",
                        {},
                    ).get(
                        "min_outlier_score",
                        0.05,
                    )
                )

            except Exception:
                pass

        return max(
            0.01,
            min(
                0.99,
                round(
                    base_threshold
                    + self.dynamic_threshold_offset,
                    3,
                ),
            ),
        )

    def log_trade_safely(
        self,
        trade_payload: Dict[str, Any],
    ) -> None:
        try:
            with open(
                self.ledger_path,
                "a",
                encoding="utf-8",
            ) as handle:
                if os.name == "nt":
                    import msvcrt

                    msvcrt.locking(
                        handle.fileno(),
                        msvcrt.LK_LOCK,
                        1,
                    )

                    handle.write(
                        json.dumps(trade_payload)
                        + "\n"
                    )

                    msvcrt.locking(
                        handle.fileno(),
                        msvcrt.LK_UNLCK,
                        1,
                    )

                else:
                    import fcntl

                    fcntl.flock(
                        handle.fileno(),
                        fcntl.LOCK_EX,
                    )

                    handle.write(
                        json.dumps(trade_payload)
                        + "\n"
                    )

                    fcntl.flock(
                        handle.fileno(),
                        fcntl.LOCK_UN,
                    )

        except Exception as error:
            logging.error(
                "❌ Ledger write error for Agent [%s]: %s",
                self.worker_id,
                error,
            )

    def evaluate_live_telemetry(
        self,
        live_telemetry: Dict[str, Any],
    ):
        current_threshold = self.get_effective_threshold()

        self.ml_engine.optimal_threshold = (
            current_threshold
        )

        mint = str(
            live_telemetry.get(
                "mint",
                "UNKNOWN",
            )
        )

        if mint in self.active_trades:
            return (
                False,
                0.0,
                "ALREADY_RESERVED",
            )

        if (
            len(self.active_trades)
            >= self.max_concurrent_trades
        ):
            return (
                False,
                0.0,
                "AGENT_BUSY",
            )

        probability, should_execute, reason = (
            self.ml_engine.evaluate(
                live_telemetry
            )
        )

        if should_execute:
            self.active_trades[mint] = time.time()

            logging.info(
                "🔥 Agent [%s] EXECUTING %s... | "
                "Prob: %.4f | Target: %.4f | "
                "Slots: %d/%d",
                self.worker_id,
                mint[:8],
                probability,
                current_threshold,
                len(self.active_trades),
                self.max_concurrent_trades,
            )

        return should_execute, probability, reason

    def release_trade(
        self,
        mint: str,
        reason: str = "RELEASED",
    ) -> None:
        normalized_mint = str(mint)

        if normalized_mint in self.active_trades:
            self.active_trades.pop(
                normalized_mint,
                None,
            )

            logging.info(
                "↩️ Agent [%s] released %s... | "
                "Reason: %s | Slots: %d/%d",
                self.worker_id,
                normalized_mint[:8],
                reason,
                len(self.active_trades),
                self.max_concurrent_trades,
            )

    def clear_active_trade_and_log(
        self,
        trade_record: Dict[str, Any],
    ) -> None:
        trade_record["worker_id"] = self.worker_id

        trade_mint = str(
            trade_record.get(
                "mint",
                "",
            )
        )

        self.log_trade_safely(
            trade_record
        )

        outcome = int(
            trade_record.get(
                "outcome",
                0,
            )
        )

        pnl_pct = float(
            trade_record.get(
                "pnl_pct",
                0.0,
            )
        )

        old_offset = self.dynamic_threshold_offset

        if outcome == 1 and pnl_pct > 0.0:
            self.dynamic_threshold_offset -= 0.005

            adaptation_message = (
                f"🟢 WIN (+{pnl_pct:.2f}%): "
                "Lowering offset."
            )

        else:
            self.dynamic_threshold_offset += 0.015

            adaptation_message = (
                f"🔴 LOSS ({pnl_pct:.2f}%): "
                "Raising offset."
            )

        self.dynamic_threshold_offset = max(
            -0.25,
            min(
                0.40,
                self.dynamic_threshold_offset,
            ),
        )

        self.release_trade(
            trade_mint,
            reason="TERMINAL_OUTCOME",
        )

        logging.info(
            "✅ Agent [%s] logged terminal outcome for %s... | "
            "%s | Offset: %+.3f -> %+.3f | "
            "Slots: %d/%d",
            self.worker_id,
            trade_mint[:8] if trade_mint else "UNKNOWN",
            adaptation_message,
            old_offset,
            self.dynamic_threshold_offset,
            len(self.active_trades),
            self.max_concurrent_trades,
        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()

    parser.add_argument(
        "--id",
        type=str,
        default="Alpha",
        help="Worker ID name",
    )

    parser.add_argument(
        "--offset",
        type=float,
        default=0.0,
        help="Threshold probability offset",
    )

    args = parser.parse_args()

    agent = SwarmWorkerAgent(
        worker_id=args.id,
        threshold_offset=args.offset,
    )

    logging.info(
        "🚀 Agent [%s] standing by | Slots: %d",
        agent.worker_id,
        agent.max_concurrent_trades,
    )

    while True:
        time.sleep(1)