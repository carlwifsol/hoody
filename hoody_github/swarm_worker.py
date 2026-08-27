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
        """Evaluates multiple strategies and generates real-time autonomous trading feedback."""
        mint = telemetry.get("mint", "UNKNOWN")
        run_id = f"run_{int(time.time()*1000)}_{mint[:6]}"
        timestamp = datetime.now(timezone.utc).isoformat()

        # Import real agents
        from src.agents.fib_agent import FibAgent
        from src.agents.grid_agent import GridAgent
        from src.agents.combined_agent import CombinedAgent

        fib = FibAgent(threshold=0.5)
        grid = GridAgent(threshold=0.5)
        carl = CombinedAgent(threshold=0.6)

        fib_dec = fib.evaluate(telemetry)
        grid_dec = grid.evaluate(telemetry)
        carl_dec = carl.evaluate(telemetry)

        # Update scorecard
        self.strategy_scorecard["Fibonacci"]["evals"] += 1
        if fib_dec.accepted:
            self.strategy_scorecard["Fibonacci"]["eligible"] += 1

        self.strategy_scorecard["AdaptiveGrid"]["evals"] += 1
        if grid_dec.accepted:
            self.strategy_scorecard["AdaptiveGrid"]["eligible"] += 1

        if "Combined" not in self.strategy_scorecard:
            self.strategy_scorecard["Combined"] = {"evals": 0, "eligible": 0, "wins": 0, "losses": 0, "net_pnl": 0.0, "rejections": {}}
        self.strategy_scorecard["Combined"]["evals"] += 1
        if carl_dec.accepted:
            self.strategy_scorecard["Combined"]["eligible"] += 1

        # Write structured JSONL Event
        event_payload = {
            "run_id": run_id, "timestamp_utc": timestamp, "mint": mint, "mode": "AUTONOMOUS_TRADING",
            "strategies": {
                "Fibonacci": {"status": fib_dec.action, "score": fib_dec.score, "reason": fib_dec.reason},
                "AdaptiveGrid": {"status": grid_dec.action, "score": grid_dec.score, "reason": grid_dec.reason},
                "Combined": {"status": carl_dec.action, "score": carl_dec.score, "reason": carl_dec.reason}
            }
        }
        with open("strategy_evaluations.jsonl", "a") as f:
            f.write(json.dumps(event_payload) + "\n")

        # Generate Verifiable Text Report
        fib_score = self.strategy_scorecard["Fibonacci"]
        grid_score = self.strategy_scorecard["AdaptiveGrid"]
        carl_score = self.strategy_scorecard["Combined"]

        report = f"""
================================================================================
STRATEGY SUPERVISOR REPORT
================================================================================
RUN ID            : {run_id}
UTC TIMESTAMP     : {timestamp}
TOKEN / MINT      : {mint}
DATA SOURCE       : solana_stream (32-second observation window)
STRATEGIES        : Fibonacci (Fred), Adaptive Grid (Greg), Consensus (Carl)
DATA QUALITY      : LIVE_TELEMETRY_STREAM_CONNECTED
MARKET REGIME     : AUTONOMOUS_AGENT_EXECUTION

[1] FIBONACCI AGENT (Fred)
Status            : {fib_dec.action}
Reason Text       : {fib_dec.reason}
Calculations      : score={fib_dec.score:.2f}, accepted={fib_dec.accepted}
Action            : {fib_dec.action}

[2] ADAPTIVE GRID AGENT (Greg)
Status            : {grid_dec.action}
Reason Text       : {grid_dec.reason}
Calculations      : score={grid_dec.score:.2f}, accepted={grid_dec.accepted}
Action            : {grid_dec.action}

[3] COMBINED CONSENSUS AGENT (Carl)
Status            : {carl_dec.action}
Reason Text       : {carl_dec.reason}
Calculations      : consensus_score={carl_dec.score:.3f}, accepted={carl_dec.accepted}
Action            : {carl_dec.action}

[ACTIVE STRATEGY RANKING & SCORECARD]
Fibonacci Pullback   -> Evals: {fib_score['evals']} | Eligible: {fib_score['eligible']} | Wins: {fib_score['wins']} | Net PnL: {fib_score['net_pnl']:.2f}
Adaptive Grid        -> Evals: {grid_score['evals']} | Eligible: {grid_score['eligible']} | Wins: {grid_score['wins']} | Net PnL: {grid_score['net_pnl']:.2f}
Combined Consensus   -> Evals: {carl_score['evals']} | Eligible: {carl_score['eligible']} | Wins: {carl_score['wins']} | Net PnL: {carl_score['net_pnl']:.2f}

[LEARNING & ADAPTATION DECISION]
Decision          : {carl_dec.action}
Active Authority  : CARL_CONSENSUS_AUTHORITATIVE
Next Action       : Dispatching {carl_dec.action} order signal to Execution Router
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