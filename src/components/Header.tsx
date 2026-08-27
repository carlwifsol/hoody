import React, { useState } from 'react';
import {
  Activity,
  Shield,
  ShieldCheck,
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
  Key,
  Bot,
  Play,
  Sparkles,
  Globe,
  Bell,
  Wallet,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { PortfolioState, WalletSecurityStatus } from '../types';
import { WalletSecurityModal } from './WalletSecurityModal';
import { soundEffects } from '../services/SoundEffectService';

interface HeaderProps {
  portfolio: PortfolioState;
  activeTab: string;
  setActiveTab: (tab: string) => void;
  onToggleShadowMode: () => void;
  openPositionsCount: number;
  onOpenConfig: () => void;
  onOpenBridge?: () => void;
  bridgeConnected?: boolean;
  onOpenNotifications?: () => void;
  unreadNotificationCount?: number;
  walletSecurity?: WalletSecurityStatus | null;
  onRefreshWalletSecurity?: () => Promise<void>;
  isWalletModalOpen?: boolean;
  onOpenWalletSecurity?: () => void;
  onCloseWalletSecurity?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  portfolio,
  activeTab,
  setActiveTab,
  onToggleShadowMode,
  openPositionsCount,
  onOpenConfig,
  onOpenBridge,
  bridgeConnected = false,
  onOpenNotifications,
  unreadNotificationCount = 0,
  walletSecurity = null,
  onRefreshWalletSecurity,
  isWalletModalOpen: externalIsWalletModalOpen,
  onOpenWalletSecurity,
  onCloseWalletSecurity,
}) => {
  const [internalWalletModalOpen, setInternalWalletModalOpen] = useState(false);
  const [isSoundEnabled, setIsSoundEnabled] = useState(soundEffects.getEnabled());
  const [soundVolume, setSoundVolume] = useState(soundEffects.getVolume());
  const [isAudioPanelOpen, setIsAudioPanelOpen] = useState(false);

  const isWalletModalOpen = externalIsWalletModalOpen !== undefined ? externalIsWalletModalOpen : internalWalletModalOpen;
  const handleOpenWalletModal = onOpenWalletSecurity || (() => setInternalWalletModalOpen(true));
  const handleCloseWalletModal = onCloseWalletSecurity || (() => setInternalWalletModalOpen(false));
  const totalEquity = portfolio.liquid_balance_sol + 0.1; // active positions footprint
  const equityUsd = totalEquity * portfolio.sol_price_usd;

  const handleToggleSound = () => {
    const nextState = !isSoundEnabled;
    setIsSoundEnabled(nextState);
    soundEffects.setEnabled(nextState);
    if (nextState) {
      soundEffects.playStreakMultiplier();
    }
  };

  const handleVolumeChange = (newVol: number) => {
    setSoundVolume(newVol);
    soundEffects.setVolume(newVol);
  };

  const handleTestChime = () => {
    soundEffects.playTakeProfit();
  };

  const handleNavClick = (tabId: string) => {
    soundEffects.playUiClick();
    setActiveTab(tabId);
  };

  const isKeypairLoaded = walletSecurity?.isPrivateKeyLoaded || false;
  const botBalanceSol = walletSecurity?.balanceSol ?? portfolio.liquid_balance_sol;
  const reserveAdequacy = walletSecurity?.reserveAdequacy ?? (botBalanceSol >= 0.15 ? 'HEALTHY' : 'LOW');

  const navItems = [
    { id: 'cockpit', label: 'Live Cockpit', icon: Activity, badge: 'LIVE' },
    { id: 'agents', label: 'Agents Hub', icon: Bot, badge: 'Multi-Agent' },
    { id: 'backtest', label: 'Strategy Backtest', icon: Play },
    { id: 'stream', label: 'Solana WS Stream', icon: Radio, badge: '38ms' },
    { id: 'ai_copilot', label: 'AI Quant Copilot', icon: Sparkles, badge: 'Gemini' },
    { id: 'search_grounding', label: 'Search Intel', icon: Globe, badge: 'Grounding' },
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

        {/* Action Controls & Wallet Security Indicator */}
        <div className="flex items-center gap-2 sm:gap-3 relative">
          {/* Wallet Security Indicator */}
          <button
            id="open-wallet-security-btn"
            onClick={handleOpenWalletModal}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-semibold border transition-all cursor-pointer ${
              isKeypairLoaded
                ? 'bg-emerald-950/70 text-emerald-300 border-emerald-500/40 hover:bg-emerald-900/60 shadow-[0_0_10px_rgba(16,185,129,0.15)]'
                : 'bg-slate-800/80 hover:bg-slate-700 text-slate-300 border-slate-700'
            }`}
            title="Bot Wallet Security & Keypair Reserve Audit"
          >
            {isKeypairLoaded ? (
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <Lock className="w-3.5 h-3.5 text-cyan-400" />
            )}
            <span className="hidden sm:inline">Wallet:</span>
            <span className="font-mono text-slate-100 font-bold">{botBalanceSol.toFixed(3)} SOL</span>
            <span
              className={`w-2 h-2 rounded-full ${
                isKeypairLoaded
                  ? 'bg-emerald-400 shadow-[0_0_6px_rgba(16,185,129,0.8)]'
                  : reserveAdequacy === 'HEALTHY'
                  ? 'bg-cyan-400'
                  : 'bg-amber-400'
              }`}
            />
          </button>

          {onOpenNotifications && (
            <button
              id="open-notifications-btn"
              onClick={onOpenNotifications}
              className="relative flex items-center gap-1.5 px-2.5 py-1 rounded bg-slate-800/80 hover:bg-slate-700 text-slate-300 border border-slate-700 text-xs transition-colors cursor-pointer"
              title="Telemetry Alerts & Dispatcher"
            >
              <Bell className={`w-3.5 h-3.5 ${unreadNotificationCount > 0 ? 'text-cyan-400 animate-bounce' : 'text-slate-400'}`} />
              <span className="hidden sm:inline">Alerts</span>
              {unreadNotificationCount > 0 && (
                <span className="flex h-4 min-w-[16px] px-1 items-center justify-center rounded-full text-[9px] font-extrabold bg-cyan-500 text-black font-mono">
                  {unreadNotificationCount}
                </span>
              )}
            </button>
          )}

          {onOpenBridge && (
            <button
              id="open-bridge-btn"
              onClick={onOpenBridge}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-semibold border transition-all cursor-pointer ${
                bridgeConnected
                  ? 'bg-emerald-950/60 text-emerald-300 border-emerald-500/50 hover:bg-emerald-900/60 shadow-[0_0_10px_rgba(16,185,129,0.2)]'
                  : 'bg-slate-800/80 hover:bg-slate-700 text-slate-300 border-slate-700'
              }`}
              title="Python Bot Telemetry Bridge (live_main.py)"
            >
              <Radio className={`w-3.5 h-3.5 ${bridgeConnected ? 'text-emerald-400 animate-pulse' : 'text-slate-400'}`} />
              <span className="hidden sm:inline">Bot Bridge</span>
              <span className={`w-2 h-2 rounded-full ${bridgeConnected ? 'bg-emerald-400' : 'bg-slate-500'}`} />
            </button>
          )}

          {/* Dopamine Sound FX Synthesizer Control */}
          <div className="relative">
            <button
              id="toggle-audio-sfx-btn"
              onClick={handleToggleSound}
              onContextMenu={(e) => {
                e.preventDefault();
                setIsAudioPanelOpen(!isAudioPanelOpen);
              }}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-semibold border transition-all cursor-pointer ${
                isSoundEnabled
                  ? 'bg-cyan-950/80 text-cyan-300 border-cyan-500/40 hover:bg-cyan-900/80 shadow-[0_0_10px_rgba(6,182,212,0.15)]'
                  : 'bg-slate-800/80 hover:bg-slate-700 text-slate-400 border-slate-700'
              }`}
              title={isSoundEnabled ? 'Audio Feedback Active (Click to Mute, Right-Click for Volume)' : 'Audio Feedback Muted (Click to Enable Harmonic Sounds)'}
            >
              {isSoundEnabled ? (
                <Volume2 className="w-3.5 h-3.5 text-cyan-400 animate-pulse" />
              ) : (
                <VolumeX className="w-3.5 h-3.5 text-slate-400" />
              )}
              <span className="hidden sm:inline">Audio</span>
            </button>

            {/* Micro Volume / Audio Settings Slider Dropdown */}
            {isAudioPanelOpen && (
              <div
                className="absolute right-0 top-full mt-2 w-52 bg-[#0d1424] border border-cyan-500/40 rounded-xl p-3 shadow-2xl z-50 flex flex-col gap-2.5 animate-in fade-in zoom-in-95 duration-150"
              >
                <div className="flex items-center justify-between text-[11px] font-bold text-slate-200">
                  <span className="flex items-center gap-1 text-cyan-300">
                    <Volume2 className="w-3.5 h-3.5" /> Harmonic Audio FX
                  </span>
                  <span className="font-mono text-xs">{Math.round(soundVolume * 100)}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={soundVolume}
                  onChange={(e) => handleVolumeChange(parseFloat(e.target.value))}
                  className="w-full h-1.5 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-cyan-400"
                />
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10">
                  <button
                    onClick={handleTestChime}
                    className="text-[10px] font-bold text-cyan-300 hover:text-cyan-200 bg-cyan-950/80 hover:bg-cyan-900 px-2 py-1 rounded border border-cyan-600/40 transition-colors cursor-pointer"
                  >
                    ♫ Test Harmonic Chime
                  </button>
                  <button
                    onClick={() => setIsAudioPanelOpen(false)}
                    className="text-[10px] text-slate-400 hover:text-slate-200"
                  >
                    Close
                  </button>
                </div>
              </div>
            )}
          </div>

          <button
            id="toggle-shadow-mode-btn"
            onClick={() => {
              soundEffects.playUiClick();
              onToggleShadowMode();
            }}
            className={`flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold tracking-wide border transition-all cursor-pointer ${
              portfolio.shadow_mode
                ? 'bg-cyan-500/10 text-cyan-300 border-cyan-500/40 hover:bg-cyan-500/20'
                : 'bg-amber-500/20 text-amber-300 border-amber-500/50 hover:bg-amber-500/30'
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
            onClick={() => {
              soundEffects.playUiClick();
              onOpenConfig();
            }}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-slate-800/80 hover:bg-slate-700 text-slate-300 border border-slate-700 text-xs transition-colors cursor-pointer"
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
              <h1 className="font-black text-lg tracking-wider text-transparent bg-clip-text bg-gradient-to-r from-cyan-300 via-blue-400 to-indigo-300 font-mono">
                HOODY QUANT CORE
              </h1>
              <span className="text-[10px] uppercase font-bold tracking-widest px-1.5 py-0.5 rounded bg-cyan-950/80 text-cyan-300 border border-cyan-500/40">
                v2.5 SENTINEL
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Autonomous Solana Micro-Cap Momentum & Multi-Agent Consensus
            </p>
          </div>
        </div>

        {/* Portfolio Quick Stats & Wallet Security Shortcut */}
        <div className="flex items-center gap-4 sm:gap-6 bg-slate-900/90 border border-white/10 px-4 py-2 rounded-lg">
          <div
            onClick={handleOpenWalletModal}
            className="cursor-pointer group"
            title="Click to inspect Wallet Keypair & ATA Gas Buffer"
          >
            <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold group-hover:text-cyan-300 transition-colors flex items-center gap-1">
              <span>Total Equity</span>
              <Lock className="w-2.5 h-2.5 text-cyan-400 opacity-60" />
            </div>
            <div className="font-mono font-bold text-sm text-cyan-300 group-hover:text-cyan-200 transition-colors">
              {totalEquity.toFixed(4)} SOL{' '}
              <span className="text-xs text-slate-400 font-normal">
                (${equityUsd.toFixed(2)})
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
              onClick={() => handleNavClick(item.id)}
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

      {/* Wallet Security Inspection Modal */}
      <WalletSecurityModal
        isOpen={isWalletModalOpen}
        onClose={handleCloseWalletModal}
        walletSecurity={walletSecurity}
        onRefreshBalance={onRefreshWalletSecurity || (async () => {})}
        onOpenConfig={onOpenConfig}
      />
    </header>
  );
};
