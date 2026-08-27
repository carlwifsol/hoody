"""
High-Fidelity Cyberpunk Asset Timeline & Financial Candlestick Cockpit.
Stage 24 Master Overhaul: Full-Width Chart Expansions, White-Border Theme,
Active Position Real-Time Flashing, Slide-In HUD Alerts, and Laser Sweep Headers.
"""

# pyright: reportMissingImports=false
# pyright: reportUndefinedVariable=false
# pyright: reportOptionalMemberAccess=false
# pyright: reportOptionalCall=false
# pyright: reportPossiblyUnboundVariable=false
# pyright: reportAttributeAccessIssue=false
# pyright: reportArgumentType=false
# pyright: reportMissingModuleSource=false

import logging
import random
import time
import os
import json
import sys
import math
import numpy as np
import pandas as pd
from matplotlib.ticker import FuncFormatter  # type: ignore
from typing import Optional, Dict, Any, List, cast

import matplotlib  # type: ignore
matplotlib.use('QtAgg')
from matplotlib.backends.backend_qtagg import FigureCanvasQTAgg as FigureCanvas  # type: ignore
from matplotlib.figure import Figure  # type: ignore

from PyQt6.QtWidgets import (
    QMainWindow, QWidget, QVBoxLayout, QHBoxLayout, QLabel, QFrame, 
    QListWidget, QListWidgetItem, QGraphicsDropShadowEffect, QApplication,
    QTableWidget, QTableWidgetItem, QHeaderView, QPushButton, QAbstractItemView,
    QDialog, QDialogButtonBox
)  # type: ignore 
from PyQt6.QtCore import pyqtSlot, QTimer, Qt, QUrl, QPropertyAnimation, QPoint, QEasingCurve, pyqtSignal  # type: ignore
from PyQt6.QtGui import QFont, QColor, QPainter, QLinearGradient, QPen, QBrush  # type: ignore
from PyQt6.QtMultimedia import QSoundEffect, QMediaPlayer, QAudioOutput  # type: ignore

logging.getLogger('matplotlib.font_manager').setLevel(logging.ERROR)
matplotlib.rcParams['font.family'] = 'sans-serif'
matplotlib.rcParams['font.sans-serif'] = ['Consolas', 'Cascadia Code', 'Segoe UI', 'DejaVu Sans', 'sans-serif']
matplotlib.rcParams['font.weight'] = 'bold'
matplotlib.rcParams['text.color'] = '#ffffff'
matplotlib.rcParams['axes.labelcolor'] = '#1a54ff'
matplotlib.rcParams['xtick.color'] = '#00ffaa'
matplotlib.rcParams['ytick.color'] = '#00ffaa'

logger = logging.getLogger("vis_studio")

# --- REFINED COLOR PALETTE ---
WHITE_BORDER = "#ffffff"
CYAN_MAIN = "#00f0ff"
MINT_GREEN = "#00ffaa"
ELECTRIC_BLUE = "#1a54ff"
ORANGE_ACCENT = "#ff8c00"
YELLOW_CAUTION = "#ffe600"
RED_ERROR = "#ff1a40"
DARK_GLASS_BG = "rgba(10, 14, 23, 0.95)"


class SlideInNotification(QFrame):
    def __init__(self, parent, title, message, border_color):
        super().__init__(parent)
        self.setStyleSheet(f"""
            QFrame {{
                background-color: {DARK_GLASS_BG};
                border: 2px solid {border_color};
                border-radius: 8px;
            }}
            QLabel {{ border: none; background: transparent; }}
        """)
        self.shadow = QGraphicsDropShadowEffect(self)
        self.shadow.setBlurRadius(20)
        self.shadow.setColor(QColor(border_color))
        self.shadow.setOffset(0, 0)
        self.setGraphicsEffect(self.shadow)

        layout = QVBoxLayout(self)
        layout.setContentsMargins(16, 12, 16, 12)
        
        lbl_title = QLabel(title)
        lbl_title.setStyleSheet(f"color: {border_color}; font-weight: bold; font-family: 'Consolas'; font-size: 14px;")
        lbl_desc = QLabel(message)
        lbl_desc.setStyleSheet("color: #ffffff; font-family: 'Consolas'; font-size: 12px;")
        lbl_desc.setWordWrap(True)
        
        layout.addWidget(lbl_title)
        layout.addWidget(lbl_desc)
        self.resize(340, 100)
        self.anim = None


class LaserHeader(QLabel):
    def __init__(self, text, color_hex, parent=None):
        super().__init__(text, parent)
        self.color_hex = color_hex
        self.offset = 0.0
        self.timer = QTimer(self)
        self.timer.timeout.connect(self.update_sweep)
        self.timer.start(40)
        font = QFont("Consolas", 14, QFont.Weight.Bold)
        self.setFont(font)
        self.setStyleSheet("background: transparent; border: none;")
        self.setMinimumHeight(24)
        
    def update_sweep(self):
        self.offset += 0.025
        if self.offset > 2.0:
            self.offset = 0.0
        self.update()

    def paintEvent(self, a0):
        painter = QPainter(self)
        painter.setRenderHint(QPainter.RenderHint.Antialiasing)
        
        gradient = QLinearGradient(0, 0, self.width(), 0)
        pos = self.offset
        if pos > 1.0:
            pos = 2.0 - pos
            
        base_color = QColor(self.color_hex)
        base_color.setAlpha(120)
        highlight = QColor(WHITE_BORDER)
        
        gradient.setColorAt(0.0, base_color)
        gradient.setColorAt(max(0.0, pos - 0.15), base_color)
        gradient.setColorAt(pos, highlight)
        gradient.setColorAt(min(1.0, pos + 0.15), base_color)
        gradient.setColorAt(1.0, base_color)
        
        painter.setPen(QPen(QBrush(gradient), 1))
        painter.drawText(self.rect(), Qt.AlignmentFlag.AlignLeft | Qt.AlignmentFlag.AlignVCenter, self.text())


class AuditDetailModal(QDialog):
    def __init__(self, parent=None):
        super().__init__(parent)
        self.setWindowTitle("H00DY-OS // FORENSIC AUDIT INSPECTOR")
        self.resize(560, 420)
        self.setStyleSheet(f"""
            QDialog {{
                background-color: #070a13;
                border: 2px solid {WHITE_BORDER};
                border-radius: 10px;
                color: #ffffff;
                font-family: 'Consolas', monospace;
            }}
            QLabel {{
                color: #ffffff;
                font-size: 13px;
                border: none;
                background: transparent;
            }}
            QLabel#Header {{
                color: {WHITE_BORDER};
                font-size: 16px;
                font-weight: bold;
                border-bottom: 1px solid #182238;
                padding-bottom: 6px;
            }}
        """)
        layout = QVBoxLayout(self)
        layout.setContentsMargins(24, 24, 24, 24)
        layout.setSpacing(12)

        self.lbl_header = QLabel(">> TELEMETRY & GATE VERIFICATION REPORT")
        self.lbl_header.setObjectName("Header")
        layout.addWidget(self.lbl_header)

        self.lbl_mint = QLabel("<b>Mint Hash:</b> N/A")
        self.lbl_mint.setTextInteractionFlags(Qt.TextInteractionFlag.TextSelectableByMouse)
        self.lbl_mint.setWordWrap(True)
        layout.addWidget(self.lbl_mint)

        self.lbl_features = QLabel("<b>Feature Vector Snapshot:</b> N/A")
        self.lbl_features.setWordWrap(True)
        layout.addWidget(self.lbl_features)

        self.lbl_gate_status = QLabel("<b>Gate Decision Breakdown:</b> N/A")
        self.lbl_gate_status.setWordWrap(True)
        layout.addWidget(self.lbl_gate_status)

        self.lbl_execution = QLabel("<b>Execution Metadata:</b> N/A")
        self.lbl_execution.setWordWrap(True)
        layout.addWidget(self.lbl_execution)

        layout.addStretch()
        btn_box = QDialogButtonBox(QDialogButtonBox.StandardButton.Close, self)
        btn_box.accepted.connect(self.accept)
        btn_box.rejected.connect(self.reject)
        layout.addWidget(btn_box)

    def load_audit_data(self, log_message: str, raw_metadata: Optional[Any] = None):
        meta = raw_metadata if isinstance(raw_metadata, dict) else getattr(raw_metadata, "metadata", {})
        mint = meta.get("mint", "UNKNOWN")
        n_buys = meta.get("n_buys_30s", "N/A")
        wallets = meta.get("n_distinct_wallets_30s", meta.get("unique_wallets_count", "N/A"))
        vol = meta.get("buy_sol_total_30s", "N/A")
        if isinstance(vol, (int, float)): vol = f"{vol:.2f}"
        liq = meta.get("initial_liquidity_sol_depth", "N/A")
        if isinstance(liq, (int, float)): liq = f"{liq:.2f}"
        
        self.lbl_mint.setText(f"<b>Token Mint Hash:</b><br><font color='{CYAN_MAIN}'>{mint}</font>")
        self.lbl_features.setText(f"<b>Feature Vector:</b><br>• Buys: {n_buys}<br>• Wallets: {wallets}<br>• Volume: {vol} SOL<br>• Liq Depth: {liq} SOL")
        
        taxonomy = meta.get("failure_taxonomy", {})
        failure_code = taxonomy.get("failure_code", "SUCCESS")
        if meta.get("admission_passed", True) and failure_code in ["SUCCESS", ""]:
            self.lbl_gate_status.setText(f"<font color='{MINT_GREEN}'>[GRADUATED] All Gates Cleared.</font><br>{log_message}")
        else:
            self.lbl_gate_status.setText(f"<font color='{RED_ERROR}'>[REJECTED] {failure_code}</font><br>{log_message}")
        self.show()


class SoundFXManager:
    def __init__(self, sounds_dir: str = "sounds"):
        self.sounds_dir = os.path.abspath(sounds_dir)
        self.effects: Dict[str, Any] = {}
        sound_files = {
            "bot_start": ["bot_start.mp3", "bot_start.wav"],
            "buy_tokens": ["buy_tokens.mp3", "buy_tokens.wav"],
            "stop_loss": ["stop_loss.wav", "stop_loss.mp3"],
            "tp_rung_0": ["tp_rung_0.wav", "tp_rung_0.mp3"],
            "tp_complete": ["tp_complete.wav", "tp_complete.mp3"],
            "milestone": ["milestone_unlocked.wav", "milestone_unlocked.mp3"]
        }
        for key, candidates in sound_files.items():
            for fname in candidates:
                p1 = os.path.join(self.sounds_dir, fname)
                if os.path.exists(p1):
                    try:
                        player = QMediaPlayer()
                        audio_out = QAudioOutput()
                        player.setAudioOutput(audio_out)
                        player.setSource(QUrl.fromLocalFile(p1))
                        audio_out.setVolume(0.85)
                        self.effects[key] = player
                        break
                    except Exception:
                        pass

    def play(self, sound_key: str) -> None:
        obj = self.effects.get(sound_key)
        if obj and isinstance(obj, QMediaPlayer):
            try:
                obj.setPosition(0)
                obj.play()
            except Exception:
                pass


class GlassPanel(QFrame):
    def __init__(self, parent=None, border_color=WHITE_BORDER):
        super().__init__(parent)
        self.default_border = border_color
        self.setStyleSheet(f"""
            QFrame {{
                background-color: {DARK_GLASS_BG};
                border: 1px solid {border_color};
                border-radius: 8px;
            }}
        """)
        self.shadow = QGraphicsDropShadowEffect(self)
        self.shadow.setBlurRadius(15)
        self.shadow.setColor(QColor(border_color))
        self.shadow.setOffset(0, 0)
        self.setGraphicsEffect(self.shadow)

    def set_flash_border(self, border_color: str, width: int = 3):
        self.setStyleSheet(f"""
            QFrame {{
                background-color: {DARK_GLASS_BG};
                border: {width}px solid {border_color};
                border-radius: 8px;
            }}
        """)
        self.shadow.setColor(QColor(border_color))


class GraphicalLiveStudio(QMainWindow):
    def __init__(self, target_floor: int = 420, initial_sol: float = 0.0):
        super().__init__()
        self.setWindowTitle("H00DY EXTRACTION GATE // LIVE TRADING COCKPIT")
        self.resize(1650, 1000)

        central_widget = QWidget(self)
        self.setCentralWidget(central_widget)
        central_widget.setStyleSheet(f"QWidget {{ background-color: #070a11; color: #ffffff; font-family: 'Consolas', monospace; }}")

        self.target_floor = target_floor
        self.initial_sol = float(initial_sol) if initial_sol > 0 else 10.0
        self.current_wallet_sol = self.initial_sol
        self.open_position_val_sol = 0.0
        self.sound_mgr = SoundFXManager()
        self.audit_modal = AuditDetailModal(self)

        self.time_history: List[float] = []
        self.equity_history: List[float] = []
        self.max_history_length = 300
        self._is_live_synced = False

        self.active_positions: Dict[str, Dict[str, Any]] = {}
        self.last_known_raw_positions: List[Dict[str, Any]] = []

        self.curr_hud_liquid = self.initial_sol
        self.targ_hud_liquid = self.initial_sol
        self.curr_hud_portfolio = self.initial_sol
        self.targ_hud_portfolio = self.initial_sol
        self.curr_hud_open = 0.0
        self.targ_hud_open = 0.0
        self.curr_hud_pnl = 0.0
        self.targ_hud_pnl = 0.0
        self.curr_hud_trades = 0.0
        self.targ_hud_trades = 0.0

        self.hud_anim_timer = QTimer(self)
        self.hud_anim_timer.timeout.connect(self._step_hud_counter_animations)
        self.hud_anim_timer.start(16)

        master_layout = QHBoxLayout(central_widget)
        master_layout.setContentsMargins(14, 14, 14, 14)
        master_layout.setSpacing(14)

        left_col = QVBoxLayout()
        left_col.setSpacing(14)
        self._build_candlestick_chart_viewport(left_col)

        self.chart_glass = GlassPanel(border_color=WHITE_BORDER)
        chart_layout = QVBoxLayout(self.chart_glass)
        chart_layout.setContentsMargins(10, 10, 10, 10)
        self.figure = Figure(figsize=(10, 4), dpi=100, facecolor='#00000000')
        self.canvas = FigureCanvas(self.figure)
        chart_layout.addWidget(self.canvas)
        left_col.addWidget(self.chart_glass, stretch=1)

        self._build_strategy_proof_hud(left_col)

        right_col = QVBoxLayout()
        right_col.setSpacing(14)

        self._build_hud_sidebar(right_col)
        self._build_reconciliation_panel(right_col)
        self._build_active_trades_box(right_col)
        self._build_ledger_glass(right_col)

        master_layout.addLayout(left_col, stretch=7)
        master_layout.addLayout(right_col, stretch=3)

        self.ax_equity = self.figure.add_subplot(
            1,
            1,
            1,
            facecolor="#090d16cc",
        )
        self.figure.subplots_adjust(
            left=0.08,
            right=0.97,
            top=0.91,
            bottom=0.12,
        )
        self._build_static_chart_elements()

        self.start_time = time.time()

        self.runtime_timer = QTimer(self)
        self.runtime_timer.timeout.connect(
            self._update_runtime_display
        )
        self.runtime_timer.start(1000)

        self.heartbeat_timer = QTimer(self)
        self.heartbeat_timer.timeout.connect(
            self._heartbeat_pulse
        )
        self.heartbeat_timer.start(500)

    def spawn_alert(self, title: str, message: str, color_hex: str):
        alert = SlideInNotification(self.centralWidget(), title, message, color_hex)
        alert.move(QPoint(self.width() - 360, self.height() - 150))
        alert.show()
        QTimer.singleShot(4000, alert.deleteLater)

    def _build_candlestick_chart_viewport(self, layout: QVBoxLayout):
        self.candlestick_glass = GlassPanel(border_color=WHITE_BORDER)
        cs_box = QVBoxLayout(self.candlestick_glass)
        cs_box.setContentsMargins(10, 10, 10, 10)
        cs_box.addWidget(LaserHeader(">> REAL-TIME FINANCIAL FLOATING BAR CHART", CYAN_MAIN))
        self.cs_figure = Figure(figsize=(10, 6), dpi=100, facecolor='#00000000')
        self.cs_canvas = FigureCanvas(self.cs_figure)
        cs_box.addWidget(self.cs_canvas)
        self.ax_cs = self.cs_figure.add_subplot(1, 1, 1, facecolor='#090d16cc')
        self._render_empty_candlestick_chart()
        layout.addWidget(self.candlestick_glass, stretch=2)

    def _render_empty_candlestick_chart(self):
        self.ax_cs.clear()
        self.ax_cs.set_facecolor("#090d16cc")
        self.ax_cs.set_title("Awaiting Active Position Telemetry...", color="#ffffff", fontsize=11, fontweight='bold')
        self.ax_cs.grid(color="#182238", linestyle="--", linewidth=0.5)
        self.cs_canvas.draw_idle()

    def _update_candlestick_chart(self, positions_list: List[Dict[str, Any]]):
        self.ax_cs.clear()
        self.ax_cs.set_facecolor("#090d16cc")
        if not positions_list:
            self._render_empty_candlestick_chart()
            return

        chart_data = []
        for idx, pos in enumerate(positions_list[:12]):
            mint_label = f"T-{idx+1} ({str(pos.get('mint', 'UNK'))[:4]})"

            entry_p = float(pos.get("entry_price", 0.0))
            current_p = float(pos.get("current_price", entry_p))

            pnl_pct = ((current_p - entry_p) / entry_p * 100.0) if entry_p > 0 else 0.0
            chart_data.append({"Token": mint_label, "Pnl": pnl_pct})

        if not chart_data:
            self._render_empty_candlestick_chart()
            return

        df = pd.DataFrame(chart_data)
        pnl_values = df["Pnl"].to_numpy(dtype=float)
        abs_vals = np.abs(pnl_values)
        dynamic_cap = max(10.0, float(np.percentile(abs_vals, 90)) * 1.45)
        dynamic_cap = max(dynamic_cap, float(np.max(abs_vals)) + 2.0)

        y_min = -dynamic_cap
        y_max = dynamic_cap
        self.ax_cs.set_ylim(y_min, y_max)
        self.ax_cs.set_xlim(-0.5, len(df) - 0.5)
        self.ax_cs.axhline(0, color=WHITE_BORDER, linewidth=1, linestyle='--', alpha=0.3)

        for idx, row in df.iterrows():
            pnl_val = float(row["Pnl"])
            token_label = str(row["Token"])
            color = MINT_GREEN if pnl_val >= 0 else RED_ERROR
            self.ax_cs.bar(token_label, height=pnl_val, bottom=0.0, color=color, width=0.4, alpha=0.85)

        self.ax_cs.set_title(">> REAL-TIME POSITION PNL [%]", color=WHITE_BORDER, fontsize=12, fontweight='bold')
        self.ax_cs.set_ylabel("PnL (%)")
        self.ax_cs.yaxis.set_major_formatter(FuncFormatter(lambda value, _: f"{value:.0f}%"))
        self.ax_cs.grid(color="#182238", linestyle="--", linewidth=0.5)
        self.cs_canvas.draw()

    def _build_strategy_proof_hud(self, layout: QVBoxLayout):
        self.strategy_hud_glass = GlassPanel(border_color=WHITE_BORDER)
        hud_box = QVBoxLayout(self.strategy_hud_glass)
        hud_box.setContentsMargins(10, 8, 10, 8)
        hud_box.setSpacing(6)
        
        hud_box.addWidget(LaserHeader(">> STRATEGY PROOF HUD [AUTONOMOUS ENSEMBLE]", CYAN_MAIN))
        
        cards_row = QHBoxLayout()
        cards_row.setSpacing(10)
        
        self.agent_cards = {}
        
        # 1. Fibonacci Agent (Fred)
        self.agent_cards["fib"] = self._build_agent_card(
            title="FIBONACCI",
            accent_color=CYAN_MAIN,
            default_looking="0.618 golden pocket retracements...",
            default_source="solana_stream -> fib_agent"
        )
        cards_row.addWidget(self.agent_cards["fib"]["container"], stretch=1)
        
        # 2. Grid Agent (Greg)
        self.agent_cards["grid"] = self._build_agent_card(
            title="GRID",
            accent_color=MINT_GREEN,
            default_looking="Geometric channel & volatility breakout...",
            default_source="solana_stream -> grid_agent"
        )
        cards_row.addWidget(self.agent_cards["grid"]["container"], stretch=1)
        
        # 3. Combined Agent (Carl)
        self.agent_cards["carl"] = self._build_agent_card(
            title="COMBINED",
            accent_color=ORANGE_ACCENT,
            default_looking="Multi-agent voting ensemble & ML alpha...",
            default_source="solana_stream -> combined_agent"
        )
        cards_row.addWidget(self.agent_cards["carl"]["container"], stretch=1)
        
        hud_box.addLayout(cards_row)
        layout.addWidget(self.strategy_hud_glass, stretch=2)

    def _build_agent_card(self, title: str, accent_color: str, default_looking: str, default_source: str) -> Dict[str, Any]:
        card = QFrame()
        card.setStyleSheet(f"""
            QFrame {{
                background-color: rgba(6, 10, 18, 0.85);
                border: 1px solid {accent_color};
                border-radius: 6px;
            }}
            QLabel {{
                border: none;
                background: transparent;
                font-family: 'Consolas', monospace;
            }}
        """)
        
        card_layout = QVBoxLayout(card)
        card_layout.setContentsMargins(8, 6, 8, 6)
        card_layout.setSpacing(4)
        
        # Header Row (Title + Event Pill)
        header_row = QHBoxLayout()
        lbl_title = QLabel(title)
        lbl_title.setStyleSheet(f"color: {accent_color}; font-weight: bold; font-size: 11px;")
        
        lbl_event = QLabel("EVENT: SCAN")
        lbl_event.setStyleSheet(f"""
            color: {YELLOW_CAUTION};
            background-color: rgba(255, 230, 0, 0.15);
            border: 1px solid {YELLOW_CAUTION};
            border-radius: 3px;
            padding: 2px 6px;
            font-size: 9px;
            font-weight: bold;
        """)
        header_row.addWidget(lbl_title)
        header_row.addStretch()
        header_row.addWidget(lbl_event)
        card_layout.addLayout(header_row)
        
        # Avatar Badge Box
        avatar_box = QLabel()
        avatar_box.setAlignment(Qt.AlignmentFlag.AlignCenter)
        avatar_box.setFixedHeight(38)
        avatar_box.setStyleSheet(f"""
            background: qlineargradient(x1:0, y1:0, x2:1, y2:1, stop:0 rgba(10,20,40,0.9), stop:1 rgba(5,10,20,0.9));
            border: 1px dashed {accent_color};
            border-radius: 4px;
            color: {WHITE_BORDER};
            font-size: 11px;
            font-weight: bold;
        """)
        avatar_box.setText(f"🤖 [{title} AGENT]")
        card_layout.addWidget(avatar_box)
        
        # Stats Block
        lbl_status = QLabel("STATUS: <font color='#00ffaa'>LISTENING</font>")
        lbl_status.setStyleSheet("font-size: 10px;")
        
        lbl_score = QLabel("SCORE: 0.00 | CONF: 0.000")
        lbl_score.setStyleSheet("font-size: 10px; color: #b9c4d4;")
        
        lbl_gate = QLabel("GATE: <font color='#ffe600'>STANDBY</font>")
        lbl_gate.setStyleSheet("font-size: 10px;")
        
        lbl_proof = QLabel("PROOF: ACTIVE / RECEPTIVE")
        lbl_proof.setStyleSheet("font-size: 9px; color: #8899ac;")
        
        lbl_proof_text = QLabel("PROOF TEXT: Listening to live stream ticks...")
        lbl_proof_text.setWordWrap(True)
        lbl_proof_text.setStyleSheet("font-size: 9px; color: #ffffff;")
        
        lbl_looking = QLabel(f"LOOKING FOR: {default_looking}")
        lbl_looking.setWordWrap(True)
        lbl_looking.setStyleSheet("font-size: 9px; color: #7f95ac;")
        
        lbl_source = QLabel(f"SOURCE: {default_source}")
        lbl_source.setStyleSheet("font-size: 9px; color: #5a738e;")
        
        lbl_reason = QLabel("REASON: Awaiting incoming candidate...")
        lbl_reason.setWordWrap(True)
        lbl_reason.setStyleSheet(f"font-size: 9px; color: {accent_color};")
        
        card_layout.addWidget(lbl_status)
        card_layout.addWidget(lbl_score)
        card_layout.addWidget(lbl_gate)
        card_layout.addWidget(lbl_proof)
        card_layout.addWidget(lbl_proof_text)
        card_layout.addWidget(lbl_looking)
        card_layout.addWidget(lbl_source)
        card_layout.addWidget(lbl_reason)
        card_layout.addStretch()
        
        return {
            "container": card,
            "title": lbl_title,
            "event_pill": lbl_event,
            "avatar": avatar_box,
            "status": lbl_status,
            "score": lbl_score,
            "gate": lbl_gate,
            "proof": lbl_proof,
            "proof_text": lbl_proof_text,
            "looking": lbl_looking,
            "source": lbl_source,
            "reason": lbl_reason,
            "accent_color": accent_color,
        }

    def update_strategy_hud(self, strategy_data: Dict[str, Any]):
        if not strategy_data or not hasattr(self, "agent_cards"):
            return
            
        def _apply_card(card_key: str, data: Dict[str, Any]):
            card = self.agent_cards.get(card_key)
            if not card or not data:
                return
            
            action = str(data.get("action", data.get("status", "HOLD"))).upper()
            score_val = float(data.get("score", 0.0))
            conf_val = float(data.get("confidence", score_val))
            passed = bool(data.get("accepted", data.get("passed", action == "BUY")))
            reason = str(data.get("reason", "Evaluating telemetry..."))
            proof_txt = str(data.get("proof_text", reason))
            mint = str(data.get("mint", "N/A"))
            
            # Event Pill Styling
            if action == "BUY":
                pill_bg = "rgba(0, 255, 170, 0.2)"
                pill_color = MINT_GREEN
                pill_border = MINT_GREEN
            elif action in ("SELL", "TAKE_PROFIT"):
                pill_bg = "rgba(255, 26, 64, 0.2)"
                pill_color = RED_ERROR
                pill_border = RED_ERROR
            else:
                pill_bg = "rgba(255, 230, 0, 0.15)"
                pill_color = YELLOW_CAUTION
                pill_border = YELLOW_CAUTION
                
            card["event_pill"].setText(f"EVENT: {action}")
            card["event_pill"].setStyleSheet(f"""
                color: {pill_color};
                background-color: {pill_bg};
                border: 1px solid {pill_border};
                border-radius: 3px;
                padding: 2px 6px;
                font-size: 9px;
                font-weight: bold;
            """)
            
            card["status"].setText(f"STATUS: <font color='{pill_color}'>{action}</font>")
            card["score"].setText(f"SCORE: {score_val:.2f} | CONF: {conf_val:.3f}")
            
            gate_text = "<font color='#00ffaa'>PASS</font>" if passed else "<font color='#ff1a40'>FAIL</font>" if action != "HOLD" else "<font color='#ffe600'>STANDBY</font>"
            card["gate"].setText(f"GATE: {gate_text}")
            card["proof"].setText(f"PROOF: {'PROVEN' if passed else 'EVALUATING'} / {'ACTIVE' if passed else 'FILTER'}")
            card["proof_text"].setText(f"PROOF TEXT: {proof_txt}")
            card["reason"].setText(f"REASON: {reason}")
            if mint and mint != "N/A":
                card["looking"].setText(f"TOKEN: {mint[:8]}... | MC: ${data.get('mc', 'N/A')}")
        
        if "fib" in strategy_data or "Fibonacci" in strategy_data:
            _apply_card("fib", strategy_data.get("fib") or strategy_data.get("Fibonacci", {}))
        if "grid" in strategy_data or "AdaptiveGrid" in strategy_data:
            _apply_card("grid", strategy_data.get("grid") or strategy_data.get("AdaptiveGrid", {}))
        if "carl" in strategy_data or "Combined" in strategy_data:
            _apply_card("carl", strategy_data.get("carl") or strategy_data.get("Combined", {}))

    def _build_active_trades_box(self, layout: QVBoxLayout):
        self.trades_glass = GlassPanel(border_color=WHITE_BORDER)
        trades_box = QVBoxLayout(self.trades_glass)
        trades_box.setContentsMargins(14, 12, 14, 12)
        trades_box.addWidget(LaserHeader(">> ACTIVE POSITIONS MONITOR", CYAN_MAIN))

        self.table_trades = QTableWidget()
        self.table_trades.setColumnCount(5)
        self.table_trades.setHorizontalHeaderLabels(["MINT", "ENTRY MC ($)", "LIVE MC ($)", "SIZE (SOL)", "UNREALIZED PnL"])
        self.table_trades.horizontalHeader().setSectionResizeMode(QHeaderView.ResizeMode.Stretch)
        trades_box.addWidget(self.table_trades)
        layout.addWidget(self.trades_glass, stretch=2)

    def _step_hud_counter_animations(self):
        lerp = 0.15
        self.curr_hud_liquid += (self.targ_hud_liquid - self.curr_hud_liquid) * lerp
        self.curr_hud_portfolio += (self.targ_hud_portfolio - self.curr_hud_portfolio) * lerp
        self.curr_hud_open += (self.targ_hud_open - self.curr_hud_open) * lerp
        self.curr_hud_pnl += (self.targ_hud_pnl - self.curr_hud_pnl) * lerp
        self.curr_hud_trades += (self.targ_hud_trades - self.curr_hud_trades) * lerp

        self.lbl_liquid.setText(f"{self.curr_hud_liquid:.4f} SOL")
        self.lbl_balance.setText(f"{self.curr_hud_portfolio:.4f} SOL")
        self.lbl_engaged_sol.setText(f"{self.curr_hud_open:.4f} SOL")
        self.lbl_net_pnl.setText(f"{self.curr_hud_pnl:+.4f} SOL")
        self.lbl_trade_count.setText(f"{int(round(self.curr_hud_trades))}")

    def _update_runtime_display(self):
        elapsed = time.time() - self.start_time
        self.lbl_runtime.setText(f"{int(elapsed // 3600):02d}:{int((elapsed % 3600) // 60):02d}:{int(elapsed % 60):02d}")

    def _heartbeat_pulse(self):
        if not self.time_history:
            self.update_graph_live({"session_balance": self.current_wallet_sol})

    def _build_static_chart_elements(self):
        self.ax_equity.set_title(">> PORTFOLIO EQUITY FLOW TIMELINE [SOL]", color=WHITE_BORDER, fontsize=12, fontweight='bold')
        self.line_eq_ref = self.ax_equity.axhline(self.initial_sol, color=WHITE_BORDER, linestyle='--')
        self.line_eq_main, = self.ax_equity.plot([], [], linewidth=2.0)
        self.eq_scatter = self.ax_equity.scatter([], [], s=80, facecolor=ORANGE_ACCENT)

    def _build_hud_sidebar(self, layout):
        self.hud_glass = GlassPanel(border_color=WHITE_BORDER)
        box = QVBoxLayout(self.hud_glass)
        box.addWidget(LaserHeader("H00DY-OS // ASSISTANT", CYAN_MAIN))
        self.lbl_balance = self._add_glass_stat(box, "TOTAL PORTFOLIO VALUE", f"{self.initial_sol:.4f} SOL", WHITE_BORDER)
        self.lbl_liquid = self._add_glass_stat(box, "LIQUID WALLET BALANCE", f"{self.initial_sol:.4f} SOL", MINT_GREEN)
        self.lbl_engaged_sol = self._add_glass_stat(box, "ACTIVE CAPITAL IN TRADES", "0.0000 SOL", ORANGE_ACCENT)
        self.lbl_net_pnl = self._add_glass_stat(box, "EXTRACTION PnL (SOL)", "+0.0000 SOL", MINT_GREEN)
        self.lbl_trade_count = self._add_glass_stat(box, "EXTRACTED TRADES", "0", "#ffffff")
        self.lbl_runtime = self._add_glass_stat(box, "GAME RUNTIME", "00:00:00", CYAN_MAIN)
        self.lbl_target_floor = self._add_glass_stat(box, "ADMISSION SCORE FLOOR", f"{self.target_floor}", MINT_GREEN)
        layout.addWidget(self.hud_glass, stretch=1)

    def _build_reconciliation_panel(self, layout):
        self.reconciliation_glass = GlassPanel(
            border_color=ELECTRIC_BLUE
        )

        box = QVBoxLayout(self.reconciliation_glass)
        box.setContentsMargins(14, 12, 14, 12)
        box.setSpacing(6)

        box.addWidget(
            LaserHeader(
                ">> RESTART RECONCILIATION",
                ELECTRIC_BLUE,
            )
        )

        self.lbl_reconciliation_status = QLabel(
            "STATUS: NOT_RUN"
        )
        self.lbl_reconciliation_status.setStyleSheet(
            f"""
            color: {YELLOW_CAUTION};
            background-color: rgba(5, 7, 14, 0.7);
            padding: 7px;
            border: 1px solid {YELLOW_CAUTION};
            border-radius: 4px;
            font-weight: bold;
            """
        )

        self.lbl_reconciliation_metrics = QLabel(
            "RESTORED: 0 | FETCHED: 0 | REPLAYED: 0\n"
            "RUNGS: 0 | CLOSED: 0"
        )
        self.lbl_reconciliation_metrics.setStyleSheet(
            """
            color: #ffffff;
            background: transparent;
            border: none;
            font-size: 11px;
            """
        )

        self.lbl_reconciliation_error = QLabel(
            "ERRORS: 0"
        )
        self.lbl_reconciliation_error.setWordWrap(True)
        self.lbl_reconciliation_error.setStyleSheet(
            """
            color: #b9c4d4;
            background: transparent;
            border: none;
            font-size: 10px;
            """
        )

        box.addWidget(self.lbl_reconciliation_status)
        box.addWidget(self.lbl_reconciliation_metrics)
        box.addWidget(self.lbl_reconciliation_error)

        layout.addWidget(
            self.reconciliation_glass,
            stretch=0,
        )

    def _update_reconciliation_panel(
        self,
        reconciliation: Dict[str, Any],
    ) -> None:
        status = str(
            reconciliation.get("status", "NOT_RUN")
        )
        restored = int(
            reconciliation.get("restored_positions", 0)
        )
        fetched = int(
            reconciliation.get("fetched_events", 0)
        )
        replayed = int(
            reconciliation.get("replayed_events", 0)
        )
        rungs = int(
            reconciliation.get("rung_events", 0)
        )
        closed = int(
            reconciliation.get("closed_positions", 0)
        )
        error_count = int(
            reconciliation.get("error_count", 0)
        )
        latest_error = str(
            reconciliation.get("latest_error", "")
        )

        if status == "RECONCILED":
            status_color = MINT_GREEN
        elif "ERROR" in status or "FAILED" in status:
            status_color = RED_ERROR
        elif status in {"PENDING", "NOT_RUN"}:
            status_color = YELLOW_CAUTION
        else:
            status_color = CYAN_MAIN

        self.lbl_reconciliation_status.setText(
            f"STATUS: {status}"
        )
        self.lbl_reconciliation_status.setStyleSheet(
            f"""
            color: {status_color};
            background-color: rgba(5, 7, 14, 0.7);
            padding: 7px;
            border: 1px solid {status_color};
            border-radius: 4px;
            font-weight: bold;
            """
        )

        self.lbl_reconciliation_metrics.setText(
            f"RESTORED: {restored} | "
            f"FETCHED: {fetched} | "
            f"REPLAYED: {replayed}\n"
            f"RUNGS: {rungs} | CLOSED: {closed}"
        )

        if error_count > 0:
            self.lbl_reconciliation_error.setText(
                f"ERRORS: {error_count} | {latest_error}"
            )
            self.lbl_reconciliation_error.setStyleSheet(
                f"color: {RED_ERROR}; background: transparent; "
                f"border: none; font-size: 10px;"
            )
        else:
            self.lbl_reconciliation_error.setText(
                "ERRORS: 0 | HISTORY REPLAY CLEAN"
            )
            self.lbl_reconciliation_error.setStyleSheet(
                f"color: {MINT_GREEN}; background: transparent; "
                f"border: none; font-size: 10px;"
            )

        self.reconciliation_glass.set_flash_border(
            status_color,
            width=2,
        )

    def _build_ledger_glass(self, layout):
        self.ledger_glass = GlassPanel(border_color=WHITE_BORDER)
        box = QVBoxLayout(self.ledger_glass)
        box.addWidget(LaserHeader("LIVE EXTRACTION LEDGER [CLICK TO INSPECT]", CYAN_MAIN))
        self.live_log_list = QListWidget()
        self.live_log_list.itemClicked.connect(self._on_ledger_item_clicked)
        box.addWidget(self.live_log_list)
        layout.addWidget(self.ledger_glass, stretch=1)
        self.add_ledger_entry("H00DY-OS Assistant Active.", event_type="SYSTEM")

    def _on_ledger_item_clicked(self, item: QListWidgetItem):
        self.audit_modal.load_audit_data(item.text(), raw_metadata=item.data(Qt.ItemDataRole.UserRole))

    def _add_glass_stat(self, layout, title, default, color):
        layout.addWidget(QLabel(title))
        lbl = QLabel(default)
        lbl.setStyleSheet(f"color: {color}; background-color: rgba(5,7,14,0.7); padding: 8px; border: 1px solid {color}; border-radius: 4px; font-weight: bold;")
        layout.addWidget(lbl)
        return lbl

    def add_ledger_entry(self, message: str, event_type: str = "INFO", telemetry_meta: Optional[Any] = None):
        item = QListWidgetItem(f"[{time.strftime('%H:%M:%S')}] {message}")
        if telemetry_meta: item.setData(Qt.ItemDataRole.UserRole, telemetry_meta)
        item.setForeground(QColor(MINT_GREEN if "BUY" in event_type.upper() or "APPROVED" in event_type.upper() else RED_ERROR if "REJECT" in event_type.upper() else "#ffffff"))
        self.live_log_list.addItem(item)
        self.live_log_list.scrollToBottom()

    @pyqtSlot(dict)
    def on_gate_threshold_change(self, threshold_data: dict):
        if "hard_score_floor" in threshold_data:
            self.target_floor = int(threshold_data["hard_score_floor"])
            self.lbl_target_floor.setText(f"{self.target_floor}")

    @pyqtSlot(object)
    def on_telemetry_audit_signal(self, audit_signal: Any):
        meta = getattr(audit_signal, "metadata", {})
        mint = meta.get("mint", "UNKNOWN")
        if not meta.get("admission_passed", True):
            self.add_ledger_entry(f"Gate Rejected: {mint[:8]}...", event_type="REJECT", telemetry_meta=audit_signal)
        else:
            self.add_ledger_entry(f"Gate Passed: {mint[:8]}...", event_type="BUY", telemetry_meta=audit_signal)

    @pyqtSlot(dict)
    def update_graph_live(self, payload: dict):
        if not self._is_live_synced:
            if "initial_balance" in payload or payload.get("event_type") == "SYSTEM":
                self._is_live_synced = True
            else:
                return

        elapsed = time.time() - self.start_time
        
        # --- THE FIX: CALCULATE TRUE EQUITY LOCALLY ---
        # Ignore the faulty 'session_balance' from the price tick payload,
        # which occasionally only sends liquid balance.
        # Use the true portfolio equity updated microseconds ago by update_hud_metrics.
        eq = self.current_wallet_sol + self.open_position_val_sol
        # ----------------------------------------------

        self.time_history.append(elapsed)
        self.equity_history.append(eq)
        if len(self.time_history) > self.max_history_length:
            self.time_history.pop(0)
            self.equity_history.pop(0)

        t_arr, eq_arr = np.array(self.time_history), np.array(self.equity_history)
        if len(t_arr) > 0:
            self.line_eq_main.set_data(t_arr, eq_arr)
            self.eq_scatter.set_offsets(np.column_stack([[t_arr[-1]], [eq_arr[-1]]]))
            self.ax_equity.set_xlim(0.0, max(30.0, elapsed + 5))

            min_eq = float(np.min(eq_arr))
            max_eq = float(np.max(eq_arr))
            span = max(0.25, max_eq - min_eq)
            pad = span * 0.35
            self.ax_equity.set_ylim(min_eq - pad, max_eq + pad)

        # Redraw immediately on every incoming packet
        self.canvas.draw()
        self.cs_canvas.draw()

    @pyqtSlot(dict)
    def update_hud_metrics(self, data: dict):
        if not data:
            return

        reconciliation = data.get(
            "reconciliation",
            {},
        )

        if isinstance(reconciliation, dict):
            self._update_reconciliation_panel(
                reconciliation
            )

        raw_positions = data.get(
            "active_trades",
            data.get("positions", []),
        )
        if raw_positions:
            self.last_known_raw_positions = raw_positions
            self._update_active_trades_table(raw_positions)

        tracker_obj = data.get("tracker")
        liquid_sol = float(getattr(tracker_obj, "current_wallet_sol", getattr(tracker_obj, "current_balance", data.get("session_balance", self.current_wallet_sol))))
        init_sol = float(getattr(tracker_obj, "initial_sol", getattr(tracker_obj, "initial_balance", data.get("initial_balance", self.initial_sol))))
        open_pos_val = float(getattr(tracker_obj, "open_position_val_sol", data.get("open_positions_sol", 0.0)))

        if init_sol > 0:
            self.initial_sol = init_sol

        self.current_wallet_sol = liquid_sol
        self.open_position_val_sol = open_pos_val
        total_portfolio = liquid_sol + open_pos_val
        reported_realized_pnl = float(data.get("pnl_delta", total_portfolio - self.initial_sol))

        self.targ_hud_liquid = liquid_sol
        self.targ_hud_portfolio = total_portfolio
        self.targ_hud_open = open_pos_val
        self.targ_hud_pnl = reported_realized_pnl

        if "processed_trades" in data:
            self.targ_hud_trades = float(data["processed_trades"])

        if "strategy_hud" in data:
            self.update_strategy_hud(data["strategy_hud"])
        elif "strategies" in data:
            self.update_strategy_hud(data["strategies"])

        if "message" in data:
            self.add_ledger_entry(data["message"], event_type=data.get("event_type", "INFO"), telemetry_meta=data)

        # Force the HUD-subview redraw immediately on every incoming payload so
        # the wallet tracker SOL amounts and the floating-bar chart stay tightly
        # coupled to the newest packet instead of lagging until a later flush.
        self.cs_canvas.draw()
        self.canvas.draw()

    def _update_active_trades_table(self, positions_list: List[Dict[str, Any]]):
        self.table_trades.setRowCount(len(positions_list))
        self.active_positions.clear()
        self._update_candlestick_chart(positions_list)

        for idx, pos in enumerate(positions_list):
            mint = str(pos.get("mint", f"TOKEN_{idx}"))
            
            entry_price = float(pos.get("entry_price", 0.0))
            live_price = float(pos.get("current_price", entry_price))
            size_sol = float(pos.get("size_sol", 0.0375))
            
            pnl_percent = ((live_price - entry_price) / entry_price * 100.0) if entry_price > 0 else 0.0
            self.active_positions[mint] = {"entry_price": entry_price, "current_price": live_price, "size_sol": size_sol, "pnl_percent": pnl_percent}

            item_mint = QTableWidgetItem(f"{mint[:8]}...")
            item_mint.setData(Qt.ItemDataRole.UserRole, mint)

            supply = 1_000_000_000.0
            # Read SOL price from config.json, fall back to 175.0
            sol_usd = 175.0
            for cfg_path in ["config.json", "../config.json"]:
                if os.path.exists(cfg_path):
                    try:
                        with open(cfg_path, "r") as f:
                            sol_usd = float(json.load(f).get("GLOBAL_SETTINGS", {}).get("SOL_PRICE_USD", 175.0))
                    except Exception:
                        pass
                    break
            entry_mc = entry_price * supply * sol_usd
            live_mc = live_price * supply * sol_usd

            self.table_trades.setItem(idx, 0, item_mint)
            self.table_trades.setItem(idx, 1, QTableWidgetItem(f"${entry_mc/1000:.1f}k" if entry_mc >= 1000 else f"${entry_mc:.0f}"))
            self.table_trades.setItem(idx, 2, QTableWidgetItem(f"${live_mc/1000:.1f}k" if live_mc >= 1000 else f"${live_mc:.0f}"))
            self.table_trades.setItem(idx, 3, QTableWidgetItem(f"{size_sol:.4f}"))
            
            item_pnl = QTableWidgetItem(f"{pnl_percent:+.2f}%")
            item_pnl.setForeground(QColor(MINT_GREEN if pnl_percent >= 0 else RED_ERROR))
            self.table_trades.setItem(idx, 4, item_pnl)