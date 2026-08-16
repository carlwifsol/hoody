from __future__ import annotations

import json
import sqlite3
import time
from pathlib import Path
from typing import Any, Dict, Iterable, Optional


DEFAULT_DB_PATH = Path("research") / "curve_execution_ledger.db"


class CurveOutcomeLedger:
    def __init__(self, db_path: Path | str = DEFAULT_DB_PATH) -> None:
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._initialize()

    def _connect(self) -> sqlite3.Connection:
        connection = sqlite3.connect(self.db_path)
        connection.row_factory = sqlite3.Row
        return connection

    def _initialize(self) -> None:
        with self._connect() as connection:
            connection.executescript(
                """
                PRAGMA journal_mode=WAL;

                CREATE TABLE IF NOT EXISTS curve_candidates (
                    mint TEXT PRIMARY KEY,
                    snapshot_timestamp REAL NOT NULL,
                    observation_end_timestamp REAL NOT NULL,
                    created_at REAL NOT NULL,
                    selector_name TEXT NOT NULL,
                    selector_threshold REAL NOT NULL,
                    entry_size_sol REAL NOT NULL,
                    snapshot_provenance TEXT NOT NULL,
                    finalized_at REAL,
                    label_status TEXT NOT NULL DEFAULT 'PENDING'
                );

                CREATE TABLE IF NOT EXISTS curve_state_events (
                    event_id INTEGER PRIMARY KEY AUTOINCREMENT,
                    mint TEXT NOT NULL,
                    snapshot_timestamp REAL NOT NULL,
                    event_timestamp REAL NOT NULL,
                    phase TEXT NOT NULL CHECK (
                        phase IN ('PRE_SNAPSHOT', 'POST_SNAPSHOT')
                    ),
                    slot INTEGER,
                    signature TEXT,
                    side TEXT CHECK (side IN ('create', 'buy', 'sell')),
                    sol_amount REAL,
                    token_amount REAL,
                    virtual_sol_reserves REAL,
                    virtual_token_reserves REAL,
                    provenance TEXT NOT NULL CHECK (
                        provenance IN (
                            'canonical_account',
                            'decoded_trade',
                            'local_reconstruction'
                        )
                    ),
                    raw_event_json TEXT NOT NULL,
                    UNIQUE (
                        mint,
                        event_timestamp,
                        COALESCE(signature, ''),
                        COALESCE(side, '')
                    )
                );

                CREATE INDEX IF NOT EXISTS idx_curve_state_events_mint_time
                ON curve_state_events (mint, event_timestamp);

                CREATE TABLE IF NOT EXISTS curve_execution_labels (
                    mint TEXT PRIMARY KEY,
                    snapshot_timestamp REAL NOT NULL,
                    label_end_timestamp REAL NOT NULL,
                    label_status TEXT NOT NULL,
                    completeness_reason TEXT,
                    entry_event_timestamp REAL,
                    entry_virtual_sol_reserves REAL,
                    entry_virtual_token_reserves REAL,
                    entry_tokens_received REAL,
                    entry_gross_sol REAL NOT NULL,
                    buy_fee_sol REAL,
                    priority_fee_sol REAL,
                    sell_fee_sol REAL,
                    maximum_gross_sell_sol REAL,
                    maximum_gross_multiple REAL,
                    maximum_net_sell_sol REAL,
                    maximum_net_multiple REAL,
                    hit_150x_net_300s INTEGER,
                    hit_200x_net_300s INTEGER,
                    fee_inputs_complete INTEGER NOT NULL,
                    canonical_state_complete INTEGER NOT NULL,
                    source_provenance_summary TEXT NOT NULL,
                    calculated_at REAL NOT NULL
                );
                """
            )

    def register_candidate(
        self,
        *,
        mint: str,
        snapshot_timestamp: float,
        selector_name: str,
        selector_threshold: float,
        entry_size_sol: float = 0.025,
        snapshot_provenance: str = "local_reconstruction",
    ) -> None:
        with self._connect() as connection:
            connection.execute(
                """
                INSERT OR IGNORE INTO curve_candidates (
                    mint,
                    snapshot_timestamp,
                    observation_end_timestamp,
                    created_at,
                    selector_name,
                    selector_threshold,
                    entry_size_sol,
                    snapshot_provenance
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    mint,
                    snapshot_timestamp,
                    snapshot_timestamp + 300.0,
                    time.time(),
                    selector_name,
                    selector_threshold,
                    entry_size_sol,
                    snapshot_provenance,
                ),
            )

    def append_state(
        self,
        *,
        mint: str,
        event_timestamp: float,
        slot: Optional[int],
        signature: Optional[str],
        side: str,
        sol_amount: Optional[float],
        token_amount: Optional[float],
        virtual_sol_reserves: Optional[float],
        virtual_token_reserves: Optional[float],
        provenance: str,
        raw_event: Dict[str, Any],
    ) -> None:
        with self._connect() as connection:
            candidate = connection.execute(
                """
                SELECT snapshot_timestamp, observation_end_timestamp
                FROM curve_candidates
                WHERE mint = ?
                """,
                (mint,),
            ).fetchone()

            if candidate is None:
                return

            snapshot_timestamp = float(candidate["snapshot_timestamp"])
            observation_end = float(candidate["observation_end_timestamp"])

            if event_timestamp > observation_end:
                return

            phase = (
                "PRE_SNAPSHOT"
                if event_timestamp < snapshot_timestamp
                else "POST_SNAPSHOT"
            )

            connection.execute(
                """
                INSERT OR IGNORE INTO curve_state_events (
                    mint,
                    snapshot_timestamp,
                    event_timestamp,
                    phase,
                    slot,
                    signature,
                    side,
                    sol_amount,
                    token_amount,
                    virtual_sol_reserves,
                    virtual_token_reserves,
                    provenance,
                    raw_event_json
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    mint,
                    snapshot_timestamp,
                    event_timestamp,
                    phase,
                    slot,
                    signature,
                    side,
                    sol_amount,
                    token_amount,
                    virtual_sol_reserves,
                    virtual_token_reserves,
                    provenance,
                    json.dumps(raw_event, sort_keys=True, default=str),
                ),
            )

    def due_candidates(self, now: Optional[float] = None) -> Iterable[sqlite3.Row]:
        now = time.time() if now is None else now
        with self._connect() as connection:
            return connection.execute(
                """
                SELECT *
                FROM curve_candidates
                WHERE label_status = 'PENDING'
                  AND observation_end_timestamp <= ?
                ORDER BY observation_end_timestamp
                """,
                (now,),
            ).fetchall()

    def candidate_events(self, mint: str) -> list[sqlite3.Row]:
        with self._connect() as connection:
            return connection.execute(
                """
                SELECT *
                FROM curve_state_events
                WHERE mint = ?
                ORDER BY event_timestamp, event_id
                """,
                (mint,),
            ).fetchall()

    def save_label(self, result: Dict[str, Any]) -> None:
        with self._connect() as connection:
            connection.execute(
                """
                INSERT OR REPLACE INTO curve_execution_labels (
                    mint,
                    snapshot_timestamp,
                    label_end_timestamp,
                    label_status,
                    completeness_reason,
                    entry_event_timestamp,
                    entry_virtual_sol_reserves,
                    entry_virtual_token_reserves,
                    entry_tokens_received,
                    entry_gross_sol,
                    buy_fee_sol,
                    priority_fee_sol,
                    sell_fee_sol,
                    maximum_gross_sell_sol,
                    maximum_gross_multiple,
                    maximum_net_sell_sol,
                    maximum_net_multiple,
                    hit_150x_net_300s,
                    hit_200x_net_300s,
                    fee_inputs_complete,
                    canonical_state_complete,
                    source_provenance_summary,
                    calculated_at
                ) VALUES (
                    :mint,
                    :snapshot_timestamp,
                    :label_end_timestamp,
                    :label_status,
                    :completeness_reason,
                    :entry_event_timestamp,
                    :entry_virtual_sol_reserves,
                    :entry_virtual_token_reserves,
                    :entry_tokens_received,
                    :entry_gross_sol,
                    :buy_fee_sol,
                    :priority_fee_sol,
                    :sell_fee_sol,
                    :maximum_gross_sell_sol,
                    :maximum_gross_multiple,
                    :maximum_net_sell_sol,
                    :maximum_net_multiple,
                    :hit_150x_net_300s,
                    :hit_200x_net_300s,
                    :fee_inputs_complete,
                    :canonical_state_complete,
                    :source_provenance_summary,
                    :calculated_at
                )
                """,
                result,
            )
            connection.execute(
                """
                UPDATE curve_candidates
                SET label_status = ?, finalized_at = ?
                WHERE mint = ?
                """,
                (
                    result["label_status"],
                    result["calculated_at"],
                    result["mint"],
                ),
            )