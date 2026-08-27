import React, { useState, useMemo } from 'react';
import {
  Shield,
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
  Flame,
  Activity,
  DollarSign,
  TrendingDown,
  Percent,
  Sliders,
  Zap,
  Lock,
  Unlock,
  RefreshCw,
  Info,
  CheckCircle2,
  XCircle,
  HelpCircle,
  BarChart2,
  Scale,
} from 'lucide-react';
import { Position, PortfolioState, RiskConfig, RiskMetrics } from '../types';

interface RiskDashboardProps {
  positions: Position[];
  selectedTokenMint: string;
  portfolio?: PortfolioState;
  onQuickTrade?: (mint: string, action: 'BUY' | 'SELL', sizeSol: number) => void;
  className?: string;
}

const DEFAULT_RISK_PROFILES: Record<'CONSERVATIVE' | 'STANDARD' | 'AGGRESSIVE', RiskConfig> = {
  CONSERVATIVE: {
    profileName: 'CONSERVATIVE',
    maxTotalExposureSol: 0.5,
    maxExposurePct: 5.0,
    maxSinglePositionSol: 0.025,
    maxSinglePositionPct: 1.0,
    maxOpenPositions: 3,
    maxDailyDrawdownPct: 4.0,
    maxHwmDrawdownPct: 6.0,
    warningDrawdownPct: 3.0,
    circuitBreakerEnabled: true,
    circuitBreakerTriggered: false,
    dynamicKellySizing: false,
  },
  STANDARD: {
    profileName: 'STANDARD',
    maxTotalExposureSol: 1.5,
    maxExposurePct: 15.0,
    maxSinglePositionSol: 0.05,
    maxSinglePositionPct: 2.5,
    maxOpenPositions: 5,
    maxDailyDrawdownPct: 8.0,
    maxHwmDrawdownPct: 12.0,
    warningDrawdownPct: 5.0,
    circuitBreakerEnabled: true,
    circuitBreakerTriggered: false,
    dynamicKellySizing: true,
  },
  AGGRESSIVE: {
    profileName: 'AGGRESSIVE',
    maxTotalExposureSol: 3.0,
    maxExposurePct: 30.0,
    maxSinglePositionSol: 0.1,
    maxSinglePositionPct: 5.0,
    maxOpenPositions: 8,
    maxDailyDrawdownPct: 15.0,
    maxHwmDrawdownPct: 20.0,
    warningDrawdownPct: 10.0,
    circuitBreakerEnabled: true,
    circuitBreakerTriggered: false,
    dynamicKellySizing: true,
  },
};

export const RiskDashboard: React.FC<RiskDashboardProps> = ({
  positions,
  selectedTokenMint,
  portfolio,
  onQuickTrade,
  className = '',
}) => {
  const [config, setConfig] = useState<RiskConfig>(DEFAULT_RISK_PROFILES.STANDARD);
  const [showConfigDrawer, setShowConfigDrawer] = useState(false);
  const [circuitBreakerTripped, setCircuitBreakerTripped] = useState(false);

  // Portfolio total balances
  const liquidBalance = portfolio?.liquid_balance_sol ?? 9.61642;
  const initialBalance = portfolio?.initial_balance_sol ?? 10.0;
  const realizedPnl = portfolio?.realized_pnl_sol ?? -0.38358;

  // Selected position & telemetry
  const selectedPosition =
    positions.find((p) => p.token_mint === selectedTokenMint) || positions[0] || {
      token_mint: 'N/A',
      position_size_sol: 0.025,
      unrealized_pnl: 0,
      entry_telemetry: undefined,
    };

  // Compute live aggregate risk metrics
  const metrics: RiskMetrics = useMemo(() => {
    const totalOpenExposureSol = positions.reduce((sum, p) => sum + (p.position_size_sol || 0), 0);
    const totalUnrealizedPnlSol = positions.reduce(
      (sum, p) => sum + (p.position_size_sol || 0) * ((p.unrealized_pnl || 0) / 100),
      0
    );
    const currentEquitySol = liquidBalance + totalOpenExposureSol + totalUnrealizedPnlSol;
    const totalCapital = Math.max(initialBalance, currentEquitySol);

    // High water mark simulation
    const highWaterMarkSol = Math.max(initialBalance * 1.025, currentEquitySol);
    const hwmDrawdownPct =
      highWaterMarkSol > 0
        ? Math.max(0, ((highWaterMarkSol - currentEquitySol) / highWaterMarkSol) * 100)
        : 0;

    // Daily drawdown (relative to initial balance)
    const dailyDrawdownPct =
      initialBalance > 0
        ? Math.max(0, ((initialBalance - currentEquitySol) / initialBalance) * 100)
        : 0;

    const maxAllowedExposure = config.maxTotalExposureSol;
    const exposureUtilization =
      maxAllowedExposure > 0 ? (totalOpenExposureSol / maxAllowedExposure) * 100 : 0;

    // ML probability for Kelly conviction sizing
    const mlProb = selectedPosition?.entry_telemetry?.candidate_model_probability || 0.60;
    // Kelly-fraction sizing logic: f* = (p * b - q) / b (with conservative 0.5x half-Kelly fraction)
    const b = 2.0; // 2x payoff multiple
    const q = 1 - mlProb;
    const rawKelly = Math.max(0.1, (mlProb * b - q) / b);
    const kellyMultiplier = config.dynamicKellySizing ? Math.min(2.5, Math.max(0.8, rawKelly * 2.0)) : 1.0;

    const baseAllowedSinglePosSol = config.maxSinglePositionSol;
    const allowedSizeSol = baseAllowedSinglePosSol * (config.dynamicKellySizing ? kellyMultiplier : 1.0);
    const currentSizeSol = selectedPosition?.position_size_sol || 0.025;
    const sizeRatio = allowedSizeSol > 0 ? currentSizeSol / allowedSizeSol : 1.0;

    let drawdownRiskLevel: 'SAFE' | 'CAUTION' | 'CRITICAL_HALT' = 'SAFE';
    if (circuitBreakerTripped || hwmDrawdownPct >= config.maxHwmDrawdownPct) {
      drawdownRiskLevel = 'CRITICAL_HALT';
    } else if (hwmDrawdownPct >= config.warningDrawdownPct) {
      drawdownRiskLevel = 'CAUTION';
    }

    let headline = 'NOMINAL RISK: All limits within safe operational bounds.';
    if (drawdownRiskLevel === 'CRITICAL_HALT') {
      headline = 'CIRCUIT BREAKER ENGAGED: Max drawdown reached. New trades halted.';
    } else if (drawdownRiskLevel === 'CAUTION') {
      headline = 'CAUTION: Approaching max drawdown threshold. Position size scaled down.';
    } else if (exposureUtilization >= 90) {
      headline = 'WARNING: Portfolio exposure capacity near maximum ceiling.';
    }

    return {
      totalCapitalSol: currentEquitySol,
      liquidBalanceSol: liquidBalance,
      totalCommittedExposureSol: totalOpenExposureSol,
      totalCommittedExposurePct: totalCapital > 0 ? (totalOpenExposureSol / totalCapital) * 100 : 0,
      maxAllowedExposureSol: maxAllowedExposure,
      exposureUtilizationPct: Math.min(100, exposureUtilization),
      openPositionsCount: positions.length,
      maxAllowedPositions: config.maxOpenPositions,
      currentDailyDrawdownPct: dailyDrawdownPct,
      currentHwmDrawdownPct: hwmDrawdownPct,
      highWaterMarkSol: highWaterMarkSol,
      drawdownRiskLevel,
      selectedTokenMint: selectedPosition.token_mint,
      selectedTokenCurrentSizeSol: currentSizeSol,
      selectedTokenAllowedSizeSol: allowedSizeSol,
      selectedTokenSizeRatio: sizeRatio,
      selectedTokenMaxCapSol: config.maxSinglePositionSol * 2.0,
      selectedTokenExposurePct: totalCapital > 0 ? (currentSizeSol / totalCapital) * 100 : 0,
      kellyConvictionMultiplier: kellyMultiplier,
      statusHeadline: headline,
    };
  }, [
    positions,
    selectedPosition,
    liquidBalance,
    initialBalance,
    config,
    circuitBreakerTripped,
  ]);

  const handleSelectProfile = (p: 'CONSERVATIVE' | 'STANDARD' | 'AGGRESSIVE') => {
    setConfig(DEFAULT_RISK_PROFILES[p]);
  };

  const handleToggleEmergencyHalt = () => {
    setCircuitBreakerTripped((prev) => !prev);
  };

  return (
    <div
      id="risk-dashboard-container"
      className={`bg-[#0b1021] border border-white/10 rounded-xl p-4 shadow-xl relative overflow-hidden ${className}`}
    >
      {/* Laser accent line */}
      <div
        className={`absolute top-0 left-0 right-0 h-[2px] transition-colors duration-500 ${
          metrics.drawdownRiskLevel === 'CRITICAL_HALT'
            ? 'bg-rose-500 shadow-[0_0_10px_#f43f5e]'
            : metrics.drawdownRiskLevel === 'CAUTION'
            ? 'bg-amber-400 shadow-[0_0_10px_#fbbf24]'
            : 'bg-gradient-to-r from-emerald-500 via-cyan-400 to-indigo-500'
        }`}
      />

      {/* Top Header & Status Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4 pb-3 border-b border-white/5">
        <div className="flex items-center gap-2.5">
          <div
            className={`p-2 rounded-lg ${
              metrics.drawdownRiskLevel === 'CRITICAL_HALT'
                ? 'bg-rose-500/20 text-rose-400 border border-rose-500/40 animate-pulse'
                : metrics.drawdownRiskLevel === 'CAUTION'
                ? 'bg-amber-500/20 text-amber-400 border border-amber-500/40'
                : 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
            }`}
          >
            <Shield className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold font-mono tracking-wide text-white uppercase flex items-center gap-2">
                <span>Autonomous Risk Guard & Exposure Engine</span>
              </h2>
              <span
                className={`text-[10px] font-bold font-mono px-2 py-0.5 rounded-full border ${
                  metrics.drawdownRiskLevel === 'CRITICAL_HALT'
                    ? 'bg-rose-950 text-rose-300 border-rose-600'
                    : metrics.drawdownRiskLevel === 'CAUTION'
                    ? 'bg-amber-950 text-amber-300 border-amber-600'
                    : 'bg-emerald-950 text-emerald-300 border-emerald-600'
                }`}
              >
                {metrics.drawdownRiskLevel === 'CRITICAL_HALT'
                  ? 'TRADING HALTED'
                  : metrics.drawdownRiskLevel === 'CAUTION'
                  ? 'ELEVATED RISK'
                  : 'LIMITS SECURED'}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">{metrics.statusHeadline}</p>
          </div>
        </div>

        {/* Risk Profile & Control Actions */}
        <div className="flex items-center gap-2 flex-wrap">
          {/* Preset Buttons */}
          <div className="flex items-center bg-slate-900/90 border border-white/10 rounded-lg p-0.5 text-xs font-mono">
            {(['CONSERVATIVE', 'STANDARD', 'AGGRESSIVE'] as const).map((p) => {
              const active = config.profileName === p;
              return (
                <button
                  key={p}
                  id={`risk-profile-btn-${p.toLowerCase()}`}
                  onClick={() => handleSelectProfile(p)}
                  className={`px-2.5 py-1 rounded transition-all text-[11px] font-bold ${
                    active
                      ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 shadow-sm'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {p.slice(0, 4)}
                </button>
              );
            })}
          </div>

          {/* Toggle Parameters Drawer */}
          <button
            id="toggle-risk-params-btn"
            onClick={() => setShowConfigDrawer(!showConfigDrawer)}
            className={`p-1.5 rounded-lg border text-xs flex items-center gap-1.5 transition-colors ${
              showConfigDrawer
                ? 'bg-cyan-900/50 border-cyan-400 text-cyan-200'
                : 'bg-slate-900 border-white/10 text-slate-300 hover:bg-slate-800'
            }`}
            title="Configure Thresholds"
          >
            <Sliders className="w-3.5 h-3.5" />
            <span className="text-[11px] font-mono font-semibold hidden sm:inline">Params</span>
          </button>

          {/* Emergency Kill Switch Button */}
          <button
            id="circuit-breaker-kill-switch-btn"
            onClick={handleToggleEmergencyHalt}
            className={`px-3 py-1.5 rounded-lg border text-xs font-mono font-bold flex items-center gap-1.5 transition-all ${
              circuitBreakerTripped
                ? 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-400 shadow-[0_0_12px_rgba(16,185,129,0.4)]'
                : 'bg-rose-950/80 hover:bg-rose-900 text-rose-300 border-rose-600/60'
            }`}
          >
            {circuitBreakerTripped ? (
              <>
                <Unlock className="w-3.5 h-3.5" />
                <span>Resume Bot</span>
              </>
            ) : (
              <>
                <Lock className="w-3.5 h-3.5" />
                <span>Halt Risk</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Main 3-Column Risk Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* ================= COLUMN 1: EXPOSURE LIMITS ================= */}
        <div className="bg-slate-900/80 border border-white/5 rounded-xl p-3.5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-1.5">
                <BarChart2 className="w-4 h-4 text-cyan-400" />
                <span className="text-xs font-bold uppercase tracking-wider text-slate-300 font-mono">
                  Portfolio Exposure
                </span>
              </div>
              <span className="text-[11px] font-mono font-bold text-slate-400">
                {metrics.openPositionsCount} / {metrics.maxAllowedPositions} Pos
              </span>
            </div>

            {/* Main Exposure Value */}
            <div className="flex items-baseline justify-between mt-1">
              <div>
                <div className="text-xl font-mono font-extrabold text-white">
                  {metrics.totalCommittedExposureSol.toFixed(4)}{' '}
                  <span className="text-xs text-slate-400 font-normal">SOL</span>
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  Committed Capital ({metrics.totalCommittedExposurePct.toFixed(1)}% of Net Equity)
                </div>
              </div>
              <div className="text-right">
                <div className="text-xs font-mono font-bold text-cyan-300">
                  Cap: {metrics.maxAllowedExposureSol.toFixed(2)} SOL
                </div>
                <div className="text-[10px] text-slate-400">
                  {(metrics.maxAllowedExposureSol - metrics.totalCommittedExposureSol).toFixed(3)} SOL Headroom
                </div>
              </div>
            </div>

            {/* Exposure Gauge Progress Bar */}
            <div className="mt-3 space-y-1.5">
              <div className="flex justify-between text-[10px] font-mono text-slate-400">
                <span>Capacity Utilized:</span>
                <span
                  className={`font-bold ${
                    metrics.exposureUtilizationPct > 80
                      ? 'text-rose-400'
                      : metrics.exposureUtilizationPct > 50
                      ? 'text-amber-400'
                      : 'text-emerald-400'
                  }`}
                >
                  {metrics.exposureUtilizationPct.toFixed(1)}%
                </span>
              </div>
              <div className="w-full bg-slate-800/90 h-2.5 rounded-full overflow-hidden relative border border-white/5">
                <div
                  className={`h-full transition-all duration-500 rounded-full ${
                    metrics.exposureUtilizationPct > 80
                      ? 'bg-gradient-to-r from-amber-500 to-rose-500'
                      : metrics.exposureUtilizationPct > 50
                      ? 'bg-gradient-to-r from-cyan-500 to-amber-400'
                      : 'bg-gradient-to-r from-cyan-500 to-emerald-400'
                  }`}
                  style={{ width: `${Math.min(100, metrics.exposureUtilizationPct)}%` }}
                />
              </div>
            </div>
          </div>

          {/* Sub Metrics for Exposure */}
          <div className="mt-3 pt-2.5 border-t border-white/5 grid grid-cols-2 gap-2 text-xs font-mono">
            <div className="bg-slate-950/60 p-2 rounded border border-white/5">
              <div className="text-[10px] text-slate-400">Liquid Cash</div>
              <div className="text-slate-200 font-bold mt-0.5">{metrics.liquidBalanceSol.toFixed(3)} SOL</div>
            </div>
            <div className="bg-slate-950/60 p-2 rounded border border-white/5">
              <div className="text-[10px] text-slate-400">Single Max Cap</div>
              <div className="text-cyan-300 font-bold mt-0.5">{config.maxSinglePositionSol.toFixed(3)} SOL</div>
            </div>
          </div>
        </div>

        {/* ================= COLUMN 2: MAX DRAWDOWN THRESHOLDS ================= */}
        <div className="bg-slate-900/80 border border-white/5 rounded-xl p-3.5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-1.5">
                <TrendingDown className="w-4 h-4 text-rose-400" />
                <span className="text-xs font-bold uppercase tracking-wider text-slate-300 font-mono">
                  Drawdown Guard
                </span>
              </div>
              <span
                className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded ${
                  metrics.drawdownRiskLevel === 'CRITICAL_HALT'
                    ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                    : metrics.drawdownRiskLevel === 'CAUTION'
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                    : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                }`}
              >
                {metrics.drawdownRiskLevel}
              </span>
            </div>

            {/* Peak-to-Trough / HWM Drawdown */}
            <div className="flex items-baseline justify-between mt-1">
              <div>
                <div
                  className={`text-xl font-mono font-extrabold ${
                    metrics.currentHwmDrawdownPct >= config.warningDrawdownPct
                      ? 'text-rose-400'
                      : 'text-white'
                  }`}
                >
                  -{metrics.currentHwmDrawdownPct.toFixed(2)}%
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  Peak-to-Trough (HWM: {metrics.highWaterMarkSol.toFixed(2)} SOL)
                </div>
              </div>
              <div className="text-right">
                <div className="text-xs font-mono font-bold text-rose-300">
                  Stop: -{config.maxHwmDrawdownPct.toFixed(1)}%
                </div>
                <div className="text-[10px] text-slate-400">
                  Warn: -{config.warningDrawdownPct.toFixed(1)}%
                </div>
              </div>
            </div>

            {/* Tri-Zone Threshold Gauge */}
            <div className="mt-3 space-y-1">
              <div className="flex justify-between text-[10px] font-mono text-slate-400">
                <span>Drawdown Tri-Zone Safety:</span>
                <span className="text-slate-300">
                  {Math.max(0, config.maxHwmDrawdownPct - metrics.currentHwmDrawdownPct).toFixed(1)}% to Halt
                </span>
              </div>
              <div className="w-full bg-slate-950 h-2.5 rounded-full overflow-hidden relative flex border border-white/5">
                {/* Safe zone (Green) */}
                <div
                  className="bg-emerald-600/80 h-full border-r border-slate-900"
                  style={{ width: `${(config.warningDrawdownPct / config.maxHwmDrawdownPct) * 100}%` }}
                  title="Safe Operational Range"
                />
                {/* Caution zone (Yellow) */}
                <div
                  className="bg-amber-500/80 h-full border-r border-slate-900"
                  style={{
                    width: `${
                      ((config.maxHwmDrawdownPct - config.warningDrawdownPct) / config.maxHwmDrawdownPct) * 100
                    }%`,
                  }}
                  title="Throttle Sizing Zone"
                />
                {/* Needle indicator */}
                <div
                  className="absolute top-0 bottom-0 w-1 bg-white shadow-[0_0_6px_#fff] transition-all duration-300"
                  style={{
                    left: `${Math.min(
                      100,
                      (metrics.currentHwmDrawdownPct / config.maxHwmDrawdownPct) * 100
                    )}%`,
                  }}
                  title={`Current Drawdown: -${metrics.currentHwmDrawdownPct.toFixed(2)}%`}
                />
              </div>
            </div>
          </div>

          {/* Sub Metrics for Drawdown */}
          <div className="mt-3 pt-2.5 border-t border-white/5 grid grid-cols-2 gap-2 text-xs font-mono">
            <div className="bg-slate-950/60 p-2 rounded border border-white/5">
              <div className="text-[10px] text-slate-400">24h Daily DD</div>
              <div className="text-slate-200 font-bold mt-0.5">
                -{metrics.currentDailyDrawdownPct.toFixed(2)}% / {config.maxDailyDrawdownPct}%
              </div>
            </div>
            <div className="bg-slate-950/60 p-2 rounded border border-white/5">
              <div className="text-[10px] text-slate-400">Circuit Breaker</div>
              <div
                className={`font-bold mt-0.5 flex items-center gap-1 ${
                  circuitBreakerTripped ? 'text-rose-400' : 'text-emerald-400'
                }`}
              >
                {circuitBreakerTripped ? <XCircle className="w-3 h-3" /> : <CheckCircle2 className="w-3 h-3" />}
                <span>{circuitBreakerTripped ? 'TRIPPED' : 'ARMED'}</span>
              </div>
            </div>
          </div>
        </div>

        {/* ================= COLUMN 3: CURRENT VS ALLOWED SIZING RATIO ================= */}
        <div className="bg-slate-900/80 border border-white/5 rounded-xl p-3.5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-1.5">
                <Scale className="w-4 h-4 text-purple-400" />
                <span className="text-xs font-bold uppercase tracking-wider text-slate-300 font-mono">
                  Sizing Ratio ({metrics.selectedTokenMint.slice(0, 5)}...)
                </span>
              </div>
              <span
                className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded ${
                  metrics.selectedTokenSizeRatio > 1.05
                    ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                    : metrics.selectedTokenSizeRatio >= 0.7
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    : 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                }`}
              >
                {metrics.selectedTokenSizeRatio > 1.05
                  ? 'OVER-CEILING'
                  : metrics.selectedTokenSizeRatio >= 0.7
                  ? 'OPTIMAL SIZE'
                  : 'CONSERVATIVE'}
              </span>
            </div>

            {/* Sizing Ratio Headline */}
            <div className="flex items-baseline justify-between mt-1">
              <div>
                <div className="text-xl font-mono font-extrabold text-purple-300 flex items-center gap-1.5">
                  <span>{metrics.selectedTokenSizeRatio.toFixed(2)}x</span>
                  <span className="text-xs font-normal text-slate-400">
                    ({(metrics.selectedTokenSizeRatio * 100).toFixed(0)}% Allowed)
                  </span>
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  Current: <strong className="text-slate-200">{metrics.selectedTokenCurrentSizeSol.toFixed(4)} SOL</strong>{' '}
                  / Allowed:{' '}
                  <strong className="text-purple-300">{metrics.selectedTokenAllowedSizeSol.toFixed(4)} SOL</strong>
                </div>
              </div>
              <div className="text-right">
                <div className="text-xs font-mono font-bold text-slate-300">
                  Kelly: {metrics.kellyConvictionMultiplier.toFixed(2)}x
                </div>
                <div className="text-[10px] text-slate-400">
                  Hard Cap: {metrics.selectedTokenMaxCapSol.toFixed(3)} SOL
                </div>
              </div>
            </div>

            {/* Visual Ratio Comparison Bar */}
            <div className="mt-3 space-y-1.5">
              <div className="flex justify-between text-[10px] font-mono text-slate-400">
                <span>Allocation vs Max Permitted:</span>
                <span className="text-purple-300 font-bold">
                  {Math.min(100, (metrics.selectedTokenCurrentSizeSol / metrics.selectedTokenAllowedSizeSol) * 100).toFixed(0)}%
                </span>
              </div>
              <div className="w-full bg-slate-800/90 h-2.5 rounded-full overflow-hidden relative border border-white/5">
                <div
                  className={`h-full transition-all duration-500 rounded-full ${
                    metrics.selectedTokenSizeRatio > 1.0
                      ? 'bg-rose-500'
                      : 'bg-gradient-to-r from-purple-500 to-cyan-400'
                  }`}
                  style={{
                    width: `${Math.min(
                      100,
                      (metrics.selectedTokenCurrentSizeSol / metrics.selectedTokenAllowedSizeSol) * 100
                    )}%`,
                  }}
                />
                {/* 1.0x marker */}
                <div className="absolute top-0 bottom-0 left-full w-[2px] bg-yellow-400" title="1.0x Target Sizing" />
              </div>
            </div>
          </div>

          {/* Sizing Sub Metrics */}
          <div className="mt-3 pt-2.5 border-t border-white/5 grid grid-cols-2 gap-2 text-xs font-mono">
            <div className="bg-slate-950/60 p-2 rounded border border-white/5">
              <div className="text-[10px] text-slate-400">Kelly Sizing</div>
              <div className="text-purple-300 font-bold mt-0.5">
                {config.dynamicKellySizing ? 'DYNAMIC (ML)' : 'FIXED (0.025)'}
              </div>
            </div>
            <div className="bg-slate-950/60 p-2 rounded border border-white/5">
              <div className="text-[10px] text-slate-400">Asset Exposure</div>
              <div className="text-slate-200 font-bold mt-0.5">
                {metrics.selectedTokenExposurePct.toFixed(1)}% of Capital
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Expandable Custom Parameter Settings Drawer */}
      {showConfigDrawer && (
        <div
          id="risk-config-drawer"
          className="mt-4 pt-4 border-t border-white/10 bg-slate-950/80 rounded-lg p-4 space-y-4 animate-fadeIn"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sliders className="w-4 h-4 text-cyan-400" />
              <h3 className="text-xs font-mono font-bold text-white uppercase tracking-wider">
                Risk Engine Threshold Calibration
              </h3>
            </div>
            <span className="text-[11px] font-mono text-cyan-400 bg-cyan-950 px-2 py-0.5 rounded border border-cyan-800">
              Active: {config.profileName}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs font-mono">
            {/* Max Portfolio Exposure */}
            <div className="space-y-1.5 bg-slate-900/60 p-3 rounded border border-white/5">
              <div className="flex justify-between text-slate-300">
                <span>Max Portfolio Exposure</span>
                <span className="text-cyan-300 font-bold">{config.maxTotalExposureSol.toFixed(2)} SOL</span>
              </div>
              <input
                id="slider-max-exposure"
                type="range"
                min="0.2"
                max="5.0"
                step="0.1"
                value={config.maxTotalExposureSol}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    profileName: 'CUSTOM',
                    maxTotalExposureSol: parseFloat(e.target.value),
                  }))
                }
                className="w-full accent-cyan-400 cursor-pointer h-1.5 bg-slate-800 rounded-lg"
              />
              <div className="text-[10px] text-slate-500">Max active capital in all tokens</div>
            </div>

            {/* Max Single Position Size */}
            <div className="space-y-1.5 bg-slate-900/60 p-3 rounded border border-white/5">
              <div className="flex justify-between text-slate-300">
                <span>Single Position Limit</span>
                <span className="text-purple-300 font-bold">{config.maxSinglePositionSol.toFixed(3)} SOL</span>
              </div>
              <input
                id="slider-single-position"
                type="range"
                min="0.01"
                max="0.25"
                step="0.005"
                value={config.maxSinglePositionSol}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    profileName: 'CUSTOM',
                    maxSinglePositionSol: parseFloat(e.target.value),
                  }))
                }
                className="w-full accent-purple-400 cursor-pointer h-1.5 bg-slate-800 rounded-lg"
              />
              <div className="text-[10px] text-slate-500">Base size ceiling per trade</div>
            </div>

            {/* Max HWM Drawdown Threshold */}
            <div className="space-y-1.5 bg-slate-900/60 p-3 rounded border border-white/5">
              <div className="flex justify-between text-slate-300">
                <span>Max Drawdown Limit</span>
                <span className="text-rose-300 font-bold">-{config.maxHwmDrawdownPct.toFixed(1)}%</span>
              </div>
              <input
                id="slider-max-drawdown"
                type="range"
                min="2.0"
                max="25.0"
                step="0.5"
                value={config.maxHwmDrawdownPct}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    profileName: 'CUSTOM',
                    maxHwmDrawdownPct: parseFloat(e.target.value),
                    warningDrawdownPct: Math.max(1, parseFloat(e.target.value) * 0.6),
                  }))
                }
                className="w-full accent-rose-400 cursor-pointer h-1.5 bg-slate-800 rounded-lg"
              />
              <div className="text-[10px] text-slate-500">Auto-halt circuit breaker trigger</div>
            </div>

            {/* Dynamic Kelly Model Sizing Switch */}
            <div className="space-y-1.5 bg-slate-900/60 p-3 rounded border border-white/5 flex flex-col justify-between">
              <div className="flex justify-between items-center text-slate-300">
                <span>Dynamic Kelly Sizing</span>
                <button
                  id="toggle-dynamic-kelly-btn"
                  onClick={() =>
                    setConfig((prev) => ({
                      ...prev,
                      dynamicKellySizing: !prev.dynamicKellySizing,
                    }))
                  }
                  className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                    config.dynamicKellySizing
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                      : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {config.dynamicKellySizing ? 'ENABLED' : 'DISABLED'}
                </button>
              </div>
              <div className="text-[10px] text-slate-500">
                Scales position sizes proportionally by ML conviction score (0.8x - 2.5x)
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
