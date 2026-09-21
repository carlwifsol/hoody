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
  HelpCircle,
  BookOpen,
} from 'lucide-react';
import { PortfolioState, WalletSecurityStatus } from '../types';
import { WalletSecurityModal } from './WalletSecurityModal';
import { soundEffects } from '../services/SoundEffectService';

export interface HeaderProps {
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
  onOpenTutorial?: () => void;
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
  onOpenTutorial,
}) => {
  const [internalWalletModalOpen, setInternalWalletModalOpen] = useState(false);
  const [isSoundEnabled, setIsSoundEnabled] = useState(soundEffects.getEnabled());
  const [soundVolume, setSoundVolume] = useState(soundEffects.getVolume());
  const [isAudioPanelOpen, setIsAudioPanelOpen] = useState(false);

  const isWalletModalOpen = externalIsWalletModalOpen !== undefined ? externalIsWalletModalOpen : internalWalletModalOpen;
  const handleOpenWalletModal = onOpenWalletSecurity || (() => setInternalWalletModalOpen(true));
  const handleCloseWalletModal = onCloseWalletSecurity || (() => setInternalWalletModalOpen(false));
  const totalEquity = portfolio.liquid_balance_sol + 0.1;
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

  const handleNavClick = (tabId: string) => {
    soundEffects.playUiClick();
    setActiveTab(tabId);
  };

  const isKeypairLoaded = walletSecurity?.isPrivateKeyLoaded || false;
  const botBalanceSol = walletSecurity?.balanceSol ?? portfolio.liquid_balance_sol;
  const reserveAdequacy = walletSecurity?.reserveAdequacy ?? (botBalanceSol >= 0.15 ? 'HEALTHY' : 'LOW');

  const navItems = [
    { id: 'cockpit', label: 'MicroScaler Max', icon: Activity, badge: 'SHADOW' },
  ];

  return (
    <header className="border-b border-white/10 bg-[#090d1a]/95 backdrop-blur sticky top-0 z-40">
      {/* Top Utility Bar */}
      <div className="px-4 py-1.5 bg-black/40 border-b border-white/5 flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5">
            <span className="inline-flex h-2 w-2 rounded-full bg-emerald-500"></span>
            <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[10px] font-bold tracking-wider text-emerald-300">
              SOLANA (PUMP/RAYDIUM)
            </span>
          </div>

          <span className="text-slate-600">|</span>

          <div
            onClick={handleOpenWalletModal}
            className="flex items-center gap-1.5 text-slate-300 hover:text-cyan-300 transition-colors cursor-pointer"
            title="Click to view Keypair Security Guard"
          >
            <Wallet className="w-3 h-3 text-cyan-400" />
            <span>Vault:</span>
            <span className="font-mono text-cyan-400 font-bold">
              {walletSecurity?.publicKeyMasked || `${portfolio.liquid_balance_sol.toFixed(2)} SOL`}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          {/* Interactive Guide / Tutorial Button */}
          {onOpenTutorial && (
            <button
              onClick={() => {
                soundEffects.playUiClick();
                onOpenTutorial();
              }}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-cyan-950/70 hover:bg-cyan-900 border border-cyan-500/50 text-cyan-300 text-xs font-bold transition-all shadow-[0_0_10px_rgba(0,240,255,0.15)] cursor-pointer"
              title="Start Interactive Walkthrough"
            >
              <HelpCircle className="w-3.5 h-3.5 text-cyan-400" />
              <span>Guide (?)</span>
            </button>
          )}

          {/* Bot Bridge Status */}
          <button
            onClick={() => {
              soundEffects.playUiClick();
              if (onOpenBridge) onOpenBridge();
            }}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs transition-colors cursor-pointer border ${
              bridgeConnected
                ? 'bg-emerald-950/80 text-emerald-300 border-emerald-500/40 hover:bg-emerald-900'
                : 'bg-rose-950/80 text-rose-300 border-rose-500/40 hover:bg-rose-900'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                bridgeConnected ? 'bg-emerald-400' : 'bg-rose-400'
              }`}
            />
            <span>Bot Bridge: {bridgeConnected ? 'ONLINE' : 'OFFLINE'}</span>
          </button>

          {/* Audio Chime Controls */}
          <button
            onClick={handleToggleSound}
            className={`flex items-center gap-1 px-2 py-1 rounded text-xs border transition-colors ${
              isSoundEnabled
                ? 'bg-cyan-950/80 text-cyan-300 border-cyan-500/40'
                : 'bg-slate-800 text-slate-400 border-slate-700'
            }`}
            title={isSoundEnabled ? 'Audio Chimes Enabled' : 'Audio Chimes Muted'}
          >
            {isSoundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
          </button>

          {/* Shadow / Live Mode Switch */}
          <button
            onClick={() => {
              soundEffects.playUiClick();
              onToggleShadowMode();
            }}
            className={`flex items-center gap-1.5 px-3 py-1 rounded text-xs font-bold transition-all cursor-pointer border ${
              portfolio.shadow_mode
                ? 'bg-cyan-950/80 text-cyan-300 border-cyan-500/40 shadow-[0_0_10px_rgba(0,240,255,0.2)]'
                : 'bg-rose-950/80 text-rose-300 border-rose-500/40'
            }`}
          >
            <Flame className="w-3.5 h-3.5" />
            <span>{portfolio.shadow_mode ? 'SHADOW MODE' : 'LIVE TRADING'}</span>
          </button>

          {/* Settings */}
          <button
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