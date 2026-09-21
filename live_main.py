"""Canonical launcher for the Hoody five-agent sprint engine.

This entry point intentionally delegates to ``main_bot.py`` so both
``python live_main.py`` and ``python main_bot.py`` run the same pipeline.
"""

from __future__ import annotations

import argparse
import asyncio
import os
from typing import Sequence

from dotenv import load_dotenv

from main_bot import HoodyMasterBot

load_dotenv()


DEFAULT_BRIDGE_PORT = 8765
DEFAULT_ALLOCATION_PER_AGENT_SOL = 1.0
DEFAULT_BASE_POSITION_SIZE_SOL = 0.05


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Run the canonical Hoody five-agent 10-trade sprint engine."
    )
    parser.add_argument(
        "--ws-url",
        default=os.getenv("HELIUS_WS_URL") or os.getenv("SOLANA_WS_URL") or None,
        help="Solana WebSocket URL (default: HELIUS_WS_URL, SOLANA_WS_URL, or mainnet RPC).",
    )
    parser.add_argument(
        "--bridge-port",
        type=int,
        default=int(os.getenv("COCKPIT_BRIDGE_PORT", str(DEFAULT_BRIDGE_PORT))),
        help="React cockpit WebSocket port (default: COCKPIT_BRIDGE_PORT or 8765).",
    )
    return parser


async def run_bot(args: argparse.Namespace) -> None:
    bot = HoodyMasterBot(
        ws_url=args.ws_url,
        bridge_port=args.bridge_port,
        allocation_per_agent_sol=DEFAULT_ALLOCATION_PER_AGENT_SOL,
        base_position_size_sol=DEFAULT_BASE_POSITION_SIZE_SOL,
        shadow_mode=True,
    )
    await bot.start()


def main(argv: Sequence[str] | None = None) -> None:
    args = _build_parser().parse_args(argv)
    try:
        asyncio.run(run_bot(args))
    except KeyboardInterrupt:
        print("\n[INFO] Hoody sprint engine gracefully stopped.")


if __name__ == "__main__":
    main()
