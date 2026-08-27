import React, { useState } from 'react';
import {
  AlertNotification,
  NotificationSettings,
  AlertType,
} from '../types';
import { notificationService } from '../services/NotificationService';
import {
  Bell,
  X,
  Volume2,
  VolumeX,
  Trash2,
  CheckCheck,
  Zap,
  TrendingUp,
  AlertOctagon,
  AlertTriangle,
  Wallet,
  Sparkles,
  Sliders,
  Play,
  ArrowRight,
  ExternalLink,
  Shield,
  Clock,
  ChevronRight,
  CheckCircle2,
} from 'lucide-react';

interface NotificationCenterModalProps {
  isOpen: boolean;
  onClose: () => void;
  notifications: AlertNotification[];
  settings: NotificationSettings;
  onNavigateTab?: (tabId: string) => void;
}

export const NotificationCenterModal: React.FC<NotificationCenterModalProps> = ({
  isOpen,
  onClose,
  notifications,
  settings,
  onNavigateTab,
}) => {
  const [activeFilter, setActiveFilter] = useState<'ALL' | 'TAKE_PROFIT' | 'CRITICAL_ERROR' | 'BALANCE_WARNING'>('ALL');
  const [showSettings, setShowSettings] = useState(false);

  if (!isOpen) return null;

  const unreadCount = notifications.filter((n) => !n.read).length;

  const filteredNotifications = notifications.filter((n) => {
    if (activeFilter === 'ALL') return true;
    if (activeFilter === 'TAKE_PROFIT') return n.type === 'TAKE_PROFIT';
    if (activeFilter === 'CRITICAL_ERROR') return n.type === 'CRITICAL_ERROR' || n.type === 'EXECUTION_FAILURE';
    if (activeFilter === 'BALANCE_WARNING') return n.type === 'BALANCE_WARNING';
    return true;
  });

  const handleUpdateSettings = (updates: Partial<NotificationSettings>) => {
    notificationService.updateSettings(updates);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div
        id="notification-center-modal"
        className="bg-[#090d1a] border border-white/15 rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-[0_0_50px_rgba(0,240,255,0.15)] overflow-hidden"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between bg-slate-900/60">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-cyan-400">
              <Bell className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-extrabold text-lg text-white font-mono tracking-wide">
                  TELEMETRY ALERT DISPATCHER
                </h3>
                {unreadCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-500/40">
                    {unreadCount} new
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400">
                Real-time visual alerts for Take-Profits, Execution Failures & Low SOL reserves
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowSettings(!showSettings)}
              className={`p-2 rounded-lg border transition-colors cursor-pointer ${
                showSettings
                  ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700'
              }`}
              title="Alert Configuration"
            >
              <Sliders className="w-4 h-4" />
            </button>
            <button
              onClick={onClose}
              className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Quick Simulation Testing Banner */}
        <div className="px-6 py-3 bg-slate-950/80 border-b border-white/5 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2 text-xs text-slate-300 font-semibold">
            <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
            <span>Simulate Python Telemetry Events:</span>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              id="sim-tp-2x-btn"
              onClick={() => notificationService.simulateTakeProfit2x()}
              className="px-2.5 py-1 rounded bg-emerald-950/80 hover:bg-emerald-900 text-emerald-300 border border-emerald-500/40 text-[11px] font-mono font-bold flex items-center gap-1 transition-all cursor-pointer shadow-sm hover:scale-105 active:scale-95"
            >
              <TrendingUp className="w-3 h-3 text-emerald-400" />
              <span>2x Take Profit</span>
            </button>

            <button
              id="sim-tp-5x-btn"
              onClick={() => notificationService.simulateTakeProfit5x()}
              className="px-2.5 py-1 rounded bg-emerald-950/80 hover:bg-emerald-900 text-emerald-300 border border-emerald-400/50 text-[11px] font-mono font-bold flex items-center gap-1 transition-all cursor-pointer shadow-sm hover:scale-105 active:scale-95"
            >
              <Sparkles className="w-3 h-3 text-emerald-300" />
              <span>5.0x Moonbag</span>
            </button>

            <button
              id="sim-low-bal-btn"
              onClick={() => notificationService.simulateLowBalanceAlert()}
              className="px-2.5 py-1 rounded bg-amber-950/80 hover:bg-amber-900 text-amber-300 border border-amber-500/40 text-[11px] font-mono font-bold flex items-center gap-1 transition-all cursor-pointer shadow-sm hover:scale-105 active:scale-95"
            >
              <Wallet className="w-3 h-3 text-amber-400" />
              <span>Low SOL (&lt;1.0)</span>
            </button>

            <button
              id="sim-exec-fail-btn"
              onClick={() => notificationService.simulateExecutionFailure()}
              className="px-2.5 py-1 rounded bg-rose-950/80 hover:bg-rose-900 text-rose-300 border border-rose-500/40 text-[11px] font-mono font-bold flex items-center gap-1 transition-all cursor-pointer shadow-sm hover:scale-105 active:scale-95"
            >
              <AlertOctagon className="w-3 h-3 text-rose-400" />
              <span>Swap Failure</span>
            </button>
          </div>
        </div>

        {/* Collapsible Settings Panel */}
        {showSettings && (
          <div className="p-6 bg-slate-900/90 border-b border-white/10 space-y-4 animate-in slide-in-from-top-2 duration-200">
            <h4 className="text-xs font-bold uppercase tracking-wider text-cyan-300 font-mono flex items-center gap-2">
              <Sliders className="w-3.5 h-3.5" />
              Notification & Audio Preferences
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              {/* Sound toggle */}
              <div className="p-3 rounded-lg bg-slate-950 border border-white/5 flex items-center justify-between">
                <div>
                  <div className="font-semibold text-slate-200">Audio Synthesizer</div>
                  <div className="text-[11px] text-slate-400">Play celebratory / alert chimes</div>
                </div>
                <button
                  onClick={() => handleUpdateSettings({ soundEnabled: !settings.soundEnabled })}
                  className={`p-2 rounded-lg border transition-colors cursor-pointer ${
                    settings.soundEnabled
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                      : 'bg-slate-800 text-slate-500 border-slate-700'
                  }`}
                >
                  {settings.soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                </button>
              </div>

              {/* Volume Slider */}
              <div className="p-3 rounded-lg bg-slate-950 border border-white/5">
                <div className="flex justify-between items-center mb-1">
                  <span className="font-semibold text-slate-200">Chime Volume</span>
                  <span className="font-mono text-cyan-300">{Math.round(settings.audioVolume * 100)}%</span>
                </div>
                <input
                  type="range"
                  min="0.05"
                  max="1.0"
                  step="0.05"
                  value={settings.audioVolume}
                  onChange={(e) => handleUpdateSettings({ audioVolume: parseFloat(e.target.value) })}
                  className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-400"
                />
              </div>

              {/* Low Balance Safety Floor */}
              <div className="p-3 rounded-lg bg-slate-950 border border-white/5 sm:col-span-2">
                <div className="flex justify-between items-center mb-1">
                  <div>
                    <span className="font-semibold text-slate-200">Low Liquid Balance Safety Floor</span>
                    <span className="text-[11px] text-slate-400 block">Trigger visual alert when wallet drops below this value</span>
                  </div>
                  <span className="font-mono font-bold text-amber-300 text-sm">
                    {settings.minBalanceThresholdSol.toFixed(2)} SOL
                  </span>
                </div>
                <input
                  type="range"
                  min="0.2"
                  max="5.0"
                  step="0.1"
                  value={settings.minBalanceThresholdSol}
                  onChange={(e) => handleUpdateSettings({ minBalanceThresholdSol: parseFloat(e.target.value) })}
                  className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-amber-400 mt-2"
                />
              </div>

              {/* Categories Toggles */}
              <div className="sm:col-span-2 flex flex-wrap gap-3 pt-1">
                <label className="flex items-center gap-2 cursor-pointer text-slate-300">
                  <input
                    type="checkbox"
                    checked={settings.takeProfitAlerts}
                    onChange={(e) => handleUpdateSettings({ takeProfitAlerts: e.target.checked })}
                    className="rounded border-slate-700 bg-slate-800 text-cyan-500 focus:ring-cyan-400"
                  />
                  <span>Take Profit 2x/5x Alerts</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer text-slate-300">
                  <input
                    type="checkbox"
                    checked={settings.criticalErrorsAlerts}
                    onChange={(e) => handleUpdateSettings({ criticalErrorsAlerts: e.target.checked })}
                    className="rounded border-slate-700 bg-slate-800 text-cyan-500 focus:ring-cyan-400"
                  />
                  <span>Execution & Swap Failures</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer text-slate-300">
                  <input
                    type="checkbox"
                    checked={settings.balanceThresholdAlerts}
                    onChange={(e) => handleUpdateSettings({ balanceThresholdAlerts: e.target.checked })}
                    className="rounded border-slate-700 bg-slate-800 text-cyan-500 focus:ring-cyan-400"
                  />
                  <span>Low Balance Warnings</span>
                </label>
              </div>
            </div>
          </div>
        )}

        {/* Filter Navigation Tabs */}
        <div className="px-6 py-2 border-b border-white/5 flex items-center justify-between gap-2 flex-wrap text-xs bg-slate-900/40">
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar py-1">
            <button
              onClick={() => setActiveFilter('ALL')}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer ${
                activeFilter === 'ALL'
                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
              }`}
            >
              All Alerts ({notifications.length})
            </button>

            <button
              onClick={() => setActiveFilter('TAKE_PROFIT')}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-all flex items-center gap-1.5 cursor-pointer ${
                activeFilter === 'TAKE_PROFIT'
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
              <span>Take Profits ({notifications.filter((n) => n.type === 'TAKE_PROFIT').length})</span>
            </button>

            <button
              onClick={() => setActiveFilter('CRITICAL_ERROR')}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-all flex items-center gap-1.5 cursor-pointer ${
                activeFilter === 'CRITICAL_ERROR'
                  ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
              }`}
            >
              <AlertOctagon className="w-3.5 h-3.5 text-rose-400" />
              <span>Errors & Failures ({notifications.filter((n) => n.type === 'CRITICAL_ERROR' || n.type === 'EXECUTION_FAILURE').length})</span>
            </button>

            <button
              onClick={() => setActiveFilter('BALANCE_WARNING')}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-all flex items-center gap-1.5 cursor-pointer ${
                activeFilter === 'BALANCE_WARNING'
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
              }`}
            >
              <Wallet className="w-3.5 h-3.5 text-amber-400" />
              <span>Low Balance ({notifications.filter((n) => n.type === 'BALANCE_WARNING').length})</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            {unreadCount > 0 && (
              <button
                onClick={() => notificationService.markAllAsRead()}
                className="text-[11px] text-cyan-400 hover:text-cyan-300 font-semibold flex items-center gap-1 px-2 py-1 rounded hover:bg-white/5 cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Mark all read</span>
              </button>
            )}

            {notifications.length > 0 && (
              <button
                onClick={() => notificationService.clearHistory()}
                className="text-[11px] text-slate-400 hover:text-rose-400 font-semibold flex items-center gap-1 px-2 py-1 rounded hover:bg-white/5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>
            )}
          </div>
        </div>

        {/* Notifications Feed */}
        <div className="p-6 overflow-y-auto space-y-3 flex-1 text-sm max-h-[480px]">
          {filteredNotifications.length === 0 ? (
            <div className="text-center py-12 text-slate-500 space-y-2">
              <CheckCircle2 className="w-10 h-10 mx-auto text-slate-600 opacity-60" />
              <div className="font-semibold text-slate-400">No alerts found in this category</div>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                Incoming take profit ladders, low SOL thresholds, or swap failures from python will populate here automatically.
              </p>
            </div>
          ) : (
            filteredNotifications.map((n) => {
              const isTp = n.type === 'TAKE_PROFIT';
              const isError = n.type === 'CRITICAL_ERROR' || n.type === 'EXECUTION_FAILURE';
              const isBalance = n.type === 'BALANCE_WARNING';

              let cardBg = 'bg-slate-900/60 border-white/10';
              let badgeColor = 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30';
              let IconComp = Zap;

              if (isTp) {
                cardBg = 'bg-emerald-950/20 border-emerald-500/30 hover:border-emerald-500/50';
                badgeColor = 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
                IconComp = TrendingUp;
              } else if (isError) {
                cardBg = 'bg-rose-950/20 border-rose-500/30 hover:border-rose-500/50';
                badgeColor = 'bg-rose-500/20 text-rose-300 border-rose-500/40';
                IconComp = AlertOctagon;
              } else if (isBalance) {
                cardBg = 'bg-amber-950/20 border-amber-500/30 hover:border-amber-500/50';
                badgeColor = 'bg-amber-500/20 text-amber-300 border-amber-500/40';
                IconComp = Wallet;
              }

              return (
                <div
                  key={n.id}
                  id={`alert-card-${n.id}`}
                  onClick={() => notificationService.markAsRead(n.id)}
                  className={`p-4 rounded-xl border transition-all relative ${cardBg} ${
                    !n.read ? 'ring-1 ring-cyan-500/30 shadow-[0_0_15px_rgba(0,240,255,0.08)]' : 'opacity-80'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div className={`p-2 rounded-lg shrink-0 border ${badgeColor}`}>
                      <IconComp className="w-4 h-4" />
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <span className={`text-[10px] font-mono font-bold uppercase tracking-wider px-1.5 py-0.2 rounded border ${badgeColor}`}>
                          {n.type.replace('_', ' ')}
                        </span>

                        {n.meta?.multiple && (
                          <span className="text-[11px] font-mono font-bold text-emerald-300 bg-emerald-950 px-1.5 py-0.2 rounded border border-emerald-500/40">
                            {n.meta.multiple.toFixed(1)}x TARGET
                          </span>
                        )}

                        {n.meta?.tokenSymbol && (
                          <span className="text-[11px] font-mono text-slate-300 bg-slate-800 px-1.5 py-0.2 rounded border border-slate-700">
                            ${n.meta.tokenSymbol}
                          </span>
                        )}

                        <span className="text-[10px] text-slate-500 font-mono ml-auto">
                          {new Date(n.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                        </span>
                      </div>

                      <h4 className="text-sm font-bold text-white font-sans">{n.title}</h4>
                      <p className="text-xs text-slate-300 mt-1 leading-relaxed">{n.message}</p>

                      {/* Meta Pills & Actions */}
                      <div className="mt-3 flex items-center justify-between gap-2 flex-wrap pt-2 border-t border-white/5 text-xs">
                        <div className="flex items-center gap-2 flex-wrap">
                          {n.meta?.pnlSol !== undefined && n.meta.pnlSol > 0 && (
                            <span className="text-[11px] font-mono font-bold text-emerald-400 bg-emerald-950/60 px-2 py-0.5 rounded border border-emerald-500/30">
                              +{n.meta.pnlSol.toFixed(4)} SOL Profit
                            </span>
                          )}

                          {n.meta?.balanceSol !== undefined && (
                            <span className="text-[11px] font-mono font-bold text-amber-400 bg-amber-950/60 px-2 py-0.5 rounded border border-amber-500/30">
                              Liquid: {n.meta.balanceSol.toFixed(3)} SOL
                            </span>
                          )}

                          {n.meta?.agentName && (
                            <span className="text-[11px] font-mono text-cyan-400">
                              Agent: {n.meta.agentName}
                            </span>
                          )}
                        </div>

                        {n.meta?.targetTab && onNavigateTab && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onNavigateTab(n.meta!.targetTab!);
                              onClose();
                            }}
                            className="text-[11px] font-semibold text-cyan-300 hover:text-cyan-200 bg-cyan-950/80 hover:bg-cyan-900 px-2.5 py-1 rounded border border-cyan-700/50 flex items-center gap-1 transition-colors cursor-pointer"
                          >
                            <span>Inspect {n.meta.targetTab}</span>
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        notificationService.deleteNotification(n.id);
                      }}
                      className="text-slate-500 hover:text-rose-400 p-1 rounded hover:bg-white/5 transition-colors cursor-pointer"
                      title="Delete"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-white/10 bg-slate-900/60 flex items-center justify-between text-xs text-slate-400">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
            <span>Active Telemetry Watchdog</span>
          </div>

          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-semibold transition-colors cursor-pointer"
          >
            Close Dispatcher
          </button>
        </div>
      </div>
    </div>
  );
};
