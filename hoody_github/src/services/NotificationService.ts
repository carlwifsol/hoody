import {
  AlertNotification,
  AlertType,
  AlertSeverity,
  AlertNotificationMeta,
  NotificationSettings,
  PythonBridgePayload,
} from '../types';
import { telemetryService } from './TelemetryService';
import { playTakeProfitSound, playCriticalErrorSound, playWarningSound } from '../utils/audioAlert';

const SETTINGS_STORAGE_KEY = 'hoody_notification_settings_v1';
const HISTORY_STORAGE_KEY = 'hoody_notification_history_v1';

const DEFAULT_SETTINGS: NotificationSettings = {
  soundEnabled: true,
  audioVolume: 0.3,
  takeProfitAlerts: true,
  criticalErrorsAlerts: true,
  balanceThresholdAlerts: true,
  agentDrawdownAlerts: true,
  drawdownThresholdPct: 10.0,
  minBalanceThresholdSol: 1.0,
  toastDurationSec: 7,
  maxStoredNotifications: 80,
};

export type NotificationListener = (notifications: AlertNotification[]) => void;
export type ToastListener = (toasts: AlertNotification[]) => void;
export type SettingsListener = (settings: NotificationSettings) => void;

export class NotificationService {
  private static instance: NotificationService | null = null;

  private settings: NotificationSettings;
  private notifications: AlertNotification[] = [];
  private activeToasts: AlertNotification[] = [];

  // Deduplication & throttling trackers
  private seenPayloadHashes: Set<string> = new Set();
  private lastBalanceWarningTimestamp = 0;
  private lastReportedBalance: number | null = null;
  private lastDrawdownAlertTimestamps: Map<string, number> = new Map();
  private agentPeakRoi24h: Map<string, { peak: number; timestamp: number }> = new Map();

  // Listeners
  private notificationListeners: Set<NotificationListener> = new Set();
  private toastListeners: Set<ToastListener> = new Set();
  private settingsListeners: Set<SettingsListener> = new Set();

  private toastTimers: Map<string, ReturnType<typeof setTimeout>> = new Map();
  private unsubscribeTelemetry: (() => void) | null = null;

  private constructor() {
    this.settings = this.loadSettings();
    this.notifications = this.loadHistory();
    this.initTelemetryListener();
  }

  public static getInstance(): NotificationService {
    if (!NotificationService.instance) {
      NotificationService.instance = new NotificationService();
    }
    return NotificationService.instance;
  }

  private loadSettings(): NotificationSettings {
    try {
      if (typeof window === 'undefined') return DEFAULT_SETTINGS;
      const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (raw) {
        return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
      }
    } catch {}
    return DEFAULT_SETTINGS;
  }

  private saveSettings(newSettings: NotificationSettings): void {
    try {
      if (typeof window === 'undefined') return;
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(newSettings));
    } catch {}
  }

  private loadHistory(): AlertNotification[] {
    try {
      if (typeof window === 'undefined') return [];
      const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
      if (raw) {
        return JSON.parse(raw);
      }
    } catch {}
    return [];
  }

  private saveHistory(): void {
    try {
      if (typeof window === 'undefined') return;
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(this.notifications.slice(0, this.settings.maxStoredNotifications)));
    } catch {}
  }

  private initTelemetryListener(): void {
    if (this.unsubscribeTelemetry) return;

    this.unsubscribeTelemetry = telemetryService.subscribe((payload: PythonBridgePayload) => {
      this.processTelemetryPayload(payload);
    });
  }

  /**
   * Evaluates incoming Telemetry payload from Python process and fires real-time alerts
   */
  public processTelemetryPayload(payload: PythonBridgePayload): void {
    if (!payload) return;

    // 1. Check for Wallet Balance Drop below safety threshold
    this.evaluateBalanceThreshold(payload);

    // 2. Check for Take Profit triggers in trades & positions
    this.evaluateTakeProfitTrades(payload);

    // 3. Check for Agent 10% 24-Hour Drawdown alerts across Fred, Greg, and Carl
    this.evaluateAgentDrawdowns(payload);

    // 4. Check logs for Take Profits, Critical Errors, and Execution Failures
    this.evaluateLogs(payload);
  }

  private evaluateAgentDrawdowns(payload: PythonBridgePayload): void {
    if (!this.settings.agentDrawdownAlerts) return;

    const threshold = this.settings.drawdownThresholdPct || 10.0;
    const now = Date.now();
    const ONE_DAY_MS = 24 * 60 * 60 * 1000;

    // Check payload agents array or agentStats
    const agents = Array.isArray(payload.agents) ? payload.agents : [];

    agents.forEach((agent: any) => {
      const agentId = agent.id || agent.agentId || agent.name;
      const agentName = agent.name || (agentId === 'agent-fib' ? 'FibAgent Fred' : agentId === 'agent-grid' ? 'GridAgent Greg' : agentId === 'agent-combined' ? 'CombinedAgent Carl' : agentId);
      const currentRoi = typeof agent.totalPnlPct === 'number' ? agent.totalPnlPct : typeof agent.roi === 'number' ? agent.roi : null;

      if (currentRoi === null || !agentId) return;

      const tracked = this.agentPeakRoi24h.get(agentId);
      if (!tracked || (now - tracked.timestamp) > ONE_DAY_MS || currentRoi > tracked.peak) {
        this.agentPeakRoi24h.set(agentId, { peak: currentRoi, timestamp: now });
        return;
      }

      const drawdownFromPeak = tracked.peak - currentRoi;

      if (drawdownFromPeak >= threshold) {
        const lastAlertTime = this.lastDrawdownAlertTimestamps.get(agentId) || 0;
        // Throttle to once every 15 minutes per agent
        if (now - lastAlertTime > 15 * 60 * 1000) {
          this.lastDrawdownAlertTimestamps.set(agentId, now);

          this.triggerAlert({
            type: 'AGENT_DRAWDOWN_ALERT',
            title: `⚠️ ${agentName} 24h Drawdown Alert (-${drawdownFromPeak.toFixed(1)}%)`,
            message: `${agentName} has experienced a ${drawdownFromPeak.toFixed(1)}% drawdown from 24h peak ROI (${tracked.peak >= 0 ? '+' : ''}${tracked.peak.toFixed(1)}% ➔ ${currentRoi >= 0 ? '+' : ''}${currentRoi.toFixed(1)}%), exceeding the ${threshold.toFixed(0)}% safety threshold.`,
            severity: 'danger',
            durationMs: 10000,
            meta: {
              agentId,
              agentName,
              drawdownPct: drawdownFromPeak,
              currentRoiPct: currentRoi,
              peakRoiPct: tracked.peak,
              targetTab: 'agents',
            },
          });
        }
      }
    });
  }

  private evaluateBalanceThreshold(payload: PythonBridgePayload): void {
    if (!this.settings.balanceThresholdAlerts) return;

    const liquidSol = payload.portfolio?.liquidSol ?? payload.portfolio?.liquid_balance_sol;
    if (liquidSol === undefined || liquidSol === null || typeof liquidSol !== 'number') return;

    const threshold = this.settings.minBalanceThresholdSol;
    const now = Date.now();

    // If balance drops below threshold
    if (liquidSol < threshold) {
      // Throttle: only fire once every 2 minutes unless dropped significantly further (>0.15 SOL lower)
      const isMuchLower = this.lastReportedBalance !== null && (this.lastReportedBalance - liquidSol) > 0.15;
      const isCooldownElapsed = (now - this.lastBalanceWarningTimestamp) > 120000; // 2 minutes

      if (this.lastBalanceWarningTimestamp === 0 || isCooldownElapsed || isMuchLower) {
        this.lastBalanceWarningTimestamp = now;
        this.lastReportedBalance = liquidSol;

        this.triggerAlert({
          type: 'BALANCE_WARNING',
          title: `⚠️ Low SOL Balance: ${liquidSol.toFixed(3)} SOL`,
          message: `Liquid balance has dropped below the ${threshold.toFixed(2)} SOL safety threshold. Autonomous sniper reserve is critically low.`,
          severity: liquidSol < (threshold * 0.5) ? 'danger' : 'warning',
          meta: {
            balanceSol: liquidSol,
            thresholdSol: threshold,
            targetTab: 'cockpit',
          },
        });
      }
    } else {
      this.lastReportedBalance = liquidSol;
    }
  }

  private evaluateTakeProfitTrades(payload: PythonBridgePayload): void {
    if (!this.settings.takeProfitAlerts) return;

    const checkTrade = (trade: any) => {
      if (!trade) return;
      const id = trade.id || `trade-${trade.token_mint || trade.symbol}-${trade.timestamp || Date.now()}`;
      if (this.seenPayloadHashes.has(id)) return;

      const isTp = trade.type === 'TAKE_PROFIT' ||
        trade.exit_reason === 'TAKE_PROFIT' ||
        (trade.exitMultiple && trade.exitMultiple >= 1.5) ||
        (trade.pnlPct && trade.pnlPct >= 50 && trade.action === 'SELL') ||
        trade.rung1Hit ||
        trade.rung2Hit;

      if (isTp) {
        this.seenPayloadHashes.add(id);
        const multiple = trade.exitMultiple || (trade.pnlPct ? (1 + trade.pnlPct / 100) : 2.0);
        const agentName = trade.agent || trade.agentName || 'FibAgent';
        const symbol = trade.symbol || trade.tokenSymbol || 'SOL-TOKEN';
        const pnlSol = trade.pnlSol || trade.pnl_sol || 0.05;

        const is5x = multiple >= 4.5 || trade.rung2Hit;
        const title = is5x
          ? `🚀 ${agentName} triggered a 5.0x Moon Bag!`
          : `🎯 ${agentName} triggered a ${multiple >= 1.9 ? '2x' : multiple.toFixed(1) + 'x'} Take-Profit!`;

        this.triggerAlert({
          type: 'TAKE_PROFIT',
          title,
          message: `Executed partial derisk on ${symbol} at ${multiple.toFixed(2)}x (+${((multiple - 1) * 100).toFixed(0)}%). Secured +${Math.abs(pnlSol).toFixed(4)} SOL.`,
          severity: 'success',
          meta: {
            tokenSymbol: symbol,
            tokenMint: trade.token_mint || trade.tokenMint,
            multiple: Math.round(multiple * 100) / 100,
            pnlSol,
            agentName,
            targetTab: 'positions',
          },
        });
      }
    };

    if (Array.isArray(payload.trades)) {
      payload.trades.forEach(checkTrade);
    }
    if (payload.trade) {
      checkTrade(payload.trade);
    }
  }

  private evaluateLogs(payload: PythonBridgePayload): void {
    const rawLogs = Array.isArray(payload.logs) ? payload.logs : payload.log ? [payload.log] : [];

    rawLogs.forEach((logItem) => {
      const msg = typeof logItem === 'string' ? logItem : (logItem.message || JSON.stringify(logItem));
      const logId = typeof logItem === 'object' && logItem.id ? logItem.id : `hash-${msg.slice(0, 40)}-${Math.floor(Date.now() / 2000)}`;

      if (this.seenPayloadHashes.has(logId)) return;

      // 1. Take Profit pattern in logs (e.g. "FibAgent triggered a 2x!", "[TAKE_PROFIT] ...")
      if (this.settings.takeProfitAlerts) {
        const tpRegex = /(FibAgent|GridAgent|MLRanker|SwarmWorker)\s*(?:triggered|executed|hit)\s*(?:a\s*)?(\d+(?:\.\d+)?x)/i;
        const tpMatch = msg.match(tpRegex);
        
        if (tpMatch) {
          this.seenPayloadHashes.add(logId);
          const agentName = tpMatch[1];
          const multStr = tpMatch[2].toLowerCase();
          const multiple = parseFloat(multStr.replace('x', '')) || 2.0;

          this.triggerAlert({
            type: 'TAKE_PROFIT',
            title: `🎯 ${agentName} triggered a ${multStr}!`,
            message: msg.replace(/\[\d+:\d+:\d+\]\s*/, ''),
            severity: 'success',
            meta: {
              agentName,
              multiple,
              targetTab: 'positions',
            },
          });
          return;
        }

        if (msg.includes('[TAKE_PROFIT]')) {
          this.seenPayloadHashes.add(logId);
          this.triggerAlert({
            type: 'TAKE_PROFIT',
            title: '🎯 Take-Profit Ladder Executed',
            message: msg.replace(/\[TAKE_PROFIT\]\s*/, ''),
            severity: 'success',
            meta: {
              targetTab: 'positions',
            },
          });
          return;
        }
      }

      // 2. Critical Errors & Execution Failures
      if (this.settings.criticalErrorsAlerts) {
        const isExecutionFailure =
          msg.includes('[EXECUTION_FAILURE]') ||
          msg.includes('EXECUTION_FAILURE') ||
          msg.includes('Transaction simulation failed') ||
          msg.includes('Slippage tolerance exceeded') ||
          msg.includes('RPC Error') ||
          msg.includes('Swap failed') ||
          msg.includes('Blockhash not found') ||
          (typeof logItem === 'object' && logItem.level === 'error');

        if (isExecutionFailure) {
          this.seenPayloadHashes.add(logId);
          const isSwapFail = msg.toLowerCase().includes('swap') || msg.toLowerCase().includes('slippage');

          this.triggerAlert({
            type: isSwapFail ? 'EXECUTION_FAILURE' : 'CRITICAL_ERROR',
            title: isSwapFail ? '🛑 Swap Execution Failure' : '🚨 Critical Engine Error',
            message: msg.replace(/\[\d+:\d+:\d+\]\s*/, ''),
            severity: 'danger',
            durationMs: 9000, // Longer for critical errors
            meta: {
              errorCode: isSwapFail ? 'SLIPPAGE_OR_SIMULATION' : 'ENGINE_EXCEPTION',
              targetTab: 'ledger',
            },
          });
        }
      }
    });

    // Keep hash set lean
    if (this.seenPayloadHashes.size > 200) {
      this.seenPayloadHashes.clear();
    }
  }

  /**
   * Core Alert Dispatcher: plays audio, creates toast, and persists notification history
   */
  public triggerAlert(alertData: {
    type: AlertType;
    title: string;
    message: string;
    severity?: AlertSeverity;
    meta?: AlertNotificationMeta;
    durationMs?: number;
  }): AlertNotification {
    const alert: AlertNotification = {
      id: `alert-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      type: alertData.type,
      title: alertData.title,
      message: alertData.message,
      severity: alertData.severity || 'info',
      timestamp: Date.now(),
      read: false,
      autoDismiss: true,
      durationMs: alertData.durationMs || (this.settings.toastDurationSec * 1000),
      meta: alertData.meta,
    };

    // Play synthesized sound if audio is enabled
    if (this.settings.soundEnabled) {
      const vol = this.settings.audioVolume;
      if (alert.type === 'TAKE_PROFIT') {
        playTakeProfitSound(vol);
      } else if (alert.type === 'CRITICAL_ERROR' || alert.type === 'EXECUTION_FAILURE') {
        playCriticalErrorSound(vol);
      } else if (alert.type === 'BALANCE_WARNING') {
        playWarningSound(vol);
      }
    }

    // Prepend to notification history
    this.notifications = [alert, ...this.notifications].slice(0, this.settings.maxStoredNotifications);
    this.saveHistory();
    this.notifyNotificationsChanged();

    // Spawn active toast HUD card
    this.spawnToast(alert);

    return alert;
  }

  private spawnToast(alert: AlertNotification): void {
    // Keep max 4 toasts on screen simultaneously to prevent layout clutter
    this.activeToasts = [alert, ...this.activeToasts.slice(0, 3)];
    this.notifyToastsChanged();

    // Setup auto-dismiss timer
    if (alert.autoDismiss && alert.durationMs && alert.durationMs > 0) {
      const timer = setTimeout(() => {
        this.dismissToast(alert.id);
      }, alert.durationMs);

      this.toastTimers.set(alert.id, timer);
    }
  }

  public dismissToast(id: string): void {
    const timer = this.toastTimers.get(id);
    if (timer) {
      clearTimeout(timer);
      this.toastTimers.delete(id);
    }

    this.activeToasts = this.activeToasts.filter((t) => t.id !== id);
    this.notifyToastsChanged();
  }

  public dismissAllToasts(): void {
    this.toastTimers.forEach((timer) => clearTimeout(timer));
    this.toastTimers.clear();
    this.activeToasts = [];
    this.notifyToastsChanged();
  }

  public markAsRead(id: string): void {
    this.notifications = this.notifications.map((n) =>
      n.id === id ? { ...n, read: true } : n
    );
    this.saveHistory();
    this.notifyNotificationsChanged();
  }

  public markAllAsRead(): void {
    this.notifications = this.notifications.map((n) => ({ ...n, read: true }));
    this.saveHistory();
    this.notifyNotificationsChanged();
  }

  public clearHistory(): void {
    this.notifications = [];
    this.saveHistory();
    this.notifyNotificationsChanged();
  }

  public deleteNotification(id: string): void {
    this.notifications = this.notifications.filter((n) => n.id !== id);
    this.saveHistory();
    this.notifyNotificationsChanged();
  }

  public updateSettings(updates: Partial<NotificationSettings>): void {
    this.settings = { ...this.settings, ...updates };
    this.saveSettings(this.settings);
    this.notifySettingsChanged();
  }

  public getSettings(): NotificationSettings {
    return { ...this.settings };
  }

  public getNotifications(): AlertNotification[] {
    return [...this.notifications];
  }

  public getActiveToasts(): AlertNotification[] {
    return [...this.activeToasts];
  }

  public getUnreadCount(): number {
    return this.notifications.filter((n) => !n.read).length;
  }

  // ================= SIMULATION / TEST HELPERS =================

  public simulateTakeProfit2x(tokenSymbol = 'PNUT', agentName = 'FibAgent'): AlertNotification {
    return this.triggerAlert({
      type: 'TAKE_PROFIT',
      title: `🎯 ${agentName} triggered a 2x!`,
      message: `Take-profit ladder rung 1 executed on ${tokenSymbol} at 2.0x multiple. Sold 50% for +0.050 SOL profit. Trailing stop armed at breakeven.`,
      severity: 'success',
      meta: {
        tokenSymbol,
        tokenMint: '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU',
        multiple: 2.0,
        pnlSol: 0.05,
        agentName,
        targetTab: 'positions',
      },
    });
  }

  public simulateTakeProfit5x(tokenSymbol = 'GOAT', agentName = 'GridAgent'): AlertNotification {
    return this.triggerAlert({
      type: 'TAKE_PROFIT',
      title: `🚀 ${agentName} triggered a 5.0x Moon Bag!`,
      message: `Final take-profit target reached on ${tokenSymbol} at 5.0x multiple. Realized +0.200 SOL profit with zero slippage penalty.`,
      severity: 'success',
      meta: {
        tokenSymbol,
        tokenMint: 'CzLSujWBLFsSjncfkh59rQD4wE4HwJa1N28rkjC9pump',
        multiple: 5.0,
        pnlSol: 0.2,
        agentName,
        targetTab: 'positions',
      },
    });
  }

  public simulateLowBalanceAlert(currentBalance = 0.42, threshold = 1.0): AlertNotification {
    return this.triggerAlert({
      type: 'BALANCE_WARNING',
      title: `⚠️ Low SOL Balance: ${currentBalance.toFixed(3)} SOL`,
      message: `Wallet balance dropped below configured safety threshold (${threshold.toFixed(2)} SOL). Autonomous sniper requires minimum gas + position reserve.`,
      severity: 'warning',
      meta: {
        balanceSol: currentBalance,
        thresholdSol: threshold,
        targetTab: 'cockpit',
      },
    });
  }

  public simulateExecutionFailure(
    reason = 'Simulation failed: Slippage tolerance exceeded (>15.0%) on Raydium AMM swap.'
  ): AlertNotification {
    return this.triggerAlert({
      type: 'EXECUTION_FAILURE',
      title: '🛑 Swap Execution Failure',
      message: reason,
      severity: 'danger',
      durationMs: 9000,
      meta: {
        errorCode: 'SLIPPAGE_EXCEEDED',
        tokenSymbol: 'FARTCOIN',
        targetTab: 'ledger',
      },
    });
  }

  // ================= SUBSCRIBER NOTIFIERS =================

  public onNotificationsChange(listener: NotificationListener): () => void {
    this.notificationListeners.add(listener);
    listener(this.getNotifications());
    return () => {
      this.notificationListeners.delete(listener);
    };
  }

  public onToastsChange(listener: ToastListener): () => void {
    this.toastListeners.add(listener);
    listener(this.getActiveToasts());
    return () => {
      this.toastListeners.delete(listener);
    };
  }

  public onSettingsChange(listener: SettingsListener): () => void {
    this.settingsListeners.add(listener);
    listener(this.getSettings());
    return () => {
      this.settingsListeners.delete(listener);
    };
  }

  private notifyNotificationsChanged(): void {
    const list = this.getNotifications();
    this.notificationListeners.forEach((fn) => fn(list));
  }

  private notifyToastsChanged(): void {
    const toasts = this.getActiveToasts();
    this.toastListeners.forEach((fn) => fn(toasts));
  }

  private notifySettingsChanged(): void {
    const s = this.getSettings();
    this.settingsListeners.forEach((fn) => fn(s));
  }
}

export const notificationService = NotificationService.getInstance();
