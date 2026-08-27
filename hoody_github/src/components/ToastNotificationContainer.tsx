import React, { useState } from 'react';
import {
  AlertNotification,
  AlertSeverity,
  AlertType,
} from '../types';
import { notificationService } from '../services/NotificationService';
import {
  Zap,
  TrendingUp,
  AlertOctagon,
  AlertTriangle,
  Wallet,
  X,
  ExternalLink,
  CheckCircle2,
  Sparkles,
  ArrowRight,
  ShieldAlert,
  Radio,
  Lock,
  Settings,
  Bot,
} from 'lucide-react';

interface ToastNotificationContainerProps {
  toasts: AlertNotification[];
  onNavigateTab?: (tabId: string) => void;
  onOpenNotificationCenter?: () => void;
  onOpenBridge?: () => void;
  onOpenWalletSecurity?: () => void;
  onOpenConfig?: () => void;
}

export const ToastNotificationContainer: React.FC<ToastNotificationContainerProps> = ({
  toasts,
  onNavigateTab,
  onOpenNotificationCenter,
  onOpenBridge,
  onOpenWalletSecurity,
  onOpenConfig,
}) => {
  const [hoveredToastId, setHoveredToastId] = useState<string | null>(null);

  if (toasts.length === 0) return null;

  return (
    <div
      id="toast-notification-container"
      className="fixed top-16 right-4 z-50 flex flex-col gap-2.5 max-w-md w-full pointer-events-none sm:max-w-[440px]"
    >
      {toasts.map((toast) => {
        const isHovered = hoveredToastId === toast.id;

        // Visual styling per alert type and severity
        let borderClass = 'border-cyan-500/40 bg-[#0c1222]/95 shadow-[0_8px_30px_rgba(0,240,255,0.15)]';
        let badgeBg = 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30';
        let glowGradient = 'from-cyan-500/10 via-transparent to-transparent';
        let IconComponent: React.ElementType = Zap;

        if (toast.type === 'TAKE_PROFIT') {
          const is5x = (toast.meta?.multiple || 0) >= 4.5;
          borderClass = is5x
            ? 'border-emerald-400 bg-[#071913]/95 shadow-[0_8px_32px_rgba(16,185,129,0.35)]'
            : 'border-emerald-500/60 bg-[#071813]/95 shadow-[0_8px_30px_rgba(16,185,129,0.25)]';
          badgeBg = 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
          glowGradient = 'from-emerald-500/20 via-emerald-950/10 to-transparent';
          IconComponent = TrendingUp;
        } else if (toast.type === 'CRITICAL_ERROR' || toast.type === 'EXECUTION_FAILURE' || toast.severity === 'danger') {
          borderClass = 'border-rose-500/70 bg-[#1a0b12]/95 shadow-[0_8px_32px_rgba(244,63,94,0.3)]';
          badgeBg = 'bg-rose-500/20 text-rose-300 border-rose-500/40';
          glowGradient = 'from-rose-500/20 via-rose-950/10 to-transparent';
          IconComponent = AlertOctagon;
        } else if (toast.type === 'BALANCE_WARNING' || toast.severity === 'warning') {
          borderClass = 'border-amber-500/60 bg-[#191409]/95 shadow-[0_8px_30px_rgba(245,158,11,0.25)]';
          badgeBg = 'bg-amber-500/20 text-amber-300 border-amber-500/40';
          glowGradient = 'from-amber-500/15 via-amber-950/10 to-transparent';
          IconComponent = toast.type === 'BALANCE_WARNING' ? Wallet : ShieldAlert;
        } else if (toast.severity === 'success') {
          borderClass = 'border-emerald-500/60 bg-[#071813]/95 shadow-[0_8px_30px_rgba(16,185,129,0.25)]';
          badgeBg = 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
          glowGradient = 'from-emerald-500/20 via-emerald-950/10 to-transparent';
          IconComponent = CheckCircle2;
        }

        const targetTab = toast.meta?.targetTab;
        const targetModal = toast.meta?.targetModal;
        const actionType = toast.meta?.actionType;
        const actionLabel = toast.meta?.actionLabel;
        const missingItems = toast.meta?.missingItems;

        const handleActionClick = () => {
          if (targetModal === 'bridge' || actionType === 'open_bridge') {
            onOpenBridge?.();
          } else if (targetModal === 'wallet' || actionType === 'open_wallet') {
            onOpenWalletSecurity?.();
          } else if (targetModal === 'config' || actionType === 'open_config') {
            onOpenConfig?.();
          } else if (targetTab && onNavigateTab) {
            onNavigateTab(targetTab);
          }
          notificationService.dismissToast(toast.id);
          notificationService.markAsRead(toast.id);
        };

        const hasAction = Boolean(
          (targetModal === 'bridge' && onOpenBridge) ||
          (targetModal === 'wallet' && onOpenWalletSecurity) ||
          (targetModal === 'config' && onOpenConfig) ||
          (targetTab && onNavigateTab) ||
          (actionType && (onOpenBridge || onOpenWalletSecurity || onOpenConfig || onNavigateTab))
        );

        return (
          <div
            key={toast.id}
            id={`toast-${toast.id}`}
            onMouseEnter={() => setHoveredToastId(toast.id)}
            onMouseLeave={() => setHoveredToastId(null)}
            className={`pointer-events-auto relative overflow-hidden rounded-xl border p-3.5 backdrop-blur-md transition-all duration-300 transform translate-x-0 opacity-100 ${borderClass}`}
          >
            {/* Top ambient glow banner */}
            <div className={`absolute inset-0 bg-gradient-to-br ${glowGradient} pointer-events-none`} />

            {/* Content layout */}
            <div className="relative z-10 flex items-start gap-3">
              {/* Icon avatar */}
              <div
                className={`p-2 rounded-lg shrink-0 flex items-center justify-center border ${badgeBg} ${
                  toast.type === 'TAKE_PROFIT' ? 'animate-bounce' : toast.type === 'EXECUTION_FAILURE' || toast.severity === 'danger' ? 'animate-pulse' : ''
                }`}
              >
                <IconComponent className="w-5 h-5" />
              </div>

              {/* Text body */}
              <div className="flex-1 min-w-0 pr-6">
                <div className="flex items-center gap-2 flex-wrap mb-1">
                  <span className={`text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.2 rounded border font-mono ${badgeBg}`}>
                    {toast.type.replace('_', ' ')}
                  </span>

                  {toast.meta?.multiple && (
                    <span className="text-xs font-black font-mono px-1.5 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-500/50 flex items-center gap-0.5">
                      <Sparkles className="w-3 h-3 text-emerald-400" />
                      {toast.meta.multiple.toFixed(1)}x TARGET
                    </span>
                  )}

                  {toast.meta?.tokenSymbol && (
                    <span className="text-[11px] font-mono font-bold text-slate-300 bg-slate-800/80 px-1.5 py-0.5 rounded border border-white/10">
                      ${toast.meta.tokenSymbol}
                    </span>
                  )}

                  <span className="text-[10px] text-slate-500 ml-auto font-mono">
                    {new Date(toast.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                  </span>
                </div>

                <h4 className="text-sm font-bold text-white tracking-tight leading-snug">
                  {toast.title}
                </h4>

                <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                  {toast.message}
                </p>

                {/* Missing prerequisites pills checklist if any */}
                {missingItems && missingItems.length > 0 && (
                  <div className="mt-2 flex flex-col gap-1 bg-black/40 p-2 rounded-lg border border-white/10">
                    <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Required Prerequisites:</span>
                    <div className="flex flex-wrap gap-1.5">
                      {missingItems.map((item, idx) => (
                        <span
                          key={idx}
                          className="inline-flex items-center gap-1 text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-rose-950/80 text-rose-300 border border-rose-500/40"
                        >
                          <X className="w-2.5 h-2.5 text-rose-400" />
                          <span>{item}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Meta details / Quick Actions */}
                <div className="mt-2.5 flex items-center gap-2 flex-wrap">
                  {toast.meta?.pnlSol !== undefined && toast.meta.pnlSol > 0 && (
                    <div className="text-[11px] font-mono font-bold text-emerald-400 bg-emerald-950/60 px-2 py-0.5 rounded border border-emerald-500/30">
                      +{toast.meta.pnlSol.toFixed(4)} SOL Profit
                    </div>
                  )}

                  {toast.meta?.balanceSol !== undefined && (
                    <div className="text-[11px] font-mono font-bold text-amber-400 bg-amber-950/60 px-2 py-0.5 rounded border border-amber-500/30">
                      Liquid: {toast.meta.balanceSol.toFixed(3)} SOL
                    </div>
                  )}

                  {hasAction && (
                    <button
                      onClick={handleActionClick}
                      className={`text-[11px] font-semibold px-2.5 py-1 rounded border flex items-center gap-1.5 transition-all cursor-pointer ml-auto shadow-sm ${
                        targetModal === 'bridge' || actionType === 'open_bridge'
                          ? 'text-cyan-200 bg-cyan-950/90 hover:bg-cyan-900 border-cyan-500/50 hover:border-cyan-400 shadow-[0_0_10px_rgba(6,182,212,0.2)]'
                          : targetModal === 'wallet' || actionType === 'open_wallet'
                          ? 'text-amber-200 bg-amber-950/90 hover:bg-amber-900 border-amber-500/50 hover:border-amber-400 shadow-[0_0_10px_rgba(245,158,11,0.2)]'
                          : targetTab === 'agents'
                          ? 'text-purple-200 bg-purple-950/90 hover:bg-purple-900 border-purple-500/50 hover:border-purple-400 shadow-[0_0_10px_rgba(168,85,247,0.2)]'
                          : 'text-cyan-300 hover:text-cyan-200 bg-cyan-950/80 hover:bg-cyan-900 border-cyan-700/50'
                      }`}
                    >
                      {targetModal === 'bridge' || actionType === 'open_bridge' ? (
                        <Radio className="w-3 h-3 text-cyan-400 animate-pulse" />
                      ) : targetModal === 'wallet' || actionType === 'open_wallet' ? (
                        <Lock className="w-3 h-3 text-amber-400" />
                      ) : targetTab === 'agents' ? (
                        <Bot className="w-3 h-3 text-purple-400" />
                      ) : (
                        <ArrowRight className="w-3 h-3" />
                      )}
                      <span>
                        {actionLabel ||
                          (targetModal === 'bridge' || actionType === 'open_bridge'
                            ? 'Open Bot Bridge'
                            : targetModal === 'wallet' || actionType === 'open_wallet'
                            ? 'Configure Wallet'
                            : targetModal === 'config' || actionType === 'open_config'
                            ? 'Open Settings'
                            : targetTab
                            ? `Go to ${targetTab.charAt(0).toUpperCase() + targetTab.slice(1)}`
                            : 'View Details')}
                      </span>
                    </button>
                  )}
                </div>
              </div>

              {/* Close Button */}
              <button
                onClick={() => notificationService.dismissToast(toast.id)}
                className="absolute top-2 right-2 p-1 text-slate-400 hover:text-white rounded-md hover:bg-white/10 transition-colors cursor-pointer"
                title="Dismiss"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Bottom Progress Bar Animation */}
            {toast.autoDismiss && toast.durationMs && (
              <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-white/10 overflow-hidden">
                <div
                  className={`h-full transition-all ease-linear ${
                    toast.type === 'TAKE_PROFIT'
                      ? 'bg-emerald-400'
                      : toast.type === 'CRITICAL_ERROR' || toast.type === 'EXECUTION_FAILURE' || toast.severity === 'danger'
                      ? 'bg-rose-400'
                      : toast.severity === 'warning'
                      ? 'bg-amber-400'
                      : 'bg-cyan-400'
                  }`}
                  style={{
                    animationDuration: `${toast.durationMs}ms`,
                    animationName: 'progress-shrink',
                    animationTimingFunction: 'linear',
                    animationPlayState: isHovered ? 'paused' : 'running',
                    width: isHovered ? '100%' : undefined,
                  }}
                />
              </div>
            )}
          </div>
        );
      })}

      <style>{`
        @keyframes progress-shrink {
          from { width: 100%; }
          to { width: 0%; }
        }
      `}</style>
    </div>
  );
};

