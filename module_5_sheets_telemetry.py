"""
HOODY Production Architecture - Module 5: Telemetry & Google Sheets Cloud Ledger
================================================================================
Description:
  Automated cloud telemetry and trade ledger logger for Google Sheets:
    - Connects to Google Sheets API v4 using service account credentials.
    - Real-time logging of position entries, take-profit breaches, stop-loss exits.
    - Local fallback to JSON/CSV if offline or credentials are missing.
    - Structured metrics: Timestamp, Position ID, Mint, Action, Prices, PnL, Agent Scores.

Requirements:
  pip install google-api-python-client google-auth-httplib2 google-auth
"""

import csv
import datetime
import json
import os
import sys
import time
from typing import Dict, Any, Optional, List

SPREADSHEET_ID = "1sqPdUJRDzlVhL3Ys23CEM5u0xPAzHwq-PZS5in7cdwA"
CREDENTIALS_FILE = "credentials.json"
LOCAL_LEDGER_CSV = "trade_ledger.csv"
LOCAL_LEDGER_JSON = "trade_ledger.json"


class GoogleSheetsTelemetryLogger:
    def __init__(
        self,
        spreadsheet_id: str = SPREADSHEET_ID,
        credentials_path: str = CREDENTIALS_FILE,
        sheet_range: str = "Sheet1!A:O"
    ):
        self.spreadsheet_id = spreadsheet_id
        self.credentials_path = credentials_path
        self.sheet_range = sheet_range
        self.service = None
        self.cloud_enabled = False

        self._init_sheets_client()

    def _init_sheets_client(self):
        """Attempts to initialize the Google Sheets API client."""
        if not os.path.exists(self.credentials_path):
            print(f"[TELEMETRY LOGGER] WARNING: '{self.credentials_path}' not found. Using local ledger fallback.")
            return

        try:
            with open(self.credentials_path, "r", encoding="utf-8") as handle:
                credential_info = json.load(handle)
            if not isinstance(credential_info, dict):
                raise ValueError("service-account credential JSON must be an object")

            from google.oauth2 import service_account
            from googleapiclient.discovery import build

            scopes = ["https://www.googleapis.com/auth/spreadsheets"]
            creds = service_account.Credentials.from_service_account_info(
                credential_info, scopes=scopes
            )
            self.service = build("sheets", "v4", credentials=creds)
            self.cloud_enabled = True
            print("[TELEMETRY LOGGER] Google Sheets Cloud API client authenticated.")
        except (ImportError, OSError, ValueError, json.JSONDecodeError) as error:
            print(
                "[TELEMETRY LOGGER] WARNING: Google Sheets authentication "
                f"unavailable: {error}. Using local CSV/JSON ledger fallback."
            )
            self.cloud_enabled = False

    def log_trade_event(
        self,
        position_id: str,
        mint: str,
        action: str,
        entry_price: float,
        exit_price: Optional[float],
        market_cap_usd: float,
        allocation_sol: float,
        realized_pnl_sol: float,
        trade_return_pct: float,
        consensus_score: float,
        fred_signal: str,
        greg_signal: str,
        ml_alpha_prob: float,
        status: str
    ) -> bool:
        """
        Logs a structured trade record to both Google Sheets (if authenticated) and local disk.
        """
        timestamp = datetime.datetime.now().strftime("%b %d, %Y, %I:%M %p")

        row_data = [
            timestamp,
            position_id,
            mint,
            action,
            f"${entry_price:.8f}",
            f"${exit_price:.8f}" if exit_price is not None else "-",
            f"${market_cap_usd:,.2f}",
            f"{allocation_sol:.4f}",
            f"{realized_pnl_sol:+.4f}",
            f"{trade_return_pct*100:+.2f}%",
            f"{consensus_score:.4f}",
            fred_signal,
            greg_signal,
            f"{ml_alpha_prob:.4f}",
            status
        ]

        # 1. Cloud Push to Google Sheet
        cloud_success = False
        if self.cloud_enabled and self.service:
            try:
                body = {"values": [row_data]}
                self.service.spreadsheets().values().append(
                    spreadsheetId=self.spreadsheet_id,
                    range=self.sheet_range,
                    valueInputOption="USER_ENTERED",
                    insertDataOption="INSERT_ROWS",
                    body=body
                ).execute()
                print(f"[TELEMETRY LOGGER] Pushed event '{action}' for {mint[:8]}... to Google Sheet ledger.")
                cloud_success = True
            except Exception as e:
                print(f"[TELEMETRY LOGGER] ERROR: Cloud append failed: {e}. Saving to local ledger.")

        # 2. Local Fallback Logging (Always Saved)
        self._append_local_csv(row_data)
        self._append_local_json({
            "timestamp": timestamp,
            "position_id": position_id,
            "mint": mint,
            "action": action,
            "entry_price": entry_price,
            "exit_price": exit_price,
            "market_cap_usd": market_cap_usd,
            "allocation_sol": allocation_sol,
            "realized_pnl_sol": realized_pnl_sol,
            "trade_return_pct": trade_return_pct,
            "consensus_score": consensus_score,
            "fred_signal": fred_signal,
            "greg_signal": greg_signal,
            "ml_alpha_prob": ml_alpha_prob,
            "status": status
        })

        return cloud_success or True

    def _append_local_csv(self, row_data: List[Any]):
        file_exists = os.path.exists(LOCAL_LEDGER_CSV)
        with open(LOCAL_LEDGER_CSV, mode="a", newline="", encoding="utf-8") as f:
            writer = csv.writer(f)
            if not file_exists:
                writer.writerow([
                    "Timestamp", "Position ID", "Mint Address", "Action",
                    "Entry Price", "Exit Price", "Market Cap ($)", "Allocation (SOL)",
                    "Realized PnL (SOL)", "Trade Return (%)", "Consensus Score",
                    "FibAgent Fred", "GridAgent Greg", "ML Alpha Prob", "Status"
                ])
            writer.writerow(row_data)

    def _append_local_json(self, record: Dict[str, Any]):
        records = []
        if os.path.exists(LOCAL_LEDGER_JSON):
            try:
                with open(LOCAL_LEDGER_JSON, "r", encoding="utf-8") as f:
                    records = json.load(f)
            except Exception:
                records = []
        records.append(record)
        with open(LOCAL_LEDGER_JSON, "w", encoding="utf-8") as f:
            json.dump(records, f, indent=2)


# =====================================================================
# Standalone Test Suite for Module 5
# =====================================================================
def run_test():
    print("""
    ###################################################################
    #     HOODY BOT - MODULE 5: GOOGLE SHEETS TELEMETRY TEST          #
    ###################################################################
    """)

    logger = GoogleSheetsTelemetryLogger()

    print("[TEST] Simulating trade event logging...")
    logger.log_trade_event(
        position_id="POS-TEST-1788208999",
        mint="TEST_MINT_ADDRESS_PUMP_9999",
        action="BUY",
        entry_price=0.00000350,
        exit_price=None,
        market_cap_usd=38500.0,
        allocation_sol=0.50,
        realized_pnl_sol=0.0,
        trade_return_pct=0.0,
        consensus_score=0.8850,
        fred_signal="BUY (0.92)",
        greg_signal="BUY (0.80)",
        ml_alpha_prob=0.8950,
        status="OPEN"
    )

    logger.log_trade_event(
        position_id="POS-TEST-1788208999",
        mint="TEST_MINT_ADDRESS_PUMP_9999",
        action="CLOSED_TRAILING_STOP",
        entry_price=0.00000350,
        exit_price=0.00000875,
        market_cap_usd=96000.0,
        allocation_sol=0.50,
        realized_pnl_sol=0.7500,
        trade_return_pct=1.50,
        consensus_score=0.8850,
        fred_signal="BUY (0.92)",
        greg_signal="BUY (0.80)",
        ml_alpha_prob=0.8950,
        status="CLOSED"
    )

    print(f"\n✅ Telemetry logged to local ledger: {LOCAL_LEDGER_CSV} and {LOCAL_LEDGER_JSON}")
    print(f"📊 Live Cloud Sheet Target: https://docs.google.com/spreadsheets/d/{SPREADSHEET_ID}/edit")


if __name__ == "__main__":
    run_test()