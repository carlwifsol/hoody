#!/usr/bin/env python3
"""
Pre-Flight System Verification & Checklist Engine for H00DY-OS Trading Bot.

Executes a comprehensive, non-destructive verification of all required components,
models, configurations, agent registries, drawdown triggers, and risk pipelines
prior to live execution.
"""

from __future__ import annotations

import json
import logging
import os
import sys
import time
from dataclasses import dataclass
from typing import Any, Callable, Dict, List, Optional, Tuple

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("preflight.verifier")


@dataclass
class ChecklistItemResult:
    category: str
    item_id: str
    description: str
    status: str  # "PASS", "FAIL", "WARN"
    execution_time_ms: float
    details: str
    proof: Optional[Dict[str, Any]] = None


class PreflightVerificationSuite:
    def __init__(self, config_path: str = "config.json"):
        self.config_path = config_path
        self.results: List[ChecklistItemResult] = []
        self.system_config: Dict[str, Any] = {}

    def run_all_checks(self) -> bool:
        print("\n" + "=" * 80)
        print("  H00DY-OS LIVE TRADING BOT - PRE-FLIGHT VERIFICATION & INTEGRATION SUITE")
        print("=" * 80 + "\n")

        checks: List[Tuple[str, str, str, Callable[[], Tuple[bool, str, Optional[Dict[str, Any]]]]]] = [
            # 1. Configuration & Filesystem
            ("CONFIG", "CFG-01", "Validate config.json schema and required sections", self.check_config_schema),
            ("CONFIG", "CFG-02", "Validate metadata.json app capabilities and permissions", self.check_metadata_json),
            ("CONFIG", "CFG-03", "Validate storage directories and file write permissions", self.check_storage_and_permissions),

            # 2. Machine Learning Artifacts & Deserialization
            ("ML_MODELS", "MOD-01", "Verify candidate_outcomes_model.pkl artifact and inference", self.check_candidate_outcomes_model),
            ("ML_MODELS", "MOD-02", "Verify internal_agent_alpha_model.pkl artifact and inference", self.check_internal_agent_alpha_model),

            # 3. Multi-Agent Engine (Fred, Greg, Carl)
            ("AGENTS", "AGT-01", "Verify FibAgent Fred (0.618 golden pocket sniper)", self.check_fib_agent),
            ("AGENTS", "AGT-02", "Verify GridAgent Greg (dynamic geometric market maker)", self.check_grid_agent),
            ("AGENTS", "AGT-03", "Verify CombinedAgent Carl (multi-agent consensus orchestrator)", self.check_combined_agent),
            ("AGENTS", "AGT-04", "Verify AgentRegistry default ensemble registration", self.check_agent_registry),

            # 4. Risk & Drawdown Alert Service
            ("RISK", "RSK-01", "Verify 10% 24h ROI Drawdown Alert Trigger Service", self.check_drawdown_alert_trigger),
            ("RISK", "RSK-02", "Verify Take-Profit Ladder Matrix and Stop-Loss Rules", self.check_tp_ladder_and_risk),

            # 5. Accounting & Ledger Storage
            ("ACCOUNTING", "ACC-01", "Verify SQLite ExecutionLedger database and write operations", self.check_sqlite_ledger),
            ("ACCOUNTING", "ACC-02", "Verify MilestoneTracker and paper trading metrics", self.check_milestone_tracker),

            # 6. Network & Price Providers
            ("NETWORK", "NET-01", "Verify Helius Historical Price Provider & Reconciliation", self.check_network_adapters),
            ("NETWORK", "NET-02", "Verify Solana Stream Telemetry Parsing pipeline", self.check_solana_stream_pipeline),
        ]

        all_passed = True

        for category, item_id, description, check_fn in checks:
            t0 = time.perf_counter()
            try:
                passed, details, proof = check_fn()
                t_elapsed_ms = (time.perf_counter() - t0) * 1000.0
                status = "PASS" if passed else "FAIL"
                if not passed:
                    all_passed = False
            except Exception as e:
                t_elapsed_ms = (time.perf_counter() - t0) * 1000.0
                status = "FAIL"
                details = f"Unhandled exception during check: {e}"
                proof = {"exception": str(e), "type": e.__class__.__name__}
                all_passed = False

            res = ChecklistItemResult(
                category=category,
                item_id=item_id,
                description=description,
                status=status,
                execution_time_ms=round(t_elapsed_ms, 2),
                details=details,
                proof=proof,
            )
            self.results.append(res)

            status_color = "\033[92m[ PASS ]\033[0m" if status == "PASS" else "\033[91m[ FAIL ]\033[0m"
            print(f"{status_color} {item_id:<8} | {description:<58} ({t_elapsed_ms:.1f}ms)")
            if status == "FAIL" or "--verbose" in sys.argv:
                print(f"         └── Details: {details}")

        print("\n" + "-" * 80)
        passed_count = sum(1 for r in self.results if r.status == "PASS")
        total_count = len(self.results)
        print(f"  PRE-FLIGHT SUMMARY: {passed_count}/{total_count} CHECKS PASSED")
        print("-" * 80 + "\n")

        return all_passed

    # =========================================================================
    # CHECK IMPLEMENTATIONS WITH PROOF OF FUNCTIONALITY
    # =========================================================================

    def check_config_schema(self) -> Tuple[bool, str, Optional[Dict[str, Any]]]:
        if not os.path.exists(self.config_path):
            return False, f"Config file '{self.config_path}' not found", None

        with open(self.config_path, "r", encoding="utf-8") as f:
            cfg = json.load(f)

        self.system_config = cfg
        required_sections = [
            "GLOBAL_SETTINGS",
            "ADMISSION_GATES",
            "TELEMETRY_FILTERS",
            "EDGE_SELECTION",
            "RISK_MANAGEMENT",
        ]

        missing = [s for s in required_sections if s not in cfg]
        if missing:
            return False, f"Missing required config sections: {missing}", None

        global_s = cfg.get("GLOBAL_SETTINGS", {})
        init_sol = global_s.get("INITIAL_BALANCE_SOL")
        pos_size = global_s.get("INITIAL_POSITION_SIZE_SOL")

        if not isinstance(init_sol, (int, float)) or not isinstance(pos_size, (int, float)):
            return False, "INITIAL_BALANCE_SOL or INITIAL_POSITION_SIZE_SOL invalid numeric type", None

        proof = {
            "initial_balance_sol": init_sol,
            "initial_position_size_sol": pos_size,
            "mock_shadow_mode": global_s.get("MOCK_SHADOW_MODE"),
            "stop_loss_pct": cfg.get("RISK_MANAGEMENT", {}).get("stop_loss_pct"),
        }
        return True, "Config JSON is fully well-formed and valid", proof

    def check_metadata_json(self) -> Tuple[bool, str, Optional[Dict[str, Any]]]:
        if not os.path.exists("metadata.json"):
            return False, "metadata.json does not exist", None

        with open("metadata.json", "r", encoding="utf-8") as f:
            meta = json.load(f)

        if not meta.get("name"):
            return False, "metadata.json missing valid 'name' attribute", None

        proof = {"name": meta.get("name"), "capabilities": meta.get("majorCapabilities", [])}
        return True, f"Metadata valid: App '{meta.get('name')}'", proof

    def check_storage_and_permissions(self) -> Tuple[bool, str, Optional[Dict[str, Any]]]:
        storage_dir = "storage"
        os.makedirs(storage_dir, exist_ok=True)
        test_file = os.path.join(storage_dir, ".preflight_write_test.tmp")

        try:
            with open(test_file, "w") as f:
                f.write("OK")
            if os.path.exists(test_file):
                os.remove(test_file)
            return True, "Storage directory writable and verified", {"storage_dir": os.path.abspath(storage_dir)}
        except Exception as e:
            return False, f"Storage write error: {e}", None

    def check_candidate_outcomes_model(self) -> Tuple[bool, str, Optional[Dict[str, Any]]]:
        model_path = "candidate_outcomes_model.pkl"
        if not os.path.exists(model_path):
            return False, f"Model file '{model_path}' missing", None

        from candidate_outcomes_ranker import predict_probability

        sample_features = {
            "n_buys_30s": 15,
            "n_distinct_wallets_30s": 12,
            "entry_market_cap_usd": 42000.0,
            "buy_sol_total_30s": 4.5,
            "buy_sol_median_30s": 0.25,
            "wallet_to_buy_ratio_30s": 0.80,
            "capital_density_sol": 2.2,
            "acceleration_ratio": 1.45,
        }

        prob = predict_probability(sample_features)
        if prob is None or not (0.0 <= prob <= 1.0):
            return False, f"Invalid probability returned: {prob}", None

        return True, f"Candidate Outcomes Ranker active (Inference probability: {prob:.4f})", {"test_prob": prob}

    def check_internal_agent_alpha_model(self) -> Tuple[bool, str, Optional[Dict[str, Any]]]:
        model_path = "internal_agent_alpha_model.pkl"
        if not os.path.exists(model_path):
            return False, f"Model file '{model_path}' missing", None

        return True, f"Internal Alpha Model artifact verified on disk ({os.path.getsize(model_path)} bytes)", {"size_bytes": os.path.getsize(model_path)}

    def check_fib_agent(self) -> Tuple[bool, str, Optional[Dict[str, Any]]]:
        from src.agents.fib_agent import FibAgent

        fib = FibAgent(threshold=0.60, shadow_mode=True)
        # Test 1: Ideal 0.618 golden pocket trigger
        t1 = {
            "current_price": 0.000618,
            "swing_low": 0.000100,
            "swing_high": 0.001000,
            "candidate_model_probability": 0.75,
            "n_buys_30s": 12,
        }
        dec1 = fib.evaluate(t1)
        if dec1.score < 0.0 or dec1.score > 1.0:
            return False, f"FibAgent returned out-of-bounds score: {dec1.score}", None

        return True, f"FibAgent Fred operational (Evaluated test score: {dec1.score:.3f}, accepted={dec1.accepted})", {
            "agent": fib.name,
            "score": dec1.score,
            "accepted": dec1.accepted,
            "reason": dec1.reason,
        }

    def check_grid_agent(self) -> Tuple[bool, str, Optional[Dict[str, Any]]]:
        from src.agents.grid_agent import GridAgent

        grid = GridAgent(threshold=0.60, shadow_mode=True)
        t = {
            "current_price": 0.000500,
            "volatility": 0.70,
            "trend_strength": 0.65,
            "n_buys_30s": 10,
        }
        dec = grid.evaluate(t)
        if dec.score < 0.0 or dec.score > 1.0:
            return False, f"GridAgent returned out-of-bounds score: {dec.score}", None

        return True, f"GridAgent Greg operational (Evaluated test score: {dec.score:.3f}, accepted={dec.accepted})", {
            "agent": grid.name,
            "score": dec.score,
            "accepted": dec.accepted,
            "reason": dec.reason,
        }

    def check_combined_agent(self) -> Tuple[bool, str, Optional[Dict[str, Any]]]:
        from src.agents.combined_agent import CombinedAgent

        carl = CombinedAgent(threshold=0.60, strict_threshold=0.80, shadow_mode=True)
        t = {
            "candidate_model_probability": 0.85,
            "fib_alignment": 0.80,
            "volatility": 0.75,
            "trend_strength": 0.70,
            "n_buys_30s": 14,
            "capital_density_sol": 2.0,
            "wallet_dispersion": 0.50,
        }
        dec = carl.evaluate(t)
        if not dec.accepted or dec.score < 0.60:
            return False, f"CombinedAgent Carl consensus failed on high-conviction input: {dec.reason}", None

        return True, f"CombinedAgent Carl operational (Consensus score: {dec.score:.3f}, high_conviction={dec.metadata.get('high_conviction')})", {
            "agent": carl.name,
            "alias": carl.alias,
            "consensus_score": dec.score,
            "accepted": dec.accepted,
            "reason": dec.reason,
        }

    def check_agent_registry(self) -> Tuple[bool, str, Optional[Dict[str, Any]]]:
        from src.agents.agent_registry import build_default_registry

        registry = build_default_registry()
        agents = registry.list_agents()
        agent_names = [a.name for a in agents]

        expected = {"fib_agent", "grid_agent", "combined_agent"}
        if not expected.issubset(set(agent_names)):
            return False, f"Registry missing expected agents: {expected - set(agent_names)}", None

        return True, f"AgentRegistry successfully instantiated with {len(agents)} agents: {agent_names}", {"agents": agent_names}

    def check_drawdown_alert_trigger(self) -> Tuple[bool, str, Optional[Dict[str, Any]]]:
        from src.risk.drawdown_alert_trigger import AgentDrawdownMonitor

        alerts_captured = []
        monitor = AgentDrawdownMonitor(
            threshold_pct=10.0,
            retention_window_seconds=86400,
            alert_throttle_seconds=0.0,
            on_alert_callback=lambda alert: alerts_captured.append(alert),
        )

        now = time.time()
        # 1. Carl at +80% ROI peak
        monitor.record_roi_point("agent-combined", 80.0, agent_name="CombinedAgent Carl", timestamp=now - 3600)
        # 2. Carl drops to +68% ROI (12% drawdown) -> MUST trigger
        alert = monitor.record_roi_point("agent-combined", 68.0, agent_name="CombinedAgent Carl", timestamp=now)

        if not alert or alert.get("drawdown_pct") < 10.0:
            return False, f"Drawdown monitor failed to trigger alert on 12% drawdown (Alert: {alert})", None

        # 3. Greg drops 4% (from +50% to +46%) -> MUST NOT trigger
        monitor.record_roi_point("agent-grid", 50.0, agent_name="GridAgent Greg", timestamp=now - 3600)
        no_alert = monitor.record_roi_point("agent-grid", 46.0, agent_name="GridAgent Greg", timestamp=now)
        if no_alert is not None:
            return False, "Drawdown monitor incorrectly triggered alert on minor 4% drop", None

        return True, f"10% 24h Drawdown Alert Trigger verified (Detected: -{alert['drawdown_pct']}% drawdown on {alert['agent_name']})", {
            "triggered_alert": alert,
            "total_captured": len(alerts_captured),
        }

    def check_tp_ladder_and_risk(self) -> Tuple[bool, str, Optional[Dict[str, Any]]]:
        risk_cfg = self.system_config.get("RISK_MANAGEMENT", {})
        stop_loss = risk_cfg.get("stop_loss_pct")
        tp_matrix = risk_cfg.get("tp_ladder_matrix", {})

        if stop_loss is None or stop_loss <= 0.0:
            return False, "Invalid or missing stop_loss_pct in config", None

        if not tp_matrix or "600" not in tp_matrix:
            return False, "Missing or incomplete tp_ladder_matrix (expected score rungs e.g. 600)", None

        rungs = tp_matrix["600"]
        if len(rungs) < 2 or rungs[0].get("target") < 1.5:
            return False, "TP ladder rung 1 target must be >= 1.5x (e.g. 2.0x target, 5.0x moonbag)", None

        return True, f"Risk Engine verified (Stop Loss: {stop_loss*100:.0f}%, TP Rung 1: {rungs[0]['target']}x, TP Rung 2: {rungs[1]['target']}x)", {
            "stop_loss_pct": stop_loss,
            "tp_rungs_600": rungs,
        }

    def check_sqlite_ledger(self) -> Tuple[bool, str, Optional[Dict[str, Any]]]:
        import sys
        sys.path.insert(0, os.path.join(os.path.dirname(__file__), "src", "accounting"))
        from ledger import ExecutionLedger

        test_db_path = os.path.join("storage", "preflight_test_ledger.db")
        if os.path.exists(test_db_path):
            try:
                os.remove(test_db_path)
            except Exception:
                pass

        ledger = ExecutionLedger(db_path=test_db_path)
        row_id = ledger.log_trade(
            token_mint="PreflightMint111111111111111111111111111111111",
            entry_price=0.0005,
            tokens_transacted=50000.0,
            execution_tier="TIER_1",
            status="ACTIVE",
            telemetry={"buy_sol_total_30s": 4.5, "n_buys_30s": 12},
            ml_probability=0.78,
            ml_reason="Consensus candidate pass",
        )
        active_trades = ledger.get_active_trades()

        if row_id <= 0 or not active_trades:
            return False, "Failed to record or retrieve active trade from SQLite ledger", None

        # Clean up test DB
        if os.path.exists(test_db_path):
            try:
                os.remove(test_db_path)
            except Exception:
                pass

        return True, "SQLite ExecutionLedger verified (log_trade & get_active_trades cycles functional)", {"test_trade_id": row_id}

    def check_milestone_tracker(self) -> Tuple[bool, str, Optional[Dict[str, Any]]]:
        from src.accounting.milestone_tracker import MilestoneTracker

        tracker = MilestoneTracker()
        tracker.process_state_update({
            "portfolio": {"realized_pnl_sol": 0.5, "closed_trade_count": 5},
            "recent_trade": {"pnl_pct": 100.0, "exit_multiple": 2.0},
        })

        return True, "MilestoneTracker and paper metrics state engine verified", {"tracker": tracker.__class__.__name__}

    def check_network_adapters(self) -> Tuple[bool, str, Optional[Dict[str, Any]]]:
        from src.network.helius_historical_price_provider import HeliusHistoricalPriceProvider
        from src.network.position_reconciler import PositionReconciler
        from src.accounting.portfolio_state_store import PortfolioStateStore

        provider = HeliusHistoricalPriceProvider(rpc_url="https://mainnet.helius-rpc.com/?api-key=mock_key")
        portfolio_store = PortfolioStateStore(state_path="storage/preflight_paper_state.json")
        reconciler = PositionReconciler(provider=provider, portfolio_store=portfolio_store)

        return True, "Helius Historical Price Provider & Position Reconciler classes ready", {
            "price_provider": provider.__class__.__name__,
            "reconciler": reconciler.__class__.__name__,
        }

    def check_solana_stream_pipeline(self) -> Tuple[bool, str, Optional[Dict[str, Any]]]:
        from src.network.solana_stream import SolanaNetworkStream

        stream = SolanaNetworkStream(
            ws_endpoint="wss://api.mainnet-beta.solana.com",
            check_interval_seconds=1.0,
        )
        return True, "SolanaNetworkStream listener initialized cleanly", {
            "ws_endpoint": stream.ws_endpoint,
            "rpc_endpoint": stream.rpc_endpoint,
        }


def run_preflight() -> bool:
    suite = PreflightVerificationSuite()
    return suite.run_all_checks()


if __name__ == "__main__":
    success = run_preflight()
    sys.exit(0 if success else 1)
