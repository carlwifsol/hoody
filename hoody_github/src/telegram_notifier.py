"""Asynchronous, non-blocking Telegram alert dispatcher.

Reads TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID from .env and dispatches
formatted trade updates, position exits, milestone alerts, and paper trading summaries.
"""

import os
import json
import logging
import threading
import urllib.request
import urllib.parse
from typing import Optional

logger = logging.getLogger("orchestrator.telegram_notifier")


def send_telegram_msg_async(message: str) -> None:
    """Dispatches a formatted message to Telegram asynchronously in a background thread."""
    bot_token = os.getenv("TELEGRAM_BOT_TOKEN", "").strip().strip('"').strip("'").lstrip("=")
    chat_id = os.getenv("TELEGRAM_CHAT_ID", "").strip().strip('"').strip("'").lstrip("=")

    if not bot_token or not chat_id:
        logger.debug("[TELEGRAM] Missing TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID in environment.")
        return

    def _http_target():
        url = f"https://api.telegram.org/bot{bot_token}/sendMessage"
        payload = {
            "chat_id": chat_id,
            "text": message,
            "parse_mode": "HTML",
            "disable_web_page_preview": True
        }
        try:
            req = urllib.request.Request(
                url,
                data=json.dumps(payload).encode("utf-8"),
                headers={"Content-Type": "application/json"}
            )
            with urllib.request.urlopen(req, timeout=5) as resp:
                if resp.status == 200:
                    logger.debug("[TELEGRAM] Alert delivered successfully.")
        except Exception as e:
            logger.warning(f"⚠️ [TELEGRAM_ERR] Failed sending notification: {e}")

    thread = threading.Thread(target=_http_target, daemon=True)
    thread.start()


# --- PRE-FORMATTED HELPER ALERT FUNCTIONS ---

def notify_position_opened(mint: str, score: int, entry_price: float, size_sol: float, strategy: str) -> None:
    """Formats and dispatches trade entry notifications."""
    msg = (
        f"🎯 <b>POSITION OPENED</b>\n\n"
        f"<b>Mint:</b> <code>{mint}</code>\n"
        f"<b>Strategy:</b> {strategy}\n"
        f"<b>Score:</b> {score} / 1000\n"
        f"<b>Entry Price:</b> {entry_price:.8f} SOL\n"
        f"<b>Trade Size:</b> {size_sol:.4f} SOL"
    )
    send_telegram_msg_async(msg)


def notify_take_profit(mint: str, rung_index: int, exit_price: float, is_final: bool) -> None:
    """Formats and dispatches take-profit execution notifications."""
    header = "🏁 <b>FINAL TAKE-PROFIT CLOSED</b>" if is_final else f"💰 <b>TAKE-PROFIT RUNG {rung_index} HIT</b>"
    msg = (
        f"{header}\n\n"
        f"<b>Mint:</b> <code>{mint}</code>\n"
        f"<b>Exit Price:</b> {exit_price:.8f} SOL"
    )
    send_telegram_msg_async(msg)


def notify_stop_loss(mint: str, exit_price: float, pnl_pct: float) -> None:
    """Formats and dispatches stop-loss liquidation notifications."""
    msg = (
        f"🛑 <b>STOP-LOSS EXECUTED</b>\n\n"
        f"<b>Mint:</b> <code>{mint}</code>\n"
        f"<b>Exit Price:</b> {exit_price:.8f} SOL\n"
        f"<b>PnL:</b> {pnl_pct:+.2f}%"
    )
    send_telegram_msg_async(msg)


def notify_milestone(title: str, description: str, cumulative_pnl: float) -> None:
    """Formats and dispatches milestone achievement notifications."""
    msg = (
        f"🏆 <b>MILESTONE UNLOCKED: {title}</b>\n\n"
        f"{description}\n\n"
        f"<b>Cumulative PnL:</b> {cumulative_pnl:+.4f} SOL"
    )
    send_telegram_msg_async(msg)


def notify_agent_drawdown(agent_name: str, drawdown_pct: float, current_roi: float, peak_roi: float, timeframe: str = "24-hour") -> None:
    """Formats and dispatches notifications when an agent experiences a 10%+ drawdown."""
    msg = (
        f"⚠️ <b>AGENT DRAWDOWN ALERT ({timeframe.upper()})</b>\n\n"
        f"<b>Agent:</b> {agent_name}\n"
        f"<b>Drawdown:</b> -{drawdown_pct:.2f}%\n"
        f"<b>24h Peak ROI:</b> {peak_roi:+.2f}%\n"
        f"<b>Current ROI:</b> {current_roi:+.2f}%\n"
        f"<b>Status:</b> Safety Threshold Exceeded (≥10.0%)"
    )
    send_telegram_msg_async(msg)


def notify_paper_trading_summary(total_portfolio_sol: float, liquid_sol: float, open_sol: float, pnl_sol: float, total_trades: int) -> None:
    """Formats and dispatches periodic paper trading session summaries."""
    pnl_emoji = "🟢" if pnl_sol >= 0 else "🔴"
    msg = (
        f"🧪 <b>PAPER TRADING SESSION SUMMARY</b>\n\n"
        f"<b>Total Portfolio:</b> {total_portfolio_sol:.4f} SOL\n"
        f"<b>Liquid Wallet:</b> {liquid_sol:.4f} SOL\n"
        f"<b>Active Capital:</b> {open_sol:.4f} SOL\n"
        f"<b>Extraction PnL:</b> {pnl_emoji} {pnl_sol:+.4f} SOL\n"
        f"<b>Processed Trades:</b> {total_trades}"
    )
    send_telegram_msg_async(msg)