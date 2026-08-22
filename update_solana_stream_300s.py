from pathlib import Path
import shutil


SOURCE = Path("src/network/solana_stream.py")
BACKUP = SOURCE.with_suffix(".py.bak")


def replace_once(text: str, old: str, new: str, label: str) -> str:
    count = text.count(old)
    if count != 1:
        raise RuntimeError(
            f"{label}: expected exactly one matching block, found {count}. "
            "No source file was modified."
        )
    return text.replace(old, new, 1)


def main() -> None:
    if not SOURCE.exists():
        raise SystemExit(f"Missing source file: {SOURCE}")

    original = SOURCE.read_text(encoding="utf-8")
    original = original.replace("\r\n", "\n").replace("\u00a0", " ")
    updated = original

    updated = replace_once(
        updated,
        "import requests\nimport websockets\n",
        """import requests
import websockets

from src.research.candidate_observer import CandidateObserver
""",
        "CandidateObserver import",
    )

    updated = replace_once(
        updated,
        """    def add_swap(self, timestamp: float, side: str, quote_sol: float, base_amount: float, wallet: str) -> None:
        if quote_sol <= 0 or base_amount <= 0:
            return
        self.ticks.append({
            "timestamp": timestamp,
            "side": side,
            "quote_sol": quote_sol,
            "base_amount": base_amount,
            "wallet": wallet,
            "price": quote_sol / base_amount,
        })


    def aggregate(self) -> Dict[str, Any]:
""",
        """    def add_swap(self, timestamp: float, side: str, quote_sol: float, base_amount: float, wallet: str) -> None:
        if quote_sol <= 0 or base_amount <= 0:
            return
        self.ticks.append({
            "timestamp": timestamp,
            "side": side,
            "quote_sol": quote_sol,
            "base_amount": base_amount,
            "wallet": wallet,
            "price": quote_sol / base_amount,
        })

    @property
    def timestamps(self) -> List[float]:
        return [
            float(tick["timestamp"])
            for tick in self.ticks
            if tick.get("timestamp") is not None
        ]

    @property
    def prices(self) -> List[float]:
        return [
            float(tick["price"])
            for tick in self.ticks
            if tick.get("price") is not None
        ]


    def aggregate(self) -> Dict[str, Any]:
""",
        "PostGraduationTracker forward-price adapter",
    )

    updated = replace_once(
        updated,
        """        self.window_tasks: Dict[
            str,
            asyncio.Task[Any],
        ] = {}


        self.completed_windows: Set[str] = set()""",
        """        self.window_tasks: Dict[
            str,
            asyncio.Task[Any],
        ] = {}
        self.observation_tasks: Dict[
            str,
            asyncio.Task[Any],
        ] = {}
        self.candidate_observer = CandidateObserver()

        self.completed_windows: Set[str] = set()""",
        "CandidateObserver stream state",
    )

    updated = replace_once(
        updated,
        """            or tracker is None
            or record is None
            or mint in self.completed_windows
        ):
            return""",
        """            or tracker is None
            or record is None
        ):
            return""",
        "Post-window swap acceptance",
    )

    updated = replace_once(
        updated,
        """        if (
            tracker is None
            or record is None
            or mint in self.completed_windows
        ):
            return""",
        """        if (
            tracker is None
            or record is None
        ):
            return""",
        "Post-window swap recheck",
    )

    updated = replace_once(
        updated,
        """    async def _finish_window(
        self,
        mint: str,
        on_trade: Optional[Callable[..., Any]],
    ) -> None:
""",
        """    def _cleanup_observation_state(self, mint: str) -> None:
        pool_task = self.pool_tasks.pop(mint, None)

        if pool_task and pool_task is not asyncio.current_task():
            pool_task.cancel()

        self.trackers.pop(mint, None)
        self.migrations.pop(mint, None)
        self.completed_windows.discard(mint)
        self.window_tasks.pop(mint, None)
        self.observation_tasks.pop(mint, None)

    async def _finalize_candidate_observation(self, mint: str) -> None:
        try:
            expiry = self.candidate_observer.next_expiry(mint)

            if expiry is None:
                return

            await asyncio.sleep(max(0.0, expiry - time.time()))

            completed = self.candidate_observer.finalize_due(
                self.trackers
            )

            if mint in completed:
                self.candidate_observer.export_labeled_csv()

                logger.info(
                    "[OBSERVER_COMPLETE] mint=%s | "
                    "forward path labeled through 300s",
                    mint,
                )
            else:
                logger.warning(
                    "[OBSERVER_PENDING] mint=%s was not finalized "
                    "at its expected observation expiry",
                    mint,
                )
        except asyncio.CancelledError:
            raise
        except Exception:
            logger.exception(
                "[OBSERVER_ERROR] Failed to finalize mint=%s",
                mint,
            )
        finally:
            self._cleanup_observation_state(mint)

    async def _finish_window(
        self,
        mint: str,
        on_trade: Optional[Callable[..., Any]],
    ) -> None:
""",
        "Observation finalizer insertion",
    )

    updated = replace_once(
        updated,
        """            if on_trade:
                result = on_trade(
                    mint,
                    0,
                    [],
                    float(
                        telemetry.get(
                            "wallet_to_buy_ratio_30s",
                            0.0,
                        )
                    ),
                    float(
                        telemetry.get(
                            "capital_density_sol",
                            0.0,
                        )
                    ),
                    float(
                        telemetry.get(
                            "acceleration_ratio",
                            0.0,
                        )
                    ),
                    telemetry,
                )


                if asyncio.iscoroutine(result):
                    await result


        except asyncio.CancelledError:
""",
        """            decision_snapshot_timestamp = time.time()

            decision: Dict[str, Any] = {
                "ml_probability": 0.0,
                "alpha_selected": False,
                "position_opened": False,
                "decision_reason": "ON_TRADE_CALLBACK_UNAVAILABLE",
            }

            if on_trade:
                result = on_trade(
                    mint,
                    0,
                    [],
                    float(
                        telemetry.get(
                            "wallet_to_buy_ratio_30s",
                            0.0,
                        )
                    ),
                    float(
                        telemetry.get(
                            "capital_density_sol",
                            0.0,
                        )
                    ),
                    float(
                        telemetry.get(
                            "acceleration_ratio",
                            0.0,
                        )
                    ),
                    telemetry,
                )

                if asyncio.iscoroutine(result):
                    result = await result

                if isinstance(result, dict):
                    decision = {
                        "ml_probability": float(
                            result.get("ml_probability", 0.0)
                            or 0.0
                        ),
                        "alpha_selected": bool(
                            result.get("alpha_selected", False)
                        ),
                        "position_opened": bool(
                            result.get("position_opened", False)
                        ),
                        "decision_reason": str(
                            result.get(
                                "decision_reason",
                                result.get("reason", ""),
                            )
                            or ""
                        ),
                    }

            telemetry["market_cap_usd"] = float(
                telemetry.get(
                    "current_market_cap_usd",
                    telemetry.get("market_cap_usd", 0.0),
                )
                or 0.0
            )

            registered = self.candidate_observer.register_candidate(
                telemetry=telemetry,
                decision=decision,
                snapshot_timestamp=decision_snapshot_timestamp,
            )

            if not registered:
                logger.warning(
                    "[OBSERVER_REGISTER_FAILED] mint=%s",
                    mint,
                )
                self._cleanup_observation_state(mint)
                return

            self.observation_tasks[mint] = asyncio.create_task(
                self._finalize_candidate_observation(mint)
            )

            logger.info(
                "[OBSERVER_REGISTERED] mint=%s | "
                "horizon=%.0fs",
                mint,
                self.candidate_observer.config.horizon_seconds,
            )

        except asyncio.CancelledError:
""",
        "Candidate registration",
    )

    updated = replace_once(
        updated,
        """        finally:
            task = self.pool_tasks.pop(
                mint,
                None,
            )


            if task and task is not asyncio.current_task():
                task.cancel()


            self.trackers.pop(
                mint,
                None,
            )


            self.window_tasks.pop(
                mint,
                None,
            )


    async def _processor""",
        """        finally:
            self.window_tasks.pop(
                mint,
                None,
            )


    async def _processor""",
        "32-second cleanup removal",
    )

    updated = replace_once(
        updated,
        """    async def _resolve_backfill_migration(
        self,
        signature: str,
        expected_block_time: float,
    ) -> Optional[Dict[str, Any]]:
""",
        """    async def _enrich_backfill_candidate(
        self,
        migration: Dict[str, Any],
        on_trade: Optional[Callable[..., Any]],
    ) -> None:
        logger.info(
            "[BACKFILL_SKIP_FORWARD_LABEL] mint=%s | "
            "historical backfill is not registered with CandidateObserver "
            "because it has no valid live 32s-to-300s forward path",
            migration.get("mint", "UNKNOWN"),
        )

    async def _resolve_backfill_migration(
        self,
        signature: str,
        expected_block_time: float,
    ) -> Optional[Dict[str, Any]]:
""",
        "Missing backfill method",
    )

    updated = replace_once(
        updated,
        """            for task in self.pool_tasks.values():
                task.cancel()


    def subscribe_token""",
        """            for task in self.pool_tasks.values():
                task.cancel()

            for task in self.observation_tasks.values():
                task.cancel()


    def subscribe_token""",
        "start_filtering shutdown observation tasks",
    )

    updated = replace_once(
        updated,
        """        for task in self.window_tasks.values():
            task.cancel()


    def disconnect""",
        """        for task in self.window_tasks.values():
            task.cancel()

        for task in self.observation_tasks.values():
            task.cancel()


    def disconnect""",
        "close shutdown observation tasks",
    )

    if updated == original:
        raise RuntimeError("No source changes were generated.")

    shutil.copy2(SOURCE, BACKUP)
    SOURCE.write_text(updated, encoding="utf-8")

    print({
        "updated_file": str(SOURCE),
        "backup_file": str(BACKUP),
        "candidate_observer_horizon_seconds": 300,
        "status": "UPDATED",
    })


if __name__ == "__main__":
    main()