import React from 'react';
import {
  Activity,
  Shield,
  Zap,
  TrendingUp,
  Cpu,
  Layers,
  FileText,
  Settings,
  Flame,
  Radio,
  Sliders,
  DollarSign,
  Lock,
  Unlock,
} from 'lucide-react';
import { PortfolioState } from '../types';

interface HeaderProps {
  portfolio: PortfolioState;
  activeTab: string;
  setActiveTab: (tab: string) => void;
  onToggleShadowMode: () => void;
  openPositionsCount: number;
  onOpenConfig: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  portfolio,
  activeTab,
  setActiveTab,
  onToggleShadowMode,
  openPositionsCount,
  onOpenConfig,
}) => {
  const totalEquity = portfolio.liquid_balance_sol + 0.1; // active positions footprint
  const equityUsd = totalEquity * portfolio.sol_price_usd;

  const navItems = [
    { id: 'cockpit', label: 'Live Cockpit', icon: Activity, badge: 'LIVE' },
    { id: 'positions', label: 'Positions & TP Ladder', icon: TrendingUp, count: openPositionsCount },
    { id: 'ml_ranker', label: 'ML Alpha Model', icon: Cpu, badge: 'RF-8F' },
    { id: 'gates', label: 'Admission Gates', icon: Shield },
    { id: 'milestones', label: 'Milestone Roadmap', icon: Layers, badge: 'Phase 3' },
    { id: 'ledger', label: 'Execution Ledger', icon: FileText },
  ];

  return (
    <header className="border-b border-white/10 bg-[#090d1a]/95 backdrop-blur sticky top-0 z-40">
      {/* Top Banner / Ticker */}
      <div className="px-4 py-2 border-b border-white/5 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-4 text-slate-400">
          <div className="flex items-center gap-2">
            <span className="relative flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
            </span>
            <span className="font-semibold text-emerald-400 tracking-wider">SOLANA MAINNET</span>
            <span className="text-slate-500 font-mono">slot #439,198,241</span>
          </div>

          <div className="hidden sm:flex items-center gap-1.5 text-slate-400 border-l border-white/10 pl-4">
            <Radio className="w-3.5 h-3.5 text-cyan-400 animate-pulse" />
            <span>PumpSwap / Raydium Stream: <strong className="text-slate-200">2.0s Active</strong></span>
          </div>

          <div className="hidden md:flex items-center gap-1.5 text-slate-400 border-l border-white/10 pl-4">
            <Zap className="w-3.5 h-3.5 text-yellow-400" />
            <span>RPC Latency: <strong className="text-slate-200">38ms</strong></span>
          </div>
        </div>

        {/* Shadow Mode vs Live toggle */}
        <div className="flex items-center gap-3">
          <button
            id="toggle-shadow-mode-btn"
            onClick={onToggleShadowMode}
            className={`flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold tracking-wide border transition-all ${
              portfolio.shadow_mode
                ? 'bg-cyan-500/10 text-cyan-300 border-cyan-500/40 hover:bg-cyan-500/20'
                : 'bg-amber-500/20 text-amber-300 border-amber-500/50 hover:bg-amber-500/30 animate-pulse'
            }`}
          >
            {portfolio.shadow_mode ? (
              <>
                <Shield className="w-3.5 h-3.5 text-cyan-400" />
                <span>SHADOW / PAPER MODE</span>
              </>
            ) : (
              <>
                <Flame className="w-3.5 h-3.5 text-amber-400" />
                <span>LIVE ORDERS ROUTED</span>
              </>
            )}
          </button>

          <button
            id="open-config-btn"
            onClick={onOpenConfig}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-slate-800/80 hover:bg-slate-700 text-slate-300 border border-slate-700 text-xs transition-colors"
          >
            <Settings className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Settings</span>
          </button>
        </div>
      </div>

      {/* Main Bar */}
      <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-4">
        {/* Brand identity */}
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-cyan-500 to-blue-600 p-0.5 shadow-[0_0_15px_rgba(0,240,255,0.3)] flex items-center justify-center">
            <div className="w-full h-full bg-[#070a13] rounded-[7px] flex items-center justify-center">
              <Zap className="w-5 h-5 text-cyan-400" />
            </div>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-extrabold tracking-widest text-base text-white font-mono">
                H00DY <span className="text-cyan-400">ALPHA</span>
              </span>
              <span className="text-[10px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded bg-cyan-950 text-cyan-300 border border-cyan-800">
                v2.4 Sniper
              </span>
            </div>
            <p className="text-[11px] text-slate-400 font-sans">Deterministic Gates & ML 2x Forward Predictor</p>
          </div>
        </div>

        {/* Portfolio Quick Stats */}
        <div className="flex items-center gap-4 sm:gap-6 bg-slate-900/90 border border-white/10 px-4 py-2 rounded-lg">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">Liquid Balance</div>
            <div className="font-mono font-bold text-sm text-cyan-300 flex items-center gap-1">
              <span>{portfolio.liquid_balance_sol.toFixed(3)} SOL</span>
              <span className="text-[10px] text-slate-400 font-normal">
                (${ (portfolio.liquid_balance_sol * portfolio.sol_price_usd).toFixed(0) })
              </span>
            </div>
          </div>

          <div className="border-l border-white/10 pl-4 sm:pl-6">
            <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">Realized PnL</div>
            <div
              className={`font-mono font-bold text-sm ${
                portfolio.realized_pnl_sol >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {portfolio.realized_pnl_sol >= 0 ? '+' : ''}
              {portfolio.realized_pnl_sol.toFixed(4)} SOL
            </div>
          </div>

          <div className="hidden lg:block border-l border-white/10 pl-6">
            <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">SOL Price</div>
            <div className="font-mono font-bold text-sm text-slate-200">
              ${portfolio.sol_price_usd.toFixed(2)}
            </div>
          </div>

          <div className="hidden sm:block border-l border-white/10 pl-4 sm:pl-6">
            <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">Closed Trades</div>
            <div className="font-mono font-bold text-sm text-slate-200">
              {portfolio.closed_trade_count} <span className="text-[10px] text-emerald-400 font-normal">(75% win)</span>
            </div>
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="px-4 flex overflow-x-auto no-scrollbar gap-1 border-t border-white/5 pt-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              id={`tab-${item.id}`}
              onClick={() => setActiveTab(item.id)}
              className={`flex items-center gap-2 px-3.5 py-2.5 text-xs font-semibold border-b-2 transition-all whitespace-nowrap ${
                isActive
                  ? 'border-cyan-400 text-cyan-300 bg-cyan-950/40 shadow-[inset_0_-2px_6px_rgba(0,240,255,0.2)]'
                  : 'border-transparent text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
              }`}
            >
              <Icon className={`w-4 h-4 ${isActive ? 'text-cyan-400' : 'text-slate-400'}`} />
              <span>{item.label}</span>
              {item.count !== undefined && (
                <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                  {item.count}
                </span>
              )}
              {item.badge && (
                <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-slate-800 text-slate-300 border border-slate-700">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </header>
  );
};
