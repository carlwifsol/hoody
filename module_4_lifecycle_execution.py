"""Five-agent sub-portfolio lifecycle execution guard.

The guard is a paper-execution boundary. Each agent owns an independent
1.0 SOL pool, and all fills settle against that pool so agents compound
standalone rather than sharing a global cash balance.
"""

import inspect
import time
from dataclasses import dataclass, field
from typing import Any, Awaitable, Callable, Dict, List, Optional, Union


AGENT_DEFINITIONS = (
    ("agent-fib", "FibAgent Fred"),
    ("agent-grid", "GridAgent Greg"),
    ("agent-ml", "ML Alpha Model"),
    ("agent-wally", "WalletTracker Wally"),
    ("agent-max", "MicroScaler Max"),
)
DEFAULT_ALLOCATION_SOL = 1.0
MIN_POSITION_SIZE_SOL = 0.01
MAX_POSITION_SIZE_SOL = 0.10
DEFAULT_POSITION_SIZE_SOL = 0.05
MAX_COMPETITION_TRADES = 10
MAX_HOLDING_SECONDS = 14400
HARD_STOP_LOSS_PCT = -0.20
TP_RUNG_1_MULTIPLE = 2.0
TP_RUNG_1_ALLOCATION = 0.50
TP_RUNG_2_MULTIPLE = 5.0
TP_RUNG_2_ALLOCATION = 0.30
TRAILING_STOP_PCT = 0.15
RAYDIUM_TRAILING_STOP_PCT = 0.20
MICRO_SCALP_TTL_SECONDS = 90
STANDARD_TTL_SECONDS = 300
EXECUTION_LATENCY_MS = 250
PRIORITY_FEE_SOL = 0.002


@dataclass
class TradeRung:
    rung_index: int
    target_multiple: float
    size_allocation: float
    executed: bool = False
    execution_price: Optional[float] = None
    executed_at: Optional[float] = None


@dataclass
class Position:
    position_id: str
    mint: str
    agent_id: str
    strategy_source: str
    raw_signal_price: float
    effective_entry_price: float
    entry_market_cap_usd: float
    position_size_sol: float
    total_tokens: float
    remaining_tokens: float
    highest_price_seen: float
    lowest_price_seen: float
    entry_timestamp: float
    max_ttl_seconds: int
    status: str
    rungs: List[TradeRung]
    hard_stop_loss_pct: float = HARD_STOP_LOSS_PCT
    trailing_stop_pct: float = TRAILING_STOP_PCT
    tp1_breached: bool = False
    tp2_breached: bool = False
    is_outlier_runner: bool = False
    migrated_to_raydium: bool = False
    accumulated_fees_sol: float = PRIORITY_FEE_SOL
    realized_pnl_sol: float = 0.0
    exit_price: Optional[float] = None
    exit_timestamp: Optional[float] = None
    exit_reason: Optional[str] = None


@dataclass
class AgentPortfolioState:
    agent_id: str
    agent_name: str
    initial_balance_sol: float = DEFAULT_ALLOCATION_SOL
    liquid_balance_sol: float = DEFAULT_ALLOCATION_SOL
    realized_pnl_sol: float = 0.0
    total_trades_count: int = 0
    winning_trades_count: int = 0
    losing_trades_count: int = 0
    outlier_runners_count: int = 0
    trades_completed: int = 0
    is_sprint_complete: bool = False
    open_positions: Dict[str, Position] = field(default_factory=dict)

    @property
    def total_equity_sol(self) -> float:
        return self.liquid_balance_sol + sum(
            position.position_size_sol for position in self.open_positions.values()
        )

    @property
    def win_rate_pct(self) -> float:
        if self.total_trades_count == 0:
            return 0.0
        return self.winning_trades_count / self.total_trades_count * 100.0

    @property
    def roi_pct(self) -> float:
        if self.initial_balance_sol == 0:
            return 0.0
        return self.realized_pnl_sol / self.initial_balance_sol * 100.0


@dataclass
class GlobalPortfolioState:
    agent_portfolios: Dict[str, AgentPortfolioState] = field(default_factory=dict)
    shadow_mode: bool = True

    @property
    def initial_balance_sol(self) -> float:
        return sum(agent.initial_balance_sol for agent in self.agent_portfolios.values())

    @property
    def liquid_balance_sol(self) -> float:
        return sum(agent.liquid_balance_sol for agent in self.agent_portfolios.values())

    @property
    def total_equity_sol(self) -> float:
        return sum(agent.total_equity_sol for agent in self.agent_portfolios.values())

    @property
    def realized_pnl_sol(self) -> float:
        return sum(agent.realized_pnl_sol for agent in self.agent_portfolios.values())

    @property
    def total_trades_count(self) -> int:
        return sum(agent.total_trades_count for agent in self.agent_portfolios.values())

    @property
    def winning_trades_count(self) -> int:
        return sum(agent.winning_trades_count for agent in self.agent_portfolios.values())

    @property
    def losing_trades_count(self) -> int:
        return sum(agent.losing_trades_count for agent in self.agent_portfolios.values())

    @property
    def outlier_runners_count(self) -> int:
        return sum(agent.outlier_runners_count for agent in self.agent_portfolios.values())

    @property
    def open_positions(self) -> Dict[str, Position]:
        return {
            mint: position
            for agent in self.agent_portfolios.values()
            for mint, position in agent.open_positions.items()
        }

    @property
    def win_rate_pct(self) -> float:
        if self.total_trades_count == 0:
            return 0.0
        return self.winning_trades_count / self.total_trades_count * 100.0


LifecycleCallbackType = Union[
    Callable[[str, Position, Dict[str, Any]], None],
    Callable[[str, Position, Dict[str, Any]], Awaitable[None]],
]


class LifecycleExecutionGuard:
    """Apply deterministic lifecycle rules to five isolated agent pools."""

    def __init__(
        self,
        allocation_per_agent_sol: float = DEFAULT_ALLOCATION_SOL,
        base_position_size_sol: float = DEFAULT_POSITION_SIZE_SOL,
        shadow_mode: bool = True,
        simulated_latency_ms: int = EXECUTION_LATENCY_MS,
        simulated_priority_fee_sol: float = PRIORITY_FEE_SOL,
        on_lifecycle_event: Optional[LifecycleCallbackType] = None,
        initial_balance_sol: Optional[float] = None,
    ) -> None:
        del initial_balance_sol
        if allocation_per_agent_sol != DEFAULT_ALLOCATION_SOL:
            raise ValueError("The five-agent architecture requires 1.0 SOL per agent")
        if base_position_size_sol <= 0:
            raise ValueError("base_position_size_sol must be positive")

        self.shadow_mode = shadow_mode
        self.base_position_size_sol = min(
            MAX_POSITION_SIZE_SOL,
            max(MIN_POSITION_SIZE_SOL, DEFAULT_POSITION_SIZE_SOL),
        )
        self.simulated_latency_ms = simulated_latency_ms
        self.simulated_priority_fee_sol = simulated_priority_fee_sol
        self.on_lifecycle_event = on_lifecycle_event
        self._position_sequence = 0
        self.portfolio = GlobalPortfolioState(
            shadow_mode=shadow_mode,
            agent_portfolios={
                agent_id: AgentPortfolioState(agent_id=agent_id, agent_name=agent_name)
                for agent_id, agent_name in AGENT_DEFINITIONS
            },
        )

    def _execution_delay(self) -> None:
        time.sleep(self.simulated_latency_ms / 1000.0)

    @staticmethod
    def _entry_slippage(market_cap_usd: float) -> float:
        return 0.025 if market_cap_usd <= 15000.0 else 0.015

    @staticmethod
    def _exit_slippage(market_cap_usd: float) -> float:
        return 0.025 if market_cap_usd <= 15000.0 else 0.015

    def open_position(
        self,
        mint: str,
        signal_price: float,
        entry_market_cap_usd: float,
        agent_id: str = "agent-ml",
        strategy_source: str = "ML_ALPHA",
        ttl_seconds: int = STANDARD_TTL_SECONDS,
        allocation_sol: Optional[float] = None,
        conviction: float = 0.65,
    ) -> Optional[Position]:
        agent = self.portfolio.agent_portfolios.get(agent_id)
        if agent is None or signal_price <= 0 or entry_market_cap_usd < 0:
            return None
        if mint in agent.open_positions:
            return None
        if agent.is_sprint_complete or agent.trades_completed >= MAX_COMPETITION_TRADES:
            agent.is_sprint_complete = not agent.open_positions
            return None

        normalized_conviction = min(1.0, max(0.0, conviction))
        conviction_size = MIN_POSITION_SIZE_SOL + (
            MAX_POSITION_SIZE_SOL - MIN_POSITION_SIZE_SOL
        ) * normalized_conviction
        size_sol = conviction_size if allocation_sol is None else allocation_sol
        size_sol = min(MAX_POSITION_SIZE_SOL, max(MIN_POSITION_SIZE_SOL, size_sol))
        if size_sol <= 0 or agent.liquid_balance_sol < size_sol + self.simulated_priority_fee_sol:
            return None

        self._execution_delay()
        entry_slippage = self._entry_slippage(entry_market_cap_usd)
        effective_entry_price = signal_price * (1.0 + entry_slippage)
        now = time.time()
        self._position_sequence += 1
        position = Position(
            position_id=f"POS-{mint[:6]}-{self._position_sequence}",
            mint=mint,
            agent_id=agent_id,
            strategy_source=strategy_source,
            raw_signal_price=signal_price,
            effective_entry_price=effective_entry_price,
            entry_market_cap_usd=entry_market_cap_usd,
            position_size_sol=size_sol,
            total_tokens=size_sol / effective_entry_price,
            remaining_tokens=size_sol / effective_entry_price,
            highest_price_seen=effective_entry_price,
            lowest_price_seen=effective_entry_price,
            entry_timestamp=now,
            max_ttl_seconds=ttl_seconds,
            status="OPEN",
            rungs=[
                TradeRung(1, TP_RUNG_1_MULTIPLE, TP_RUNG_1_ALLOCATION),
                TradeRung(2, TP_RUNG_2_MULTIPLE, TP_RUNG_2_ALLOCATION),
            ],
            accumulated_fees_sol=self.simulated_priority_fee_sol,
        )
        agent.liquid_balance_sol -= size_sol + self.simulated_priority_fee_sol
        agent.open_positions[mint] = position
        self._emit_event("POSITION_OPENED", position, {"agent_id": agent_id})
        return position

    def update_price_tick(
        self,
        mint: str,
        current_price: float,
        migrated_to_raydium: bool = False,
    ) -> Optional[Position]:
        position = self.portfolio.open_positions.get(mint)
        if position is None or current_price <= 0:
            return None
        agent = self.portfolio.agent_portfolios[position.agent_id]
        now = time.time()
        effective_price = current_price * (1.0 - self._exit_slippage(position.entry_market_cap_usd))
        position.highest_price_seen = max(position.highest_price_seen, effective_price)
        position.lowest_price_seen = min(position.lowest_price_seen, effective_price)
        position.migrated_to_raydium |= migrated_to_raydium
        elapsed = now - position.entry_timestamp
        multiple = effective_price / position.effective_entry_price
        pnl_pct = multiple - 1.0

        if elapsed >= MAX_HOLDING_SECONDS:
            self._close_full_position(position, agent, effective_price, "4H_MAX", "CLOSED_4H_MAX")
            return position
        if not position.tp1_breached and pnl_pct <= HARD_STOP_LOSS_PCT:
            self._close_full_position(position, agent, effective_price, "HARD_STOP_LOSS", "CLOSED_STOP_LOSS")
            return position
        if not position.tp1_breached and elapsed >= position.max_ttl_seconds:
            self._close_full_position(position, agent, effective_price, "TTL_EXPIRED", "CLOSED_TTL_EXPIRED")
            return position

        for rung in position.rungs:
            if rung.executed or multiple < rung.target_multiple:
                continue
            self._execute_partial_sale(position, agent, rung, effective_price, now, multiple)

        if position.tp1_breached and position.remaining_tokens > 0:
            allowed_drop = RAYDIUM_TRAILING_STOP_PCT if position.migrated_to_raydium else TRAILING_STOP_PCT
            drop_from_peak = (position.highest_price_seen - effective_price) / position.highest_price_seen
            if drop_from_peak >= allowed_drop:
                self._close_full_position(position, agent, effective_price, "TRAILING_STOP", "CLOSED_TRAILING_STOP")
        return position

    def _execute_partial_sale(
        self,
        position: Position,
        agent: AgentPortfolioState,
        rung: TradeRung,
        market_price: float,
        now: float,
        multiple: float,
    ) -> None:
        self._execution_delay()
        tokens_sold = min(position.total_tokens * rung.size_allocation, position.remaining_tokens)
        net_proceeds = tokens_sold * market_price - self.simulated_priority_fee_sol
        rung.executed = True
        rung.execution_price = market_price
        rung.executed_at = now
        position.remaining_tokens -= tokens_sold
        position.realized_pnl_sol += net_proceeds
        position.accumulated_fees_sol += self.simulated_priority_fee_sol
        agent.liquid_balance_sol += net_proceeds
        if rung.rung_index == 1:
            position.tp1_breached = True
        elif rung.rung_index == 2:
            position.tp2_breached = True
            position.is_outlier_runner = True
            position.status = "OUTLIER_RUNNER"
            agent.outlier_runners_count += 1
        self._emit_event(
            f"TP_RUNG_{rung.rung_index}",
            position,
            {"multiple": multiple, "sol_recovered": net_proceeds, "agent_id": position.agent_id},
        )

    def _close_full_position(
        self,
        position: Position,
        agent: AgentPortfolioState,
        exit_price: float,
        reason: str,
        status: str,
    ) -> None:
        self._execution_delay()
        net_proceeds = position.remaining_tokens * exit_price - self.simulated_priority_fee_sol
        position.remaining_tokens = 0.0
        position.status = status
        position.exit_price = exit_price
        position.exit_timestamp = time.time()
        position.exit_reason = reason
        position.accumulated_fees_sol += self.simulated_priority_fee_sol
        position.realized_pnl_sol += net_proceeds
        net_trade_pnl = position.realized_pnl_sol - position.position_size_sol - self.simulated_priority_fee_sol
        agent.liquid_balance_sol += net_proceeds
        agent.realized_pnl_sol += net_trade_pnl
        if net_trade_pnl > 0:
            agent.winning_trades_count += 1
        else:
            agent.losing_trades_count += 1
        agent.total_trades_count += 1
        agent.trades_completed += 1
        agent.open_positions.pop(position.mint, None)
        agent.is_sprint_complete = (
            agent.trades_completed >= MAX_COMPETITION_TRADES
            and not agent.open_positions
        )
        self._emit_event(
            "POSITION_CLOSED",
            position,
            {"exit_price": exit_price, "net_trade_pnl_sol": net_trade_pnl, "reason": reason, "agent_id": position.agent_id},
        )

    def _emit_event(self, event_name: str, position: Position, data: Dict[str, Any]) -> None:
        if self.on_lifecycle_event is None:
            return
        try:
            result = self.on_lifecycle_event(event_name, position, data)
            if inspect.isawaitable(result):
                try:
                    import asyncio
                    asyncio.get_running_loop().create_task(result)
                except RuntimeError:
                    result.close()
        except Exception:
            pass
