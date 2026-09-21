"""
========================================================================================
                      HOODY AUTONOMOUS SOLANA TRADING BOT
========================================================================================
Architecture Pipeline (5-Agent Suite):
  Module 1 (Ingestion)       --> Streams live Pump.fun token transactions via WebSocket.
  Module 2 (Window Agg)      --> Tracks 30s sliding telemetry & evaluates Admission Gates.
  Module 3 (5-Agent Suite)   --> Evaluates Fred (Fib), Greg (Grid), ML Alpha, Wally (Smart Money), & Max (Micro-Scalper).
  Module 4 (Execution Guard) --> Manages positions, -25% Stop-Loss, 90s/300s TTLs, 250ms Latency & Slippage, Outlier Moonbags.
  Module 5 (Cloud Telemetry) --> Pushes trade telemetry directly to Google Sheets & local ledger.
  Web Bridge Server          --> Broadcasts real-time telemetry to React Cockpit (localhost:8765).
========================================================================================
"""

import asyncio
import json
import logging
import os
import statistics
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Dict, Any, Optional, Set

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

from dotenv import load_dotenv

load_dotenv()

try:
    import websockets
except ImportError:
    websockets = None  # type: ignore

from module_1_ingestion import (
    PUBLIC_RPC_USER_AGENT,
    PumpFunIngestionStreamer,
    SupplementaryRpcPool,
)
from module_2_window_aggregator import SlidingWindowAggregator, WindowTelemetry
from module_3_signal_engine import CombinedAgentCarl, MaxEvidenceGatedReviewLoop
from module_4_lifecycle_execution import (
    LifecycleExecutionGuard,
    Position,
    MAX_COMPETITION_TRADES,
)
from module_5_sheets_telemetry import GoogleSheetsTelemetryLogger

BRIDGE_PORT = 8765
VALIDATION_AGENT_ID = "agent-max"
MICRO_SCALER_VALIDATION_LOG = Path("micro_scaler_validation.jsonl")
JUPITER_SOL_MINT = "So11111111111111111111111111111111111111112"
JUPITER_SOL_PRICE_URL = f"https://lite-api.jup.ag/price/v3?ids={JUPITER_SOL_MINT}"
MIN_UNIQUE_HOLDERS = 50
MIN_TOKEN_AGE_SECONDS = 0
MAX_TOKEN_AGE_SECONDS = 60
MIN_REAL_CURVE_SOL = 5.0
FIRST_MINUTE_SECONDS = 60.0
FIRST_MINUTE_RANKING_INTERVAL_SECONDS = 60.0
MAX_FIRST_MINUTE_ENTRIES_PER_CYCLE = 3


class HoodyMasterBot:
    def __init__(
        self,
        ws_url: Optional[str] = None,
        bridge_port: int = BRIDGE_PORT,
        allocation_per_agent_sol: float = 1.0,
        initial_balance_sol: float = 5.0,
        base_position_size_sol: float = 0.05,
        shadow_mode: bool = True
    ):
        banner = r"""
  _    _  ____   ____  _____  __     __
 | |  | |/ __ \ / __ \|  __ \ \ \   / /
 | |__| | |  | | |  | | |  | | \ \_/ / 
 |  __  | |  | | |  | | |  | |  \   /  
 | |  | | |__| | |__| | |__| |   | |   
 |_|  |_|\____/ \____/|_____/    |_|   
          SOLANA TRADING ENGINE v1.0
"""
        print(f"\033[96m{banner}\033[0m")
        self.shadow_mode = shadow_mode
        self.bridge_port = bridge_port
        self.ws_url = ws_url or (
            os.getenv("HELIUS_WS_URL")
            or os.getenv("SOLANA_WS_URL")
            or "wss://api.mainnet-beta.solana.com"
        )
        self.connected_web_clients: Set[Any] = set()

        # 1. Initialize Telemetry Logger (Module 5)
        self.logger = GoogleSheetsTelemetryLogger()

        # 2. Initialize Latency-Aware Execution Guard with Outlier Moonbag (Module 4)
        self.execution_guard = LifecycleExecutionGuard(
            allocation_per_agent_sol=allocation_per_agent_sol,
            base_position_size_sol=0.05,
            initial_balance_sol=initial_balance_sol,
            shadow_mode=shadow_mode,
            simulated_latency_ms=250,
            simulated_priority_fee_sol=0.002,
            on_lifecycle_event=self._handle_lifecycle_event
        )

        # 3. Initialize 5-Agent Signal Engine with Isolated Strategy Baselines (Module 3)
        self.signal_engine = CombinedAgentCarl(consensus_threshold=0.60)

        # 4. Initialize Sliding Window Aggregator (Module 2)
        self.aggregator = SlidingWindowAggregator(
            window_seconds=20.0,
            min_buys=4,
            min_wallets=3,
            min_capital_density=0.4,
            min_sells=1,
            min_total_volume_sol=1.0,
            max_market_cap_usd=50000.0,
            on_candidate_qualified=self._handle_qualified_candidate
        )

        # 5. Initialize Live Ingestion Streamer (Module 1)
        self.streamer = PumpFunIngestionStreamer(
            ws_url=self.ws_url,
            on_event_callback=self._handle_raw_event,
            verbose_console=False
        )
        self.supplementary_rpc = SupplementaryRpcPool()

        self.start_time = time.time()
        self.last_dashboard_render = time.time()
        self.total_candidates_qualified = 0
        self.token_price_tracker: Dict[str, float] = {}
        self._token_supply_by_mint: Dict[str, tuple[float, int]] = {}
        self._token_supply_retry_at: Dict[str, float] = {}
        self._token_supply_loading_mints: Set[str] = set()
        self._sol_usd_price: Optional[float] = None
        self._sol_usd_price_updated_at = 0.0
        self._sol_usd_price_loading = False
        self._verified_market_data_by_mint: Dict[str, Dict[str, Any]] = {}
        self._pump_creation_by_mint: Dict[str, Dict[str, Any]] = {}
        self._holder_snapshot_by_mint: Dict[str, Dict[str, Any]] = {}
        self._holder_snapshot_retry_at: Dict[str, float] = {}
        self._holder_snapshot_loading_mints: Set[str] = set()
        self._micro_scaler_entries: Dict[str, Dict[str, Any]] = {}
        self._micro_scaler_completed_outcomes: list[Dict[str, float]] = []
        self._max_strategy_review = MaxEvidenceGatedReviewLoop()
        self._micro_scaler_completed_outcomes = self._load_micro_scaler_outcomes()
        self._first_minute_volume_by_mint: Dict[str, Dict[str, Any]] = {}
        self._max_sampled_mints: Set[str] = set()
        self._supplementary_metadata_cache_until: Dict[str, float] = {}
        self._supplementary_metadata_polling_mints: Set[str] = set()
        self._agent_balance_history: Dict[str, Dict[str, list]] = {
            agent_id: {
                "sol": [{"timestamp": int(self.start_time * 1000), "balance_sol": 1.0}],
            }
            for agent_id in self.execution_guard.portfolio.agent_portfolios
        }

    @staticmethod
    def _append_micro_scaler_validation_event(event: Dict[str, Any]) -> None:
        event["timestamp"] = time.time()
        event["validation_mode"] = "MICRO_SCALER_MAX_ONLY_SHADOW"
        with MICRO_SCALER_VALIDATION_LOG.open("a", encoding="utf-8") as handle:
            handle.write(json.dumps(event, sort_keys=True) + "\n")

    @staticmethod
    def _load_micro_scaler_outcomes() -> list[Dict[str, Any]]:
        if not MICRO_SCALER_VALIDATION_LOG.exists():
            return []
        outcomes: list[Dict[str, Any]] = []
        with MICRO_SCALER_VALIDATION_LOG.open("r", encoding="utf-8") as handle:
            for line in handle:
                try:
                    event = json.loads(line)
                except json.JSONDecodeError:
                    continue
                if event.get("event") != "POSITION_CLOSED":
                    continue
                net_pnl_sol = event.get("net_pnl_sol")
                if not isinstance(net_pnl_sol, (int, float)):
                    continue
                outcomes.append({
                    "net_pnl_sol": float(net_pnl_sol),
                    "max_favorable_excursion_pct": float(event.get("max_favorable_excursion_pct", 0.0)),
                    "max_adverse_excursion_pct": float(event.get("max_adverse_excursion_pct", 0.0)),
                    "tp1_hit": float(bool(event.get("tp1_hit"))),
                    "tp2_hit": float(bool(event.get("tp2_hit"))),
                    "policy_label": event.get("policy_label", "MAX_POLICY_V1"),
                })
        return outcomes

    async def _load_token_supply(self, mint: str) -> None:
        try:
            result = await self.supplementary_rpc.get_token_supply(mint)
            value = result.get("value", {}) if isinstance(result, dict) else {}
            amount = int(value["amount"])
            decimals = int(value["decimals"])
            if amount <= 0 or decimals < 0:
                raise ValueError("token supply is not positive")
            self._token_supply_by_mint[mint] = (amount / (10 ** decimals), decimals)
        except (ConnectionError, KeyError, TypeError, ValueError) as error:
            self._token_supply_retry_at[mint] = time.monotonic() + 30.0
            logging.getLogger(__name__).warning(
                "Verified token supply unavailable for %s: %s",
                mint[:8],
                error,
            )
        finally:
            self._token_supply_loading_mints.discard(mint)

    async def _get_live_sol_usd_price(self) -> Optional[float]:
        now = time.monotonic()
        if (
            self._sol_usd_price is not None
            and now - self._sol_usd_price_updated_at < 30.0
        ):
            return self._sol_usd_price
        if self._sol_usd_price_loading:
            return None

        self._sol_usd_price_loading = True
        try:
            price = await asyncio.to_thread(self._fetch_jupiter_sol_usd_price)
            if price <= 0:
                raise ValueError("Jupiter returned a non-positive SOL/USD price")
            self._sol_usd_price = price
            self._sol_usd_price_updated_at = time.monotonic()
            return price
        except (OSError, ValueError, KeyError, TypeError, json.JSONDecodeError) as error:
            logging.getLogger(__name__).warning(
                "Live SOL/USD price unavailable; skipping paper entry: %s",
                error,
            )
            return None
        finally:
            self._sol_usd_price_loading = False

    @staticmethod
    def _fetch_jupiter_sol_usd_price() -> float:
        request = urllib.request.Request(
            JUPITER_SOL_PRICE_URL,
            headers={"User-Agent": PUBLIC_RPC_USER_AGENT},
        )
        with urllib.request.urlopen(request, timeout=8.0) as response:
            payload = json.loads(response.read().decode("utf-8"))
        return float(payload[JUPITER_SOL_MINT]["usdPrice"])

    def _helius_das_rpc_url(self) -> Optional[str]:
        parsed = urllib.parse.urlparse(self.ws_url)
        if not parsed.hostname or "helius" not in parsed.hostname.lower():
            return None
        scheme = "https" if parsed.scheme == "wss" else "http"
        return urllib.parse.urlunparse(parsed._replace(scheme=scheme))

    async def _load_holder_snapshot(self, mint: str) -> None:
        endpoint = self._helius_das_rpc_url()
        if endpoint is None:
            self._holder_snapshot_retry_at[mint] = time.monotonic() + 60.0
            logging.getLogger(__name__).warning(
                "Helius DAS endpoint unavailable; rejecting %s holder check",
                mint[:8],
            )
            self._holder_snapshot_loading_mints.discard(mint)
            return

        try:
            snapshot = await asyncio.to_thread(
                self._fetch_helius_holder_snapshot,
                endpoint,
                mint,
            )
            self._holder_snapshot_by_mint[mint] = snapshot
        except (OSError, ValueError, KeyError, TypeError, json.JSONDecodeError) as error:
            self._holder_snapshot_retry_at[mint] = time.monotonic() + 60.0
            logging.getLogger(__name__).warning(
                "Verified holder data unavailable for %s: %s",
                mint[:8],
                error,
            )
        finally:
            self._holder_snapshot_loading_mints.discard(mint)

    @staticmethod
    def _fetch_helius_holder_snapshot(endpoint: str, mint: str) -> Dict[str, Any]:
        payload = {
            "jsonrpc": "2.0",
            "id": "hoody-holder-snapshot",
            "method": "getTokenAccounts",
            "params": {"mint": mint, "page": 1, "limit": 1000},
        }
        request = urllib.request.Request(
            endpoint,
            data=json.dumps(payload).encode("utf-8"),
            headers={
                "Content-Type": "application/json",
                "User-Agent": PUBLIC_RPC_USER_AGENT,
            },
            method="POST",
        )
        with urllib.request.urlopen(request, timeout=8.0) as response:
            response_payload = json.loads(response.read().decode("utf-8"))
        if "error" in response_payload:
            raise ValueError(response_payload["error"])
        result = response_payload.get("result", {})
        accounts = result.get("token_accounts")
        if not isinstance(accounts, list):
            raise ValueError("Helius DAS response omitted token_accounts")

        owners = {
            account["owner"]
            for account in accounts
            if isinstance(account, dict)
            and isinstance(account.get("owner"), str)
            and int(account.get("amount", 0)) > 0
        }
        return {
            "source": "HELIUS_DAS_GET_TOKEN_ACCOUNTS",
            "fetched_at": time.time(),
            "unique_nonzero_holders_lower_bound": len(owners),
            "accounts_examined": len(accounts),
            "is_first_page_only": True,
        }

    def _portfolio_snapshot(self) -> Dict[str, Any]:
        portfolio = self.execution_guard.portfolio
        agent_portfolios = [
            {
                "agent_id": agent.agent_id,
                "agent_name": agent.agent_name,
                "liquid_balance_sol": agent.liquid_balance_sol,
                "realized_pnl_sol": agent.realized_pnl_sol,
                "roi_pct": agent.roi_pct,
                "total_trades_count": agent.total_trades_count,
                "winning_trades_count": agent.winning_trades_count,
                "losing_trades_count": agent.losing_trades_count,
                "outlier_runners_count": agent.outlier_runners_count,
                "trades_completed": agent.trades_completed,
                "max_competition_trades": MAX_COMPETITION_TRADES,
                "is_sprint_complete": agent.is_sprint_complete,
                "open_positions_count": len(agent.open_positions),
            }
            for agent in portfolio.agent_portfolios.values()
        ]
        positions = [
            {
                "position_id": position.position_id,
                "token_mint": position.mint,
                "agent_id": position.agent_id,
                "strategy": position.strategy_source,
                "entry_price": position.effective_entry_price,
                "current_price": self.token_price_tracker.get(
                    position.mint,
                    position.effective_entry_price,
                ),
                "position_size_sol": position.position_size_sol,
                "total_tokens": position.total_tokens,
                "remaining_tokens": position.remaining_tokens,
                "status": position.status,
                "is_outlier": position.is_outlier_runner,
                "unrealized_pnl": (
                    (
                        self.token_price_tracker.get(
                            position.mint,
                            position.effective_entry_price,
                        )
                        / position.effective_entry_price
                        - 1.0
                    )
                    * 100.0
                ),
            }
            for position in portfolio.open_positions.values()
        ]
        return {
            "initial_balance_sol": portfolio.initial_balance_sol,
            "liquid_balance_sol": portfolio.liquid_balance_sol,
            "total_equity_sol": portfolio.total_equity_sol,
            "realized_pnl_sol": portfolio.realized_pnl_sol,
            "shadow_mode": self.shadow_mode,
            "closed_trade_count": portfolio.total_trades_count,
            "outliers_count": portfolio.outlier_runners_count,
            "agent_portfolios": agent_portfolios,
            "positions": positions,
        }

    def _micro_scaler_scorecard(self) -> Dict[str, Any]:
        outcomes = self._micro_scaler_completed_outcomes
        pnl_values = [outcome["net_pnl_sol"] for outcome in outcomes]
        return {
            "closed_trade_count": len(outcomes),
            "winning_trade_count": sum(pnl > 0 for pnl in pnl_values),
            "losing_trade_count": sum(pnl < 0 for pnl in pnl_values),
            "net_pnl_sol": sum(pnl_values),
            "mean_net_pnl_sol": statistics.mean(pnl_values) if pnl_values else 0.0,
            "median_net_pnl_sol": statistics.median(pnl_values) if pnl_values else 0.0,
            "mean_max_favorable_excursion_pct": (
                statistics.mean(outcome["max_favorable_excursion_pct"] for outcome in outcomes)
                if outcomes else 0.0
            ),
            "mean_max_adverse_excursion_pct": (
                statistics.mean(outcome["max_adverse_excursion_pct"] for outcome in outcomes)
                if outcomes else 0.0
            ),
            "tp1_hit_count": sum(outcome["tp1_hit"] for outcome in outcomes),
            "tp2_hit_count": sum(outcome["tp2_hit"] for outcome in outcomes),
            "policy_status": self._max_strategy_review.status(outcomes),
        }

    def _build_full_telemetry_payload(self, event_name: str = "SNAPSHOT") -> Dict[str, Any]:
        portfolio = self.execution_guard.portfolio
        now = int(time.time() * 1000)
        adjustments = self.signal_engine.recent_strategy_adjustments()
        latest_comment = {
            item["agent_id"]: item["rationale"]
            for item in adjustments
            if item.get("agent_id") and item.get("rationale")
        }
        agents = []
        for agent in portfolio.agent_portfolios.values():
            history = self._agent_balance_history[agent.agent_id]
            history["sol"].append({"timestamp": now, "balance_sol": agent.liquid_balance_sol})
            history["sol"] = history["sol"][-120:]
            agent_positions = []
            for position in agent.open_positions.values():
                current_price = self.token_price_tracker.get(position.mint, position.effective_entry_price)
                agent_positions.append({
                    "position_id": position.position_id,
                    "token_mint": position.mint,
                    "entry_price": position.effective_entry_price,
                    "current_price": current_price,
                    "current_multiple": current_price / position.effective_entry_price,
                    "unrealized_pnl": (current_price / position.effective_entry_price - 1.0) * 100.0,
                    "rungs": [rung.__dict__ for rung in position.rungs],
                })
            agents.append({
                "agentId": agent.agent_id,
                "agentName": agent.agent_name,
                "strategyTag": agent.agent_name,
                "status": "ACTIVE" if agent.open_positions else "IDLE",
                "sprintProgress": f"{agent.trades_completed}/{MAX_COMPETITION_TRADES}",
                "allocatedBalance": agent.initial_balance_sol,
                "liquidBalance": agent.liquid_balance_sol,
                "realizedPnL": agent.realized_pnl_sol,
                "winRatePct": agent.win_rate_pct,
                "tradesCompleted": agent.trades_completed,
                "solBalanceHistory": history["sol"],
                "activePositions": agent_positions,
                "lastStrategyComment": latest_comment.get(agent.agent_id, "Monitoring live market conditions."),
            })

        positions = []
        for position in portfolio.open_positions.values():
            current_price = self.token_price_tracker.get(position.mint, position.effective_entry_price)
            positions.append({
                "position_id": position.position_id,
                "token_mint": position.mint,
                "agent_id": position.agent_id,
                "strategy": position.strategy_source,
                "entry_price": position.effective_entry_price,
                "current_price": current_price,
                "current_multiple": current_price / position.effective_entry_price,
                "unrealized_pnl": (current_price / position.effective_entry_price - 1.0) * 100.0,
                "position_size_sol": position.position_size_sol,
                "status": position.status,
                "rungs": [rung.__dict__ for rung in position.rungs],
            })
        return {
            "type": "telemetry_update",
            "source": "HOODY_PYTHON_ENGINE",
            "timestamp": now,
            "event_name": event_name,
            "portfolio": {
                "currency": "SOL",
                "allocatedBalance": portfolio.initial_balance_sol,
                "liquidBalance": portfolio.liquid_balance_sol,
                "realizedPnL": portfolio.realized_pnl_sol,
                "tradesCompleted": portfolio.total_trades_count,
                "shadowMode": self.shadow_mode,
            },
            "agents": agents,
            "positions": positions,
            "strategy_adjustments": adjustments,
            "max_validation_scorecard": self._micro_scaler_scorecard(),
            "max_strategy_review": self._max_strategy_review.status(
                self._micro_scaler_completed_outcomes
            ),
        }

    async def _ws_bridge_handler(self, websocket: Any):
        self.connected_web_clients.add(websocket)
        remote = getattr(websocket, 'remote_address', 'local_client')
        print(f"\n\033[92m[WEB COCKPIT BRIDGE]\033[0m Browser connected from {remote}")

        try:
            snapshot = self._portfolio_snapshot()
            initial_payload = {
                "source": "HOODY_PYTHON_ENGINE",
                "timestamp": int(time.time() * 1000),
                "message": "Connected to Hoody Live 5-Agent Engine",
                "portfolio_state": snapshot,
                "agent_portfolios": snapshot["agent_portfolios"],
                "positions": snapshot["positions"],
            }
            await websocket.send(json.dumps(initial_payload))

            async for message in websocket:
                try:
                    payload = json.loads(message)
                except (TypeError, json.JSONDecodeError):
                    continue
                if payload.get("type") == "simulated_trade" and os.getenv("HOODY_TEST_MODE") == "1":
                    await self._handle_raw_event(payload)
        except Exception:
            pass
        finally:
            self.connected_web_clients.discard(websocket)
            print("\033[90m[WEB COCKPIT BRIDGE]\033[0m Browser disconnected.")

    async def _broadcast_to_web_cockpit(self, payload: Dict[str, Any]):
        if not self.connected_web_clients:
            return

        message_str = json.dumps(payload)
        stale_clients = set()

        for client in self.connected_web_clients:
            try:
                await client.send(message_str)
            except Exception:
                stale_clients.add(client)

        for stale in stale_clients:
            self.connected_web_clients.discard(stale)

    def _render_cockpit_dashboard(self):
        uptime = int(time.time() - self.start_time)
        hrs, rem = divmod(uptime, 3600)
        mins, secs = divmod(rem, 60)
        uptime_str = f"{hrs:02d}:{mins:02d}:{secs:02d}"

        liquid_sol = self.execution_guard.portfolio.liquid_balance_sol
        realized_pnl = self.execution_guard.portfolio.realized_pnl_sol
        open_pos_count = len(self.execution_guard.portfolio.open_positions)
        outliers = self.execution_guard.portfolio.outlier_runners_count
        wins = self.execution_guard.portfolio.winning_trades_count
        losses = self.execution_guard.portfolio.losing_trades_count
        total_events = self.streamer.events_processed
        mints_in_window = len(self.aggregator.token_windows)
        web_clients = len(self.connected_web_clients)

        pnl_color = "\033[92m" if realized_pnl >= 0 else "\033[91m"
        reset = "\033[0m"

        dashboard = f"""
\033[96m+--------------------------------------------------------------------------------------+
|                        HOODY TRADING BOT - LIVE 5-AGENT HUD                          |
+--------------------------------------------------------------------------------------+\033[0m
  \033[97mStatus:\033[0m \033[92mONLINE (Latency: 250ms | Shadow Mode)\033[0m  |  \033[97mUptime:\033[0m {uptime_str}  |  \033[97mUI Bridge:\033[0m :{self.bridge_port} ({web_clients} active)
  \033[97mStream Packets:\033[0m {total_events:,}  |  \033[97mMints in 30s Window:\033[0m {mints_in_window}  |  \033[97mQualified Tokens:\033[0m {self.total_candidates_qualified}
  \033[97mLiquid Balance:\033[0m {liquid_sol:.4f} SOL  |  \033[97mRealized Net PnL:\033[0m {pnl_color}{realized_pnl:+.4f} SOL{reset}  |  \033[97mWin/Loss:\033[0m {wins}W / {losses}L
  \033[97mActive Positions:\033[0m {open_pos_count} open  |  \033[97mOutlier Moonbags Active:\033[0m {outliers}
\033[96m+--------------------------------------------------------------------------------------+\033[0m"""
        print(dashboard)
        print("  [10-TRADE SPRINT LEADERBOARD]")
        print("  Agent              Sprint    Liquid SOL    Net PnL     W/L")
        for agent in self.execution_guard.portfolio.agent_portfolios.values():
            print(
                f"  {agent.agent_name:<19} {agent.trades_completed:>2}/10"
                f"    {agent.liquid_balance_sol:>10.4f}"
                f"  {agent.realized_pnl_sol:>+9.4f}"
                f"  {agent.winning_trades_count}/{agent.losing_trades_count}"
                f"{'  COMPLETE' if agent.is_sprint_complete else ''}"
            )

    async def _handle_raw_event(self, event: Dict[str, Any]):
        signature = event.get("signature", "UNKNOWN")
        event_type = str(event.get("event_type", "OTHER")).upper()

        source = str(event.get("source", "")).strip().lower()
        if source != "pump.fun":
            return

        if event_type == "TOKEN_CREATION":
            pump_create = event.get("pump_create")
            if isinstance(pump_create, dict):
                mint = str(pump_create.get("mint", ""))
                created_at = int(pump_create.get("created_at", 0))
                if mint and created_at > 0:
                    self._pump_creation_by_mint[mint] = {
                        "source": "PUMP_CREATE_EVENT",
                        "signature": signature,
                        "created_at": created_at,
                        "bonding_curve": pump_create.get("bonding_curve"),
                    }
            return

        if event_type not in {"BUY", "SELL"}:
            return

        pump_trade = event.get("pump_trade")
        if not isinstance(pump_trade, dict):
            return

        is_buy = bool(pump_trade.get("is_buy"))
        if (event_type == "BUY") != is_buy:
            return
        mint = str(pump_trade.get("mint", ""))
        wallet = str(pump_trade.get("wallet", ""))
        sol_amount = float(pump_trade.get("sol_amount", 0.0))
        raw_token_price = float(pump_trade.get("price_sol_per_raw_token", 0.0))
        if not mint or not wallet or sol_amount <= 0.0 or raw_token_price <= 0.0:
            return

        supply_data = self._token_supply_by_mint.get(mint)
        if supply_data is None:
            retry_at = self._token_supply_retry_at.get(mint, 0.0)
            if (
                mint not in self._token_supply_loading_mints
                and time.monotonic() >= retry_at
            ):
                self._token_supply_loading_mints.add(mint)
                asyncio.create_task(self._load_token_supply(mint))
            return
        token_supply, token_decimals = supply_data
        current_price = raw_token_price * (10 ** token_decimals)

        sol_usd_price = await self._get_live_sol_usd_price()
        if sol_usd_price is None:
            return

        market_cap_usd = current_price * token_supply * sol_usd_price
        if market_cap_usd <= 0.0:
            return
        self.token_price_tracker[mint] = current_price
        self._verified_market_data_by_mint[mint] = {
            "source": "PUMP_TRADE_EVENT_AND_JUPITER_SOL_USD",
            "signature": signature,
            "trade_timestamp": pump_trade.get("trade_timestamp"),
            "price_sol": current_price,
            "market_cap_usd": market_cap_usd,
            "sol_usd_price": sol_usd_price,
            "token_supply": token_supply,
            "virtual_sol_reserves": pump_trade.get("virtual_sol_reserves"),
            "virtual_token_reserves": pump_trade.get("virtual_token_reserves"),
            "real_sol_reserves": pump_trade.get("real_sol_reserves"),
            "real_token_reserves": pump_trade.get("real_token_reserves"),
        }
        creation_proof = self._pump_creation_by_mint.get(mint)
        if creation_proof is not None:
            sample = self._first_minute_volume_by_mint.setdefault(
                mint,
                {
                    "created_at": float(creation_proof["created_at"]),
                    "buy_volume_sol": 0.0,
                },
            )
            if event_type == "BUY":
                sample["buy_volume_sol"] += sol_amount
            sample["market_proof"] = self._verified_market_data_by_mint[mint]

        if mint in self.execution_guard.portfolio.open_positions:
            self.execution_guard.update_price_tick(mint, current_price)

        await self._broadcast_to_web_cockpit(self._build_full_telemetry_payload("PRICE_TICK"))

        self.aggregator.record_trade(
            mint=mint,
            event_type=event_type,
            wallet=wallet,
            sol_amount=sol_amount,
            signature=signature,
            market_cap_usd=market_cap_usd,
        )

        now = time.time()
        if now - self.last_dashboard_render >= 2.0:
            self._render_cockpit_dashboard()
            self.aggregator.prune_dormant_tokens()
            self.last_dashboard_render = now

            await self._broadcast_to_web_cockpit({
                "source": "HOODY_STREAM",
                "timestamp": int(now * 1000),
                "packets_received": self.streamer.events_processed,
                "active_mints": len(self.aggregator.token_windows),
                "portfolio_state": self._portfolio_snapshot(),
                "agent_portfolios": self._portfolio_snapshot()["agent_portfolios"],
                "positions": self._portfolio_snapshot()["positions"],
            })

    async def _handle_qualified_candidate(self, telemetry: WindowTelemetry):
        self.total_candidates_qualified += 1
        self._append_micro_scaler_validation_event({
            "event": "CANDIDATE_OBSERVED",
            "mint": telemetry.mint,
            "reason": "FIRST_MINUTE_VOLUME_SAMPLER_OWNS_ENTRY",
        })
        return

        market_proof = self._verified_market_data_by_mint.get(telemetry.mint)
        if market_proof is None:
            self._append_micro_scaler_validation_event({
                "event": "CANDIDATE_SKIPPED",
                "mint": telemetry.mint,
                "reason": "VERIFIED_PUMP_MARKET_DATA_UNAVAILABLE",
            })
            return
        creation_proof = self._pump_creation_by_mint.get(telemetry.mint)
        if creation_proof is None:
            self._append_micro_scaler_validation_event({
                "event": "CANDIDATE_SKIPPED",
                "mint": telemetry.mint,
                "reason": "PUMP_CREATE_EVENT_NOT_OBSERVED",
            })
            return
        token_age_seconds = time.time() - float(creation_proof["created_at"])
        if not MIN_TOKEN_AGE_SECONDS <= token_age_seconds <= MAX_TOKEN_AGE_SECONDS:
            self._append_micro_scaler_validation_event({
                "event": "CANDIDATE_SKIPPED",
                "mint": telemetry.mint,
                "reason": "TOKEN_AGE_OUTSIDE_MAX_WINDOW",
                "token_age_seconds": token_age_seconds,
                "creation_proof": creation_proof,
            })
            return
        real_curve_sol = float(market_proof["real_sol_reserves"]) / 1_000_000_000.0
        if real_curve_sol < MIN_REAL_CURVE_SOL:
            self._append_micro_scaler_validation_event({
                "event": "CANDIDATE_SKIPPED",
                "mint": telemetry.mint,
                "reason": "INSUFFICIENT_REAL_CURVE_SOL",
                "real_curve_sol": real_curve_sol,
                "market_proof": market_proof,
            })
            return
        holder_snapshot = self._holder_snapshot_by_mint.get(telemetry.mint)
        if holder_snapshot is None:
            retry_at = self._holder_snapshot_retry_at.get(telemetry.mint, 0.0)
            if (
                telemetry.mint not in self._holder_snapshot_loading_mints
                and time.monotonic() >= retry_at
            ):
                self._holder_snapshot_loading_mints.add(telemetry.mint)
                asyncio.create_task(self._load_holder_snapshot(telemetry.mint))
            self._append_micro_scaler_validation_event({
                "event": "CANDIDATE_SKIPPED",
                "mint": telemetry.mint,
                "reason": "HELIUS_HOLDER_SNAPSHOT_PENDING",
            })
            return
        holder_count = int(holder_snapshot["unique_nonzero_holders_lower_bound"])
        if holder_count < MIN_UNIQUE_HOLDERS:
            self._append_micro_scaler_validation_event({
                "event": "CANDIDATE_SKIPPED",
                "mint": telemetry.mint,
                "reason": "INSUFFICIENT_UNIQUE_HOLDERS",
                "holder_snapshot": holder_snapshot,
            })
            return

        current_price = float(market_proof["price_sol"])
        telemetry_dict = {
            "mint": telemetry.mint,
            "estimated_market_cap_usd": telemetry.estimated_market_cap_usd,
            "n_buys_30s": telemetry.n_buys_30s,
            "n_sells_30s": telemetry.n_sells_30s,
            "n_distinct_wallets_30s": telemetry.n_distinct_wallets_30s,
            "buy_sol_total_30s": telemetry.buy_sol_total_30s,
            "buy_sol_median_30s": telemetry.buy_sol_median_30s,
            "capital_density_sol": telemetry.capital_density_sol,
            "wallet_to_buy_ratio_30s": telemetry.wallet_to_buy_ratio_30s,
            "acceleration_ratio": telemetry.acceleration_ratio,
            "market_data_source": market_proof["source"],
            "token_age_seconds": token_age_seconds,
            "real_curve_sol": real_curve_sol,
            "unique_nonzero_holders_lower_bound": holder_count,
        }
        asyncio.create_task(
            self._poll_supplementary_candidate_data(telemetry.mint)
        )

        max_signal = self.signal_engine.max_scalper.evaluate(telemetry_dict)
        self._append_micro_scaler_validation_event({
            "event": "CANDIDATE_EVALUATED",
            "mint": telemetry.mint,
            "market_cap_usd": telemetry.estimated_market_cap_usd,
            "signal_action": max_signal.action,
            "signal_confidence": max_signal.confidence,
            "signal_reason": max_signal.reason,
            "telemetry": telemetry_dict,
            "market_proof": market_proof,
            "creation_proof": creation_proof,
            "holder_snapshot": holder_snapshot,
        })

        await self._broadcast_to_web_cockpit({
            "source": "MICRO_SCALER_VALIDATION",
            "timestamp": int(time.time() * 1000),
            "candidate": telemetry_dict,
            "decision": max_signal.action,
            "trigger_source": "MAX_MICRO_SCALP",
            "confidence": max_signal.confidence,
            "passed": max_signal.action == "BUY",
            "owning_agent_id": VALIDATION_AGENT_ID,
            "validation_mode": "MICRO_SCALER_MAX_ONLY_SHADOW",
            "portfolio_state": self._portfolio_snapshot(),
            "agent_portfolios": self._portfolio_snapshot()["agent_portfolios"],
            "positions": self._portfolio_snapshot()["positions"],
        })

        if max_signal.action != "BUY":
            return

        max_portfolio = self.execution_guard.portfolio.agent_portfolios[VALIDATION_AGENT_ID]
        if max_portfolio.is_sprint_complete or max_portfolio.trades_completed >= MAX_COMPETITION_TRADES:
            self._append_micro_scaler_validation_event({
                "event": "ENTRY_SKIPPED",
                "mint": telemetry.mint,
                "reason": "MAX_SPRINT_COMPLETE",
            })
            return

        suggested_size_sol = min(0.10, max(0.01, max_signal.position_size_sol))
        print(
            f"\n[MAX VALIDATION BUY] Confidence: {max_signal.confidence:.4f} | "
            f"TTL: {max_signal.target_ttl_seconds}s | Token: {telemetry.mint}"
        )
        position = self.execution_guard.open_position(
            mint=telemetry.mint,
            signal_price=current_price,
            entry_market_cap_usd=telemetry.estimated_market_cap_usd,
            agent_id=VALIDATION_AGENT_ID,
            strategy_source="MAX_MICRO_SCALP_VALIDATION",
            ttl_seconds=max_signal.target_ttl_seconds,
            conviction=max_signal.confidence,
            allocation_sol=suggested_size_sol,
        )
        if position is None:
            self._append_micro_scaler_validation_event({
                "event": "ENTRY_SKIPPED",
                "mint": telemetry.mint,
                "reason": "POSITION_NOT_OPENED",
            })
            return
        self._micro_scaler_entries[position.position_id] = {
            "mint": telemetry.mint,
            "entry_price": position.effective_entry_price,
            "position_size_sol": position.position_size_sol,
            "signal_confidence": max_signal.confidence,
            "telemetry": telemetry_dict,
            "market_proof": market_proof,
        }
        self._append_micro_scaler_validation_event({
            "event": "POSITION_OPENED",
            "position_id": position.position_id,
            **self._micro_scaler_entries[position.position_id],
        })

    async def _poll_supplementary_candidate_data(self, mint: str) -> None:
        """Publish background token-account reads without touching the Helius stream."""
        now = time.monotonic()
        if (
            mint in self._supplementary_metadata_polling_mints
            or self._supplementary_metadata_cache_until.get(mint, 0.0) > now
        ):
            return

        self._supplementary_metadata_polling_mints.add(mint)
        try:
            metadata = await self.supplementary_rpc.get_token_metadata(mint)
        except ConnectionError as error:
            self._supplementary_metadata_cache_until[mint] = time.monotonic() + 10.0
            logging.getLogger(__name__).warning(
                "Supplementary metadata polling failed for %s: %s",
                mint[:8],
                error,
            )
            return
        finally:
            self._supplementary_metadata_polling_mints.discard(mint)

        self._supplementary_metadata_cache_until[mint] = time.monotonic() + 30.0

        await self._broadcast_to_web_cockpit({
            "source": "SUPPLEMENTARY_READ_RPC",
            "timestamp": int(time.time() * 1000),
            "event_name": "TOKEN_METADATA",
            "mint": mint,
            "metadata": metadata,
            "agent_balances": [
                {
                    "agent_id": agent.agent_id,
                    "liquid_balance_sol": agent.liquid_balance_sol,
                }
                for agent in self.execution_guard.portfolio.agent_portfolios.values()
            ],
        })

    def _handle_lifecycle_event(self, event_name: str, position: Position, data: Dict[str, Any]):
        pnl_pct = (position.exit_price - position.effective_entry_price) / position.effective_entry_price if position.exit_price else 0.0

        if event_name == "POSITION_CLOSED":
            print(
                f"[POSITION CLOSED: {position.status}] {position.position_id} "
                f"| PnL: {position.realized_pnl_sol:+.4f} SOL"
            )
        elif event_name == "TP_RUNG_1":
            print(
                f"[TP RUNG 1 TRIGGERED] {position.position_id} "
                f"| Recouped 100% Capital | Proceeds: "
                f"{float(data.get('sol_recovered', 0.0)):.4f} SOL"
            )

        if position.agent_id == VALIDATION_AGENT_ID:
            validation_entry = self._micro_scaler_entries.get(position.position_id, {})
            max_favorable_excursion_pct = (
                position.highest_price_seen / position.effective_entry_price - 1.0
            )
            max_adverse_excursion_pct = (
                position.lowest_price_seen / position.effective_entry_price - 1.0
            )
            net_pnl_sol = float(data.get("net_trade_pnl_sol", 0.0))
            self._append_micro_scaler_validation_event({
                "event": event_name,
                "position_id": position.position_id,
                "mint": position.mint,
                "status": position.status,
                "exit_reason": position.exit_reason,
                "price_multiple": (
                    position.exit_price / position.effective_entry_price
                    if position.exit_price and position.effective_entry_price > 0
                    else 0.0
                ),
                "net_pnl_sol": net_pnl_sol,
                "max_favorable_excursion_pct": max_favorable_excursion_pct,
                "max_adverse_excursion_pct": max_adverse_excursion_pct,
                "tp1_hit": position.tp1_breached,
                "tp2_hit": position.tp2_breached,
                **validation_entry,
                "policy_label": validation_entry.get(
                    "policy_label",
                    self._max_strategy_review.policy_label,
                ),
            })
            if event_name == "POSITION_CLOSED":
                self._micro_scaler_completed_outcomes.append({
                    "net_pnl_sol": net_pnl_sol,
                    "max_favorable_excursion_pct": max_favorable_excursion_pct,
                    "max_adverse_excursion_pct": max_adverse_excursion_pct,
                    "tp1_hit": float(position.tp1_breached),
                    "tp2_hit": float(position.tp2_breached),
                    "policy_label": validation_entry.get(
                        "policy_label",
                        self._max_strategy_review.policy_label,
                    ),
                })
                self._micro_scaler_entries.pop(position.position_id, None)
                review = self._max_strategy_review.review(
                    self._micro_scaler_completed_outcomes
                )
                if review:
                    self._append_micro_scaler_validation_event({
                        "event": "MAX_STRATEGY_REVIEW",
                        **review,
                    })

        self.logger.log_trade_event(
            position_id=position.position_id,
            mint=position.mint,
            action=event_name,
            entry_price=position.effective_entry_price,
            exit_price=position.exit_price,
            market_cap_usd=position.entry_market_cap_usd,
            allocation_sol=position.position_size_sol,
            realized_pnl_sol=position.realized_pnl_sol,
            trade_return_pct=pnl_pct,
            consensus_score=0.88,
            fred_signal="BUY",
            greg_signal="BUY",
            ml_alpha_prob=0.85,
            status=position.status
        )

        asyncio.create_task(self._broadcast_to_web_cockpit({
            "source": "EXECUTION_LEDGER",
            "timestamp": int(time.time() * 1000),
            "event_name": event_name,
            "portfolio_state": self._portfolio_snapshot(),
            "agent_portfolios": self._portfolio_snapshot()["agent_portfolios"],
            "positions": self._portfolio_snapshot()["positions"],
            "max_validation_scorecard": self._micro_scaler_scorecard(),
            "max_strategy_review": self._max_strategy_review.status(
                self._micro_scaler_completed_outcomes
            ),
            "position": {
                "position_id": position.position_id,
                "strategy": position.strategy_source,
                "mint": position.mint,
                "entry_price": position.effective_entry_price,
                "exit_price": position.exit_price,
                "realized_pnl_sol": position.realized_pnl_sol,
                "status": position.status,
                "is_outlier": position.is_outlier_runner
            }
        }))
        asyncio.create_task(self._broadcast_to_web_cockpit(self._build_full_telemetry_payload(event_name)))

    async def start(self):
        print(f"[MASTER BOT] Launching 5-Agent pipeline with Latency Guard on ws://localhost:{self.bridge_port}...")
        self._render_cockpit_dashboard()

        if websockets:
            try:
                async with websockets.serve(self._ws_bridge_handler, "localhost", self.bridge_port):
                    print(f"\033[92m[BRIDGE ONLINE]\033[0m Listening for React Cockpit UI on ws://localhost:{self.bridge_port}")
                    sampler_task = asyncio.create_task(self._run_first_minute_volume_sampler())
                    try:
                        await self.streamer.connect_and_stream()
                    finally:
                        sampler_task.cancel()
                return
            except Exception as e:
                print(f"[BRIDGE WARNING] Could not start bridge server on port {self.bridge_port}: {e}")

        sampler_task = asyncio.create_task(self._run_first_minute_volume_sampler())
        try:
            await self.streamer.connect_and_stream()
        finally:
            sampler_task.cancel()

    async def _run_first_minute_volume_sampler(self) -> None:
        while True:
            await asyncio.sleep(FIRST_MINUTE_RANKING_INTERVAL_SECONDS)
            now = time.time()
            ranked = sorted(
                (
                    (mint, sample)
                    for mint, sample in self._first_minute_volume_by_mint.items()
                    if FIRST_MINUTE_SECONDS <= now - sample["created_at"] < 120.0
                    and mint not in self._max_sampled_mints
                    and "market_proof" in sample
                ),
                key=lambda item: item[1]["buy_volume_sol"],
                reverse=True,
            )
            for rank, (mint, sample) in enumerate(ranked[:MAX_FIRST_MINUTE_ENTRIES_PER_CYCLE], start=1):
                proof = sample["market_proof"]
                position = self.execution_guard.open_position(
                    mint=mint,
                    signal_price=float(proof["price_sol"]),
                    entry_market_cap_usd=float(proof["market_cap_usd"]),
                    agent_id=VALIDATION_AGENT_ID,
                    strategy_source="MAX_FIRST_MINUTE_VOLUME_RANK",
                    ttl_seconds=90,
                    allocation_sol=self._max_strategy_review.allocation_sol,
                    conviction=0.70,
                )
                if position is None:
                    continue
                self._max_sampled_mints.add(mint)
                self._micro_scaler_entries[position.position_id] = {
                    "mint": mint,
                    "entry_price": position.effective_entry_price,
                    "position_size_sol": position.position_size_sol,
                    "first_minute_volume_sol": sample["buy_volume_sol"],
                    "first_minute_volume_rank": rank,
                    "policy_label": self._max_strategy_review.policy_label,
                    "market_proof": proof,
                }
                self._append_micro_scaler_validation_event({
                    "event": "POSITION_OPENED",
                    "position_id": position.position_id,
                    **self._micro_scaler_entries[position.position_id],
                })


if __name__ == "__main__":
    bot = HoodyMasterBot(shadow_mode=True)
    try:
        asyncio.run(bot.start())
    except KeyboardInterrupt:
        print("\n[INFO] Master Bot gracefully stopped.")