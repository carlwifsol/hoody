"""Persistent accounting database layer for trade execution and graduation research."""
import json
import logging
import sqlite3
import time
from pathlib import Path
from typing import Any, Dict, Optional

logger = logging.getLogger("execution_ledger")


class ExecutionLedger:
    def __init__(self, db_path: str = "storage/trading_ledger.db"):
        self.db_path = db_path
        Path(db_path).parent.mkdir(parents=True, exist_ok=True)
        self.connection = sqlite3.connect(db_path)
        self.connection.row_factory = sqlite3.Row
        self._init_schema()
        logger.info("[LEDGER_INIT] ExecutionLedger initialized at %s", db_path)

    def _init_schema(self) -> None:
        cursor = self.connection.cursor()
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS token_trades (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                token_mint TEXT NOT NULL,
                entry_price REAL NOT NULL,
                exit_price REAL,
                tokens_transacted REAL NOT NULL,
                net_pnl_sol REAL,
                execution_tier TEXT NOT NULL,
                final_status TEXT NOT NULL DEFAULT 'ACTIVE',
                timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
                buy_sol_total_30s REAL,
                buy_sol_median_30s REAL,
                buy_sol_max_30s REAL,
                n_buys_30s INTEGER,
                n_distinct_wallets_30s INTEGER,
                n_sells_30s INTEGER,
                wallet_to_buy_ratio_30s REAL,
                n_pump_fun_txs_post_grad INTEGER,
                mc_at_entry_sol REAL,
                ml_probability REAL,
                ml_reason TEXT,
                peak_multiple_from_entry REAL,
                hold_time_seconds REAL,
                UNIQUE(token_mint)
            )
        """)
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS pump_graduations (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                graduation_signature TEXT NOT NULL UNIQUE,
                token_mint TEXT NOT NULL,
                destination TEXT NOT NULL,
                pool_address TEXT NOT NULL,
                graduated_at REAL NOT NULL,
                detected_at REAL,
                slot INTEGER,
                window_seconds REAL NOT NULL DEFAULT 32.0,
                window_completed_at REAL,
                n_amm_swaps_post_grad INTEGER NOT NULL DEFAULT 0,
                n_buys_30s INTEGER NOT NULL DEFAULT 0,
                n_sells_30s INTEGER NOT NULL DEFAULT 0,
                buy_sol_total_30s REAL NOT NULL DEFAULT 0.0,
                buy_sol_median_30s REAL NOT NULL DEFAULT 0.0,
                buy_sol_avg_30s REAL NOT NULL DEFAULT 0.0,
                buy_sol_max_30s REAL NOT NULL DEFAULT 0.0,
                n_distinct_wallets_30s INTEGER NOT NULL DEFAULT 0,
                wallet_dispersion REAL NOT NULL DEFAULT 0.0,
                wallet_to_buy_ratio_30s REAL NOT NULL DEFAULT 0.0,
                capital_density_sol REAL NOT NULL DEFAULT 0.0,
                acceleration_ratio REAL NOT NULL DEFAULT 0.0,
                initial_pool_liquidity_sol REAL NOT NULL DEFAULT 0.0,
                initial_price_sol REAL NOT NULL DEFAULT 0.0,
                current_price_sol REAL NOT NULL DEFAULT 0.0,
                price_change_pct REAL NOT NULL DEFAULT 0.0,
                is_dump INTEGER NOT NULL DEFAULT 0,
                dexscreener_first_seen_at REAL,
                dexscreener_pair_url TEXT,
                enhanced_info_first_seen_at REAL,
                enhanced_info_within_1h INTEGER,
                enhanced_info_evidence TEXT,
                raw_telemetry_json TEXT NOT NULL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )
        """)
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_pump_graduations_time ON pump_graduations(graduated_at DESC)")
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_pump_graduations_mint ON pump_graduations(token_mint)")
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_pump_graduations_enhanced ON pump_graduations(enhanced_info_within_1h)")
        cursor.execute("PRAGMA table_info(token_trades)")
        existing_cols = {row[1] for row in cursor.fetchall()}
        new_cols = {
            "buy_sol_total_30s": "REAL", "buy_sol_median_30s": "REAL", "buy_sol_max_30s": "REAL",
            "n_buys_30s": "INTEGER", "n_distinct_wallets_30s": "INTEGER", "n_sells_30s": "INTEGER",
            "wallet_to_buy_ratio_30s": "REAL", "n_pump_fun_txs_post_grad": "INTEGER",
            "mc_at_entry_sol": "REAL", "ml_probability": "REAL", "ml_reason": "TEXT",
            "peak_multiple_from_entry": "REAL", "hold_time_seconds": "REAL",
        }
        for col, kind in new_cols.items():
            if col not in existing_cols:
                cursor.execute(f"ALTER TABLE token_trades ADD COLUMN {col} {kind}")
        try:
            cursor.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_token_mint_unique ON token_trades(token_mint)")
        except sqlite3.IntegrityError:
            logger.warning("[LEDGER_MIGRATE] Duplicate token mints prevent unique index creation")
        cursor.execute("PRAGMA table_info(pump_graduations)")

        existing_graduation_cols = {
            row[1]
            for row in cursor.fetchall()
        }

        graduation_candidate_cols = {
            "current_market_cap_usd": "REAL",
            "current_price_usd": "REAL",
            "current_liquidity_usd": "REAL",

            "volume_m5_usd": "REAL",
            "volume_h1_usd": "REAL",
            "buys_m5": "INTEGER",
            "sells_m5": "INTEGER",

            "price_change_m5_pct": "REAL",
            "price_change_h1_pct": "REAL",
            "price_change_h6_pct": "REAL",

            "dexscreener_order_paid": "INTEGER",
            "dexscreener_paid_checked_at": "REAL",
            "active_boosts": "INTEGER",

            "continuation_score": "REAL",
            "flush_reclaim_score": "REAL",
            "candidate_score": "REAL",
            "candidate_setup": "TEXT",
            "candidate_checked_at": "REAL",
        }

        for col, coltype in graduation_candidate_cols.items():
            if col not in existing_graduation_cols:
                cursor.execute(
                    f"ALTER TABLE pump_graduations "
                    f"ADD COLUMN {col} {coltype}"
                )

                logger.info(
                    "[GRADUATION_LEDGER_MIGRATE] "
                    "Added column %s (%s)",
                    col,
                    coltype,
                )            
        self.connection.commit()

    def log_trade(self, token_mint: str, entry_price: float, tokens_transacted: float,
                  execution_tier: str, status: str = "ACTIVE",
                  telemetry: Optional[Dict[str, Any]] = None,
                  ml_probability: Optional[float] = None,
                  ml_reason: Optional[str] = None) -> int:
        cursor = self.connection.cursor()
        t = telemetry or {}
        cursor.execute("""
            INSERT OR IGNORE INTO token_trades (
                token_mint, entry_price, tokens_transacted, execution_tier, final_status,
                buy_sol_total_30s, buy_sol_median_30s, buy_sol_max_30s,
                n_buys_30s, n_distinct_wallets_30s, n_sells_30s,
                wallet_to_buy_ratio_30s, n_pump_fun_txs_post_grad,
                mc_at_entry_sol, ml_probability, ml_reason
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (token_mint, entry_price, tokens_transacted, execution_tier, status,
              t.get("buy_sol_total_30s"), t.get("buy_sol_median_30s"), t.get("buy_sol_max_30s"),
              t.get("n_buys_30s"), t.get("n_distinct_wallets_30s"), t.get("n_sells_30s"),
              t.get("wallet_to_buy_ratio_30s"), t.get("n_pump_fun_txs_post_grad"),
              t.get("mc_at_entry_sol"), ml_probability, ml_reason))
        self.connection.commit()
        if cursor.rowcount == 0:
            logger.warning("[LEDGER_DUP] Mint %s already in ledger, skipped", token_mint[:12])
            return 0
        row_id = int(cursor.lastrowid or 0)
        logger.info("[LEDGER_LOG] Trade entry recorded. ID: %s, Mint: %s, Tier: %s", row_id, token_mint[:12], execution_tier)
        return row_id

    def upsert_graduation_window(
        self,
        telemetry: Dict[str, Any],
    ) -> int:
        cursor = self.connection.cursor()

        payload = {
            "graduation_signature": telemetry.get("signature"),
            "token_mint": telemetry.get("mint"),
            "destination": telemetry.get("destination"),
            "pool_address": telemetry.get("pool"),

            "graduated_at": telemetry.get("graduated_at"),
            "detected_at": telemetry.get("detected_at"),
            "slot": telemetry.get("slot"),

            "window_seconds": telemetry.get(
                "token_age_seconds",
                32.0,
            ),
            "window_completed_at": time.time(),

            "n_amm_swaps_post_grad": telemetry.get(
                "n_amm_swaps_post_grad",
                0,
            ),
            "n_buys_30s": telemetry.get("n_buys_30s", 0),
            "n_sells_30s": telemetry.get("n_sells_30s", 0),

            "buy_sol_total_30s": telemetry.get(
                "buy_sol_total_30s",
                0.0,
            ),
            "buy_sol_median_30s": telemetry.get(
                "buy_sol_median_30s",
                0.0,
            ),
            "buy_sol_avg_30s": telemetry.get(
                "buy_sol_avg_30s",
                0.0,
            ),
            "buy_sol_max_30s": telemetry.get(
                "buy_sol_max_30s",
                0.0,
            ),

            "n_distinct_wallets_30s": telemetry.get(
                "n_distinct_wallets_30s",
                0,
            ),
            "wallet_dispersion": telemetry.get(
                "wallet_dispersion",
                0.0,
            ),
            "wallet_to_buy_ratio_30s": telemetry.get(
                "wallet_to_buy_ratio_30s",
                0.0,
            ),
            "capital_density_sol": telemetry.get(
                "capital_density_sol",
                0.0,
            ),
            "acceleration_ratio": telemetry.get(
                "acceleration_ratio",
                0.0,
            ),

            "initial_pool_liquidity_sol": telemetry.get(
                "initial_pool_liquidity_sol",
                0.0,
            ),
            "initial_price_sol": telemetry.get(
                "initial_price",
                0.0,
            ),
            "current_price_sol": telemetry.get(
                "current_price",
                0.0,
            ),
            "price_change_pct": telemetry.get(
                "price_change_pct",
                0.0,
            ),
            "is_dump": int(
                bool(telemetry.get("is_dump", False))
            ),

            "current_market_cap_usd": telemetry.get(
                "current_market_cap_usd",
                0.0,
            ),
            "current_price_usd": telemetry.get(
                "current_price_usd",
                0.0,
            ),
            "current_liquidity_usd": telemetry.get(
                "current_liquidity_usd",
                0.0,
            ),

            "volume_m5_usd": telemetry.get(
                "volume_m5_usd",
                0.0,
            ),
            "volume_h1_usd": telemetry.get(
                "volume_h1_usd",
                0.0,
            ),
            "buys_m5": telemetry.get("buys_m5", 0),
            "sells_m5": telemetry.get("sells_m5", 0),

            "price_change_m5_pct": telemetry.get(
                "price_change_m5_pct",
                0.0,
            ),
            "price_change_h1_pct": telemetry.get(
                "price_change_h1_pct",
                0.0,
            ),
            "price_change_h6_pct": telemetry.get(
                "price_change_h6_pct",
                0.0,
            ),

            "dexscreener_order_paid": int(
                bool(
                    telemetry.get(
                        "dexscreener_order_paid",
                        False,
                    )
                )
            ),
            "dexscreener_paid_checked_at": telemetry.get(
                "dexscreener_paid_checked_at",
                None,
            ),
            "active_boosts": telemetry.get(
                "active_boosts",
                0,
            ),

            "continuation_score": telemetry.get(
                "continuation_score",
                0.0,
            ),
            "flush_reclaim_score": telemetry.get(
                "flush_reclaim_score",
                0.0,
            ),
            "candidate_score": telemetry.get(
                "candidate_score",
                0.0,
            ),
            "candidate_setup": telemetry.get(
                "candidate_setup",
                "NONE",
            ),
            "candidate_checked_at": time.time(),

            "raw_telemetry_json": json.dumps(
                telemetry,
                default=str,
            ),
        }

        cursor.execute(
            """
            INSERT INTO pump_graduations (
                graduation_signature,
                token_mint,
                destination,
                pool_address,

                graduated_at,
                detected_at,
                slot,

                window_seconds,
                window_completed_at,

                n_amm_swaps_post_grad,
                n_buys_30s,
                n_sells_30s,

                buy_sol_total_30s,
                buy_sol_median_30s,
                buy_sol_avg_30s,
                buy_sol_max_30s,

                n_distinct_wallets_30s,
                wallet_dispersion,
                wallet_to_buy_ratio_30s,
                capital_density_sol,
                acceleration_ratio,

                initial_pool_liquidity_sol,
                initial_price_sol,
                current_price_sol,
                price_change_pct,
                is_dump,

                current_market_cap_usd,
                current_price_usd,
                current_liquidity_usd,

                volume_m5_usd,
                volume_h1_usd,
                buys_m5,
                sells_m5,

                price_change_m5_pct,
                price_change_h1_pct,
                price_change_h6_pct,

                dexscreener_order_paid,
                dexscreener_paid_checked_at,
                active_boosts,

                continuation_score,
                flush_reclaim_score,
                candidate_score,
                candidate_setup,
                candidate_checked_at,

                raw_telemetry_json,
                updated_at
            )
            VALUES (
                :graduation_signature,
                :token_mint,
                :destination,
                :pool_address,

                :graduated_at,
                :detected_at,
                :slot,

                :window_seconds,
                :window_completed_at,

                :n_amm_swaps_post_grad,
                :n_buys_30s,
                :n_sells_30s,

                :buy_sol_total_30s,
                :buy_sol_median_30s,
                :buy_sol_avg_30s,
                :buy_sol_max_30s,

                :n_distinct_wallets_30s,
                :wallet_dispersion,
                :wallet_to_buy_ratio_30s,
                :capital_density_sol,
                :acceleration_ratio,

                :initial_pool_liquidity_sol,
                :initial_price_sol,
                :current_price_sol,
                :price_change_pct,
                :is_dump,

                :current_market_cap_usd,
                :current_price_usd,
                :current_liquidity_usd,

                :volume_m5_usd,
                :volume_h1_usd,
                :buys_m5,
                :sells_m5,

                :price_change_m5_pct,
                :price_change_h1_pct,
                :price_change_h6_pct,

                :dexscreener_order_paid,
                :dexscreener_paid_checked_at,
                :active_boosts,

                :continuation_score,
                :flush_reclaim_score,
                :candidate_score,
                :candidate_setup,
                :candidate_checked_at,

                :raw_telemetry_json,
                CURRENT_TIMESTAMP
            )
            ON CONFLICT(graduation_signature)
            DO UPDATE SET
                token_mint = excluded.token_mint,
                destination = excluded.destination,
                pool_address = excluded.pool_address,

                graduated_at = excluded.graduated_at,
                detected_at = excluded.detected_at,
                slot = excluded.slot,

                window_seconds = excluded.window_seconds,
                window_completed_at = excluded.window_completed_at,

                n_amm_swaps_post_grad =
                    excluded.n_amm_swaps_post_grad,
                n_buys_30s = excluded.n_buys_30s,
                n_sells_30s = excluded.n_sells_30s,

                buy_sol_total_30s =
                    excluded.buy_sol_total_30s,
                buy_sol_median_30s =
                    excluded.buy_sol_median_30s,
                buy_sol_avg_30s =
                    excluded.buy_sol_avg_30s,
                buy_sol_max_30s =
                    excluded.buy_sol_max_30s,

                n_distinct_wallets_30s =
                    excluded.n_distinct_wallets_30s,
                wallet_dispersion =
                    excluded.wallet_dispersion,
                wallet_to_buy_ratio_30s =
                    excluded.wallet_to_buy_ratio_30s,
                capital_density_sol =
                    excluded.capital_density_sol,
                acceleration_ratio =
                    excluded.acceleration_ratio,

                initial_pool_liquidity_sol =
                    excluded.initial_pool_liquidity_sol,
                initial_price_sol =
                    excluded.initial_price_sol,
                current_price_sol =
                    excluded.current_price_sol,
                price_change_pct =
                    excluded.price_change_pct,
                is_dump = excluded.is_dump,

                current_market_cap_usd =
                    excluded.current_market_cap_usd,
                current_price_usd =
                    excluded.current_price_usd,
                current_liquidity_usd =
                    excluded.current_liquidity_usd,

                volume_m5_usd =
                    excluded.volume_m5_usd,
                volume_h1_usd =
                    excluded.volume_h1_usd,
                buys_m5 = excluded.buys_m5,
                sells_m5 = excluded.sells_m5,

                price_change_m5_pct =
                    excluded.price_change_m5_pct,
                price_change_h1_pct =
                    excluded.price_change_h1_pct,
                price_change_h6_pct =
                    excluded.price_change_h6_pct,

                dexscreener_order_paid =
                    excluded.dexscreener_order_paid,
                dexscreener_paid_checked_at =
                    excluded.dexscreener_paid_checked_at,
                active_boosts =
                    excluded.active_boosts,

                continuation_score =
                    excluded.continuation_score,
                flush_reclaim_score =
                    excluded.flush_reclaim_score,
                candidate_score =
                    excluded.candidate_score,
                candidate_setup =
                    excluded.candidate_setup,
                candidate_checked_at =
                    excluded.candidate_checked_at,

                raw_telemetry_json =
                    excluded.raw_telemetry_json,
                updated_at = CURRENT_TIMESTAMP
            """,
            payload,
        )

        self.connection.commit()

        row_id = int(cursor.lastrowid or 0)

        logger.info(
            "[GRADUATION_LEDGER] Persisted %s | %s | %s | %s | %.4f",
            payload["token_mint"][:12],
            payload["destination"],
            payload["candidate_setup"],
            "PAID"
            if payload["dexscreener_order_paid"]
            else "UNPAID_OR_PENDING",
            float(payload["candidate_score"]),
        )

        return row_id

    def update_exit(self, token_mint: str, exit_price: float, net_pnl_sol: Optional[float],
                    status: str = "CLOSED", peak_multiple: Optional[float] = None,
                    hold_time_seconds: Optional[float] = None) -> bool:
        cursor = self.connection.cursor()
        cursor.execute("""
            UPDATE token_trades SET exit_price=?, net_pnl_sol=?, final_status=?,
            peak_multiple_from_entry=?, hold_time_seconds=?
            WHERE token_mint=? AND final_status IN ('ACTIVE', 'ACTIVE_PARTIAL')
        """, (exit_price, net_pnl_sol, status, peak_multiple, hold_time_seconds, token_mint))
        graduation_candidate_cols = {
            "current_market_cap_usd": "REAL",
            "current_price_usd": "REAL",
            "current_liquidity_usd": "REAL",

            "volume_m5_usd": "REAL",
            "volume_h1_usd": "REAL",
            "buys_m5": "INTEGER",
            "sells_m5": "INTEGER",

            "price_change_m5_pct": "REAL",
            "price_change_h1_pct": "REAL",
            "price_change_h6_pct": "REAL",

            "post_grad_drawdown_pct": "REAL",
            "recovery_from_floor_pct": "REAL",
            "support_retests": "INTEGER",
            "support_integrity_score": "REAL",

            "dexscreener_order_paid": "INTEGER",
            "dexscreener_paid_checked_at": "REAL",
            "active_boosts": "INTEGER",

            "continuation_score": "REAL",
            "flush_reclaim_score": "REAL",
            "candidate_score": "REAL",
            "candidate_setup": "TEXT",
            "candidate_checked_at": "REAL",
        }

        cursor.execute("PRAGMA table_info(pump_graduations)")
        existing_graduation_cols = {
            row[1] for row in cursor.fetchall()
        }

        for col, coltype in graduation_candidate_cols.items():
            if col not in existing_graduation_cols:
                cursor.execute(
                    f"ALTER TABLE pump_graduations "
                    f"ADD COLUMN {col} {coltype}"
                )        
        self.connection.commit()
        if cursor.rowcount > 0:
            logger.info("[LEDGER_UPDATE] Trade exit registered for %s. Status: %s", token_mint[:12], status)
            return True
        return False

    def get_active_trades(self) -> list:
        cursor = self.connection.cursor()
        cursor.execute("SELECT * FROM token_trades WHERE final_status IN ('ACTIVE', 'ACTIVE_PARTIAL')")
        return [dict(row) for row in cursor.fetchall()]

    def get_historical_trades(self, limit: Optional[int] = None) -> list:
        cursor = self.connection.cursor()
        if limit:
            cursor.execute("SELECT * FROM token_trades ORDER BY timestamp DESC LIMIT ?", (limit,))
        else:
            cursor.execute("SELECT * FROM token_trades ORDER BY timestamp DESC")
        return [dict(row) for row in cursor.fetchall()]

    def get_ml_training_data(self) -> list:
        cursor = self.connection.cursor()
        cursor.execute("""
            SELECT token_mint, buy_sol_total_30s, buy_sol_median_30s, buy_sol_max_30s,
            n_buys_30s, n_distinct_wallets_30s, n_sells_30s, wallet_to_buy_ratio_30s,
            n_pump_fun_txs_post_grad, ml_probability, net_pnl_sol, peak_multiple_from_entry,
            CASE WHEN net_pnl_sol > 0 THEN 1 ELSE 0 END AS outcome
            FROM token_trades WHERE final_status IN ('CLOSED', 'RUG_EVICTED', 'EVICTED')
            AND net_pnl_sol IS NOT NULL ORDER BY timestamp
        """)
        return [dict(row) for row in cursor.fetchall()]

    def get_summary_stats(self) -> dict:
        cursor = self.connection.cursor()
        cursor.execute("""
            SELECT COUNT(*) AS total_trades,
            COUNT(CASE WHEN final_status='CLOSED' THEN 1 END) AS closed_trades,
            COUNT(CASE WHEN final_status='RUG_EVICTED' THEN 1 END) AS rug_evicted,
            COUNT(CASE WHEN final_status='EVICTED' THEN 1 END) AS evicted,
            SUM(COALESCE(net_pnl_sol, 0)) AS total_pnl_sol,
            AVG(net_pnl_sol) AS avg_pnl_sol, MAX(net_pnl_sol) AS max_trade_pnl,
            MIN(net_pnl_sol) AS min_trade_pnl, AVG(peak_multiple_from_entry) AS avg_peak_multiple,
            COUNT(CASE WHEN peak_multiple_from_entry >= 2.0 THEN 1 END) AS trades_hit_2x,
            COUNT(CASE WHEN peak_multiple_from_entry >= 5.0 THEN 1 END) AS trades_hit_5x
            FROM token_trades
        """)
        row = cursor.fetchone()
        return {"total_trades": row[0] or 0, "closed_trades": row[1] or 0, "rug_evicted": row[2] or 0,
                "evicted": row[3] or 0, "total_pnl_sol": row[4] or 0.0, "avg_pnl_sol": row[5] or 0.0,
                "max_trade_pnl": row[6], "min_trade_pnl": row[7], "avg_peak_multiple": row[8],
                "trades_hit_2x": row[9] or 0, "trades_hit_5x": row[10] or 0}

    def get_win_rate_by_tier(self) -> list:
        cursor = self.connection.cursor()
        cursor.execute("""
            SELECT execution_tier, COUNT(*) AS total,
            SUM(CASE WHEN net_pnl_sol > 0 THEN 1 ELSE 0 END) AS wins,
            AVG(net_pnl_sol) AS avg_pnl, AVG(peak_multiple_from_entry) AS avg_multiple
            FROM token_trades WHERE final_status IN ('CLOSED', 'RUG_EVICTED', 'EVICTED')
            AND net_pnl_sol IS NOT NULL GROUP BY execution_tier
        """)
        return [dict(row) for row in cursor.fetchall()]
