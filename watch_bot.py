"""Autonomous supervisor for the Hoody runtime."""

from __future__ import annotations

import asyncio
import contextlib
import os
import re
import signal
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")


PROJECT_ROOT = Path(__file__).resolve().parent
HEALTH_LOG_PATH = PROJECT_ROOT / "bot_health.log"
STALL_TIMEOUT_SECONDS = 30.0
INITIAL_RESTART_DELAY_SECONDS = 1.0
MAX_RESTART_DELAY_SECONDS = 30.0


class BotWatchdog:
    """Restart the bot after a process failure or an inactive ingestion stream."""

    def __init__(self) -> None:
        self._stopping = False
        self._last_packet_count = 0
        self._last_packet_at: Optional[float] = None

    @staticmethod
    def _timestamp() -> str:
        return datetime.now(timezone.utc).isoformat()

    def _log_health(self, level: str, message: str) -> None:
        entry = f"{self._timestamp()} [{level}] {message}"
        with HEALTH_LOG_PATH.open("a", encoding="utf-8") as handle:
            handle.write(entry + "\n")

    async def _stream_output(
        self,
        stream: asyncio.StreamReader,
        stream_name: str,
    ) -> None:
        while line := await stream.readline():
            text = line.decode("utf-8", errors="replace").rstrip()
            print(text)
            if "[WARNING]" in text or "[ERROR]" in text:
                self._log_health(stream_name, text)
            self._record_packet_progress(text)

    def _record_packet_progress(self, text: str) -> None:
        marker = "Stream Packets:"
        plain_text = re.sub(r"\x1b\[[0-?]*[ -/]*[@-~]", "", text)
        if marker not in plain_text:
            return
        try:
            count_text = plain_text.split(marker, 1)[1].split("|", 1)[0].strip()
            packet_count = int(count_text.replace(",", ""))
        except ValueError:
            self._log_health("WARNING", f"Could not parse packet count: {text}")
            return
        if packet_count > self._last_packet_count:
            self._last_packet_count = packet_count
            self._last_packet_at = asyncio.get_running_loop().time()

    async def _stop_process(
        self,
        process: asyncio.subprocess.Process,
    ) -> None:
        if process.returncode is not None:
            return
        if sys.platform == "win32":
            with contextlib.suppress(ProcessLookupError):
                process.send_signal(signal.CTRL_BREAK_EVENT)
        else:
            with contextlib.suppress(ProcessLookupError):
                process.send_signal(signal.SIGINT)
        try:
            await asyncio.wait_for(process.wait(), timeout=10.0)
        except asyncio.TimeoutError:
            process.terminate()
            await process.wait()

    async def _run_once(self) -> str:
        self._last_packet_count = 0
        self._last_packet_at = asyncio.get_running_loop().time()
        creationflags = (
            getattr(__import__("subprocess"), "CREATE_NEW_PROCESS_GROUP", 0)
            if sys.platform == "win32"
            else 0
        )
        process = await asyncio.create_subprocess_exec(
            sys.executable,
            "main_bot.py",
            cwd=PROJECT_ROOT,
            env={**os.environ, "PYTHONIOENCODING": "utf-8"},
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
            creationflags=creationflags,
        )
        self._log_health("INFO", f"Started main_bot.py (PID {process.pid})")
        output_tasks = [
            asyncio.create_task(self._stream_output(process.stdout, "STDOUT")),
            asyncio.create_task(self._stream_output(process.stderr, "STDERR")),
        ]

        reason = "process exited"
        try:
            while process.returncode is None and not self._stopping:
                await asyncio.sleep(1.0)
                elapsed = asyncio.get_running_loop().time() - self._last_packet_at
                if elapsed >= STALL_TIMEOUT_SECONDS:
                    reason = f"ingestion stalled for {STALL_TIMEOUT_SECONDS:.0f}s"
                    self._log_health("ERROR", reason)
                    await self._stop_process(process)
                    break
            await process.wait()
            if not self._stopping and reason == "process exited":
                reason = f"main_bot.py exited with code {process.returncode}"
                self._log_health("ERROR", reason)
            return reason
        finally:
            if self._stopping:
                await self._stop_process(process)
            await asyncio.gather(*output_tasks, return_exceptions=True)

    async def run(self) -> None:
        restart_delay = INITIAL_RESTART_DELAY_SECONDS
        while not self._stopping:
            reason = await self._run_once()
            if self._stopping:
                break
            self._log_health(
                "WARNING",
                f"Restarting main_bot.py after {reason}; retry in {restart_delay:.0f}s",
            )
            await asyncio.sleep(restart_delay)
            restart_delay = min(restart_delay * 2.0, MAX_RESTART_DELAY_SECONDS)

    def stop(self) -> None:
        self._stopping = True


async def main() -> None:
    watchdog = BotWatchdog()
    try:
        await watchdog.run()
    except asyncio.CancelledError:
        watchdog.stop()
        raise
    except KeyboardInterrupt:
        watchdog.stop()
        print("\n[WATCHDOG] Stopped main_bot.py gracefully.")


if __name__ == "__main__":
    asyncio.run(main())
