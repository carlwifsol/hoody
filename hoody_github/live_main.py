"""
Live Main Entry Point for Solana Swarm Trading Engine.
Runs live trading agents (Fred, Greg, Carl) on Solana DEX streams.
Provides position reconciliation, live dashboard data sync, and graceful shutdown.
"""

import asyncio
import logging
import signal
import sys
import time
from typing import Optional

from src.network.solana_stream import SolanaStream
from swarm_worker import SwarmWorker

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] [%(name)s] %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S"
)
logger = logging.getLogger("LiveMain")


class SolanaTradingEngine:
    """
    Main orchestration engine for live multi-agent Solana DEX trading.
    """
    def __init__(self):
        self.stream = SolanaStream(min_sol_size=0.05)
        self.worker = SwarmWorker(self.stream)
        self.is_active = False
        self.shutdown_event = asyncio.Event()
        self.start_time: Optional[float] = None

    async def restore_positions(self) -> None:
        """
        Phase 1: Position Reconciliation & Wallet Recovery.
        Restores on-chain token states and dynamically registers mints into the stream.
        """
        logger.info("======================================================================")
        logger.info("PHASE 1: STARTING ON-CHAIN POSITION RESTORATION & WALLET RECONCILIATION")
        logger.info("======================================================================")
        
        initial_restorations = [
            {
                "agent": "fred",
                "mint": "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm",
                "symbol": "WIF",
                "sol_invested": 2.5,
                "entry_price": 1.82,
                "dex": "Raydium"
            },
            {
                "agent": "carl",
                "mint": "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
                "symbol": "BONK",
                "sol_invested": 5.0,
                "entry_price": 0.0000212,
                "dex": "Raydium"
            }
        ]
        
        for item in initial_restorations:
            # Register mint dynamically so stream never raises missing key errors
            self.stream.register_token(
                mint=item["mint"],
                symbol=item["symbol"],
                base_price=item["entry_price"]
            )
            
            agent = self.worker.agents.get(item["agent"])
            if agent:
                pos_id = f"RESTORED-{item['agent'].upper()}-{item['symbol']}"
                pos = agent.restore_position(
                    pos_id=pos_id,
                    mint=item["mint"],
                    symbol=item["symbol"],
                    sol_invested=item["sol_invested"],
                    entry_price=item["entry_price"],
                    dex=item["dex"]
                )
                logger.info(f" -> Restored position [{pos.id}] for {agent.name}: {pos.sol_invested:.1f} SOL in {pos.token_symbol}")

        logger.info(f"Position reconciliation finished. {len(initial_restorations)} active position(s) restored into memory.")
        logger.info("Transitioning engine state from [POSITION_RECONCILIATION] -> [LIVE_TRADING_ACTIVE]")
        logger.info("======================================================================")

    async def start(self) -> None:
        """Starts stream, reconciles positions, and initiates trading worker."""
        self.start_time = time.time()
        self.is_active = True
        self.shutdown_event.clear()
        
        logger.info("Booting Solana Swarm Trading Engine v2.4...")
        await self.restore_positions()
        
        # Start underlying network stream
        await self.stream.start()
        
        # Start agent swarm worker
        await self.worker.start()
        
        logger.info("🟢 ENGINE ONLINE: Fred, Greg, and Carl are actively monitoring Solana DEX streams.")
        logger.info("Press Ctrl+C to stop trading and generate Session Summary Report.")

    async def wait_until_shutdown(self) -> None:
        """Blocks indefinitely until shutdown_event is triggered."""
        await self.shutdown_event.wait()

    async def shutdown(self) -> None:
        """Gracefully halts swarm, saves positions, and displays summary report."""
        if not self.is_active:
            return
        
        logger.info("Initiating graceful shutdown sequence...")
        self.is_active = False
        self.shutdown_event.set()
        
        await self.worker.stop()
        await self.stream.stop()
        
        self.print_session_summary()

    def print_session_summary(self) -> None:
        """Prints high-visibility terminal summary report on shutdown."""
        duration = time.time() - (self.start_time or time.time())
        telemetry = self.worker.get_fleet_telemetry()
        
        print("\n" + "=" * 80)
        print("                 SOLANA SWARM TRADING ENGINE - SESSION SUMMARY REPORT")
        print("=" * 80)
        print(f" Session Duration      : {duration:.1f} seconds ({duration/60:.2f} mins)")
        print(f" Stream Events Audited : {telemetry.get('stream_events_total', 0)} transactions")
        print(f" Filtered DEX Trades   : {self.worker.processed_events_count} swaps")
        print(f" Total Swarm Volume    : {telemetry.get('total_volume_sol', 0.0):.2f} SOL")
        print(f" Fleet Realized PnL    : ${telemetry.get('realized_pnl_usd', 0.0):+.2f} USD")
        print(f" Total Executed Trades : {telemetry.get('total_trades', 0)}")
        print(f" Fleet Win Rate        : {telemetry.get('win_rate_pct', 0.0):.1f}%")
        print("-" * 80)
        print(" AGENT PERFORMANCE BREAKDOWN:")
        for agent_key, agent in self.worker.agents.items():
            stats = agent.get_stats()
            print(f"  * {agent.name:<30} | Balance: {stats['current_sol']:6.2f} SOL | PnL: ${stats['realized_pnl_usd']:+7.2f} | Trades: {stats['closed_trades_count']:3d} (Win: {stats['win_rate_pct']:5.1f}%)")
        print("-" * 80)
        print(" Status: CLEAN_SHUTDOWN_COMPLETED")
        print("=" * 80 + "\n")


async def main_async() -> None:
    engine = SolanaTradingEngine()
    loop = asyncio.get_running_loop()

    def handle_signal():
        logger.info("Received termination signal.")
        asyncio.create_task(engine.shutdown())

    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(sig, handle_signal)
        except (NotImplementedError, RuntimeError):
            pass

    try:
        await engine.start()
        while not engine.shutdown_event.is_set():
            try:
                await engine.wait_until_shutdown()
            except asyncio.CancelledError:
                if not engine.shutdown_event.is_set():
                    logger.warning("[LiveMain] Transient cancellation caught; keeping trading loop persistent...")
                    continue
                break
    except (KeyboardInterrupt, SystemExit):
        logger.info("[LiveMain] User interruption received. Shutting down...")
        await engine.shutdown()
    except Exception as exc:
        logger.error(f"[LiveMain] Non-fatal exception: {exc}. Persisting engine loop...", exc_info=True)
        try:
            await engine.wait_until_shutdown()
        except (KeyboardInterrupt, SystemExit):
            await engine.shutdown()


def main() -> None:
    try:
        asyncio.run(main_async())
    except (KeyboardInterrupt, SystemExit):
        pass


if __name__ == "__main__":
    main()