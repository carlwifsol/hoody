"""
HOODY Production Architecture - Module 2: Sliding Window Aggregator (Fixed)
===========================================================================
Description:
  Maintains in-memory 30-second sliding transaction windows per token.
  Dynamically calculates live telemetry:
    - n_buys_30s, n_sells_30s
    - n_distinct_wallets_30s
    - buy_sol_total_30s, buy_sol_median_30s, buy_sol_avg_30s
    - capital_density_sol
    - wallet_to_buy_ratio_30s
    - acceleration_ratio
  Evaluates admission gates:
    - Buys >= 22 | Wallets >= 8 | Capital Density >= 1.2 SOL | MC <= $50,000
  Emits qualified candidate token events to Module 3 (Multi-Agent Engine).

Requirements:
  pip install websockets aiohttp
"""

import asyncio
import collections
import statistics
import time
from typing import Dict, List, Optional, Set, Callable, Union, Awaitable, Any, Deque
from dataclasses import dataclass


@dataclass
class TradeEvent:
    timestamp: float
    event_type: str  # "BUY" or "SELL"
    mint: str
    wallet: str
    sol_amount: float
    signature: str


@dataclass
class WindowTelemetry:
    mint: str
    window_seconds: float
    n_buys_30s: int
    n_sells_30s: int
    n_distinct_wallets_30s: int
    buy_sol_total_30s: float
    buy_sol_median_30s: float
    buy_sol_avg_30s: float
    capital_density_sol: float
    wallet_to_buy_ratio_30s: float
    acceleration_ratio: float
    estimated_market_cap_usd: float
    passed_admission: bool
    rejection_reason: Optional[str] = None


CandidateCallbackType = Union[
    Callable[[WindowTelemetry], None],
    Callable[[WindowTelemetry], Awaitable[None]]
]


class SlidingWindowAggregator:
    def __init__(
        self,
        window_seconds: float = 30.0,
        min_buys: int = 22,
        min_wallets: int = 8,
        min_capital_density: float = 1.2,
        min_sells: int = 1,
        min_total_volume_sol: float = 1.0,
        max_market_cap_usd: float = 50000.0,
        on_candidate_qualified: Optional[CandidateCallbackType] = None
    ):
        self.window_seconds = window_seconds
        self.min_buys = min_buys
        self.min_wallets = min_wallets
        self.min_capital_density = min_capital_density
        self.min_sells = min_sells
        self.min_total_volume_sol = min_total_volume_sol
        self.max_market_cap_usd = max_market_cap_usd
        self.on_candidate_qualified = on_candidate_qualified

        # In-memory per-token trade history queue: {mint_address: deque([TradeEvent, ...])}
        self.token_windows: Dict[str, Deque[TradeEvent]] = collections.defaultdict(collections.deque)

    def record_trade(
        self,
        mint: str,
        event_type: str,
        wallet: str,
        sol_amount: float,
        signature: str,
        market_cap_usd: float = 35000.0
    ) -> WindowTelemetry:
        """
        Appends a trade event to the token's window, prunes stale entries, and calculates telemetry.
        """
        now = time.time()
        trade = TradeEvent(
            timestamp=now,
            event_type=event_type.upper(),
            mint=mint,
            wallet=wallet,
            sol_amount=sol_amount,
            signature=signature
        )

        window = self.token_windows[mint]
        window.append(trade)

        # Prune transactions older than window_seconds (30s)
        cutoff_time = now - self.window_seconds
        while window and window[0].timestamp < cutoff_time:
            window.popleft()

        # Compute telemetry metrics
        telemetry = self._compute_telemetry(mint, window, now, market_cap_usd)

        # Check admission gates
        if telemetry.passed_admission and self.on_candidate_qualified:
            if asyncio.iscoroutinefunction(self.on_candidate_qualified):
                asyncio.create_task(self.on_candidate_qualified(telemetry))
            else:
                self.on_candidate_qualified(telemetry)

        return telemetry

    def _compute_telemetry(
        self,
        mint: str,
        window: Deque[TradeEvent],
        now: float,
        market_cap_usd: float
    ) -> WindowTelemetry:
        """
        Calculates mathematical window telemetry and evaluates admission gate conditions.
        """
        buys: List[TradeEvent] = [t for t in window if t.event_type == "BUY"]
        sells: List[TradeEvent] = [t for t in window if t.event_type == "SELL"]

        n_buys = len(buys)
        n_sells = len(sells)

        wallets: Set[str] = {t.wallet for t in window}
        n_distinct_wallets = len(wallets)

        buy_amounts = [t.sol_amount for t in buys]
        buy_sol_total = sum(buy_amounts) if buy_amounts else 0.0
        total_volume_sol = sum(t.sol_amount for t in window)
        buy_sol_avg = (buy_sol_total / n_buys) if n_buys > 0 else 0.0
        buy_sol_median = statistics.median(buy_amounts) if buy_amounts else 0.0

        # Capital density = Total SOL volume / Distinct Wallets
        capital_density = (buy_sol_total / n_distinct_wallets) if n_distinct_wallets > 0 else 0.0

        # Wallet dispersion ratio = Distinct Wallets / Total Buys
        wallet_to_buy_ratio = (n_distinct_wallets / n_buys) if n_buys > 0 else 0.0

        # Volume acceleration (recent 15s volume vs previous 15s volume)
        midpoint_time = now - (self.window_seconds / 2.0)
        recent_vol = sum(t.sol_amount for t in buys if t.timestamp >= midpoint_time)
        older_vol = sum(t.sol_amount for t in buys if t.timestamp < midpoint_time)
        acceleration = (recent_vol / older_vol) if older_vol > 0 else (1.0 if recent_vol > 0 else 0.0)

        # Evaluate Hard Admission Gates
        rejection_reasons = []
        if n_buys < self.min_buys:
            rejection_reasons.append(f"Buys {n_buys} < {self.min_buys}")
        if n_sells < self.min_sells:
            rejection_reasons.append(f"Sells {n_sells} < {self.min_sells}")
        if total_volume_sol < self.min_total_volume_sol:
            rejection_reasons.append(f"Volume {total_volume_sol:.2f} SOL < {self.min_total_volume_sol} SOL")
        if n_distinct_wallets < self.min_wallets:
            rejection_reasons.append(f"Wallets {n_distinct_wallets} < {self.min_wallets}")
        if capital_density < self.min_capital_density:
            rejection_reasons.append(f"Density {capital_density:.2f} SOL < {self.min_capital_density} SOL")
        if market_cap_usd > self.max_market_cap_usd:
            rejection_reasons.append(f"MC ${market_cap_usd:,.0f} > ${self.max_market_cap_usd:,.0f}")

        passed = len(rejection_reasons) == 0
        rejection_str = None if passed else " | ".join(rejection_reasons)

        return WindowTelemetry(
            mint=mint,
            window_seconds=self.window_seconds,
            n_buys_30s=n_buys,
            n_sells_30s=n_sells,
            n_distinct_wallets_30s=n_distinct_wallets,
            buy_sol_total_30s=round(buy_sol_total, 4),
            buy_sol_median_30s=round(buy_sol_median, 4),
            buy_sol_avg_30s=round(buy_sol_avg, 4),
            capital_density_sol=round(capital_density, 4),
            wallet_to_buy_ratio_30s=round(wallet_to_buy_ratio, 4),
            acceleration_ratio=round(acceleration, 2),
            estimated_market_cap_usd=market_cap_usd,
            passed_admission=passed,
            rejection_reason=rejection_str
        )

    def prune_dormant_tokens(self, max_idle_seconds: float = 120.0):
        """Removes tokens with no activity in the last max_idle_seconds to save memory."""
        now = time.time()
        dormant_mints = [
            mint for mint, window in self.token_windows.items()
            if not window or (now - window[-1].timestamp > max_idle_seconds)
        ]
        for mint in dormant_mints:
            del self.token_windows[mint]


# =====================================================================
# Standalone Test Suite for Module 2
# =====================================================================
def run_test():
    print("""
    ###################################################################
    #       HOODY BOT - MODULE 2: SLIDING WINDOW AGGREGATOR TEST      #
    ###################################################################
    """)

    def on_qualified(telemetry: WindowTelemetry):
        print(f"\n\033[92m[QUALIFIED ALPHA CANDIDATE DETECTED!]\033[0m")
        print(f"  Mint: {telemetry.mint}")
        print(f"  Metrics: Buys={telemetry.n_buys_30s} | Wallets={telemetry.n_distinct_wallets_30s} | Density={telemetry.capital_density_sol} SOL | Accel={telemetry.acceleration_ratio}x | MC=${telemetry.estimated_market_cap_usd:,.2f}")

    aggregator = SlidingWindowAggregator(on_candidate_qualified=on_qualified)

    # 1. Simulate Low-Activity Token (Should REJECT)
    print("[TEST 1] Simulating Low Activity Token ($SLOWCOIN)...")
    last_slow_telemetry: Optional[WindowTelemetry] = None
    for i in range(10):
        last_slow_telemetry = aggregator.record_trade(
            mint="SLOWCOIN_MINT_1111",
            event_type="BUY",
            wallet=f"wallet_{i}",
            sol_amount=0.05,
            signature=f"sig_slow_{i}",
            market_cap_usd=25000.0
        )
    if last_slow_telemetry is not None:
        print(f"  Result: Passed={last_slow_telemetry.passed_admission} | Reason: {last_slow_telemetry.rejection_reason}")

    # 2. Simulate High-Velocity Alpha Token (Should PASS)
    print("\n[TEST 2] Simulating High Velocity Token ($ALPHA_TOKEN)...")
    last_alpha_telemetry: Optional[WindowTelemetry] = None
    for i in range(25):
        # 25 buys from 12 distinct wallets with 1.5 SOL density
        wallet_id = f"wallet_{i % 12}"
        last_alpha_telemetry = aggregator.record_trade(
            mint="ALPHA_TOKEN_MINT_2222",
            event_type="BUY",
            wallet=wallet_id,
            sol_amount=0.8,
            signature=f"sig_alpha_{i}",
            market_cap_usd=42000.0
        )
    if last_alpha_telemetry is not None:
        print(f"  Result: Passed={last_alpha_telemetry.passed_admission} | Buys={last_alpha_telemetry.n_buys_30s} | Wallets={last_alpha_telemetry.n_distinct_wallets_30s} | Density={last_alpha_telemetry.capital_density_sol} SOL")


if __name__ == "__main__":
    run_test()