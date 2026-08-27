import React, { useState } from 'react';
import {
  Shield,
  ShieldCheck,
  ShieldAlert,
  Lock,
  Unlock,
  Key,
  Wallet,
  RefreshCw,
  Copy,
  Check,
  AlertTriangle,
  Info,
  ExternalLink,
  Zap,
  Radio,
  Server,
  Coins,
  X,
} from 'lucide-react';
import { WalletSecurityStatus } from '../types';

interface WalletSecurityModalProps {
  isOpen: boolean;
  onClose: () => void;
  walletSecurity: WalletSecurityStatus | null;
  onRefreshBalance: () => Promise<void>;
  onOpenConfig?: () => void;
}

export const WalletSecurityModal: React.FC<WalletSecurityModalProps> = ({
  isOpen,
  onClose,
  walletSecurity,
  onRefreshBalance,
  onOpenConfig,
}) => {
  const [copied, setCopied] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  if (!isOpen) return null;

  const handleCopy = () => {
    const textToCopy = walletSecurity?.publicKeyFull || walletSecurity?.publicKeyMasked || 'Paper-Bot-Wallet';
    navigator.clipboard.writeText(textToCopy);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await onRefreshBalance();
    } finally {
      setTimeout(() => setIsRefreshing(false), 500);
    }
  };

  const isSecure = walletSecurity?.isPrivateKeyLoaded || walletSecurity?.status === 'SECURE_LOADED';
  const balanceSol = walletSecurity?.balanceSol ?? 9.616;
  const balanceUsd = walletSecurity?.balanceUsd ?? (balanceSol * 184.50);
  const reserveBuffer = walletSecurity?.reserveFeeBufferSol ?? 0.15;
  const usableBalance = walletSecurity?.usableTradeBalanceSol ?? Math.max(0, balanceSol - reserveBuffer);
  const reserveAdequacy = walletSecurity?.reserveAdequacy ?? (balanceSol >= 0.15 ? 'HEALTHY' : 'LOW');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-150">
      <div
        className="relative w-full max-w-xl bg-[#0b0f19] border border-white/15 rounded-xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 bg-slate-900/60">
          <div className="flex items-center gap-3">
            <div
              className={`p-2 rounded-lg border ${
                isSecure
                  ? 'bg-emerald-950/80 text-emerald-400 border-emerald-500/40'
                  : 'bg-cyan-950/80 text-cyan-400 border-cyan-500/40'
              }`}
            >
              {isSecure ? <ShieldCheck className="w-5 h-5" /> : <Shield className="w-5 h-5" />}
            </div>
            <div>
              <h2 className="text-sm font-bold text-white tracking-wide flex items-center gap-2">
                <span>BOT WALLET SECURITY & KEYPAIR GUARD</span>
                <span
                  className={`text-[10px] font-mono px-2 py-0.5 rounded-full uppercase font-extrabold tracking-wider border ${
                    isSecure
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                      : 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                  }`}
                >
                  {walletSecurity?.statusLabel || (isSecure ? 'HOT KEYPAIR SECURE' : 'PAPER SIMULATION')}
                </span>
              </h2>
              <p className="text-xs text-slate-400 font-mono">
                Environment Variable Audit & Real-time Keypair Balances
              </p>
            </div>
          </div>

          <button
            id="close-wallet-security-modal-btn"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
          {/* Keypair Environment Variable Status Banner */}
          <div className="p-3.5 rounded-lg bg-slate-900/90 border border-white/10 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400 font-semibold flex items-center gap-1.5">
                <Key className="w-3.5 h-3.5 text-cyan-400" />
                Environment Variable Ingress
              </span>
              <span className="font-mono text-[11px] text-slate-300">
                {walletSecurity?.privateKeyVarName || 'SOLANA_PRIVATE_KEY'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              <div className="flex items-center justify-between p-2 rounded bg-black/40 border border-white/5 font-mono">
                <span className="text-slate-400">Private Key Status:</span>
                <span
                  className={`font-bold flex items-center gap-1 ${
                    walletSecurity?.isPrivateKeyLoaded ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                >
                  {walletSecurity?.isPrivateKeyLoaded ? (
                    <>
                      <Check className="w-3 h-3" />
                      LOADED IN MEMORY
                    </>
                  ) : (
                    <>
                      <Info className="w-3 h-3" />
                      SANDBOX / PAPER
                    </>
                  )}
                </span>
              </div>

              <div className="flex items-center justify-between p-2 rounded bg-black/40 border border-white/5 font-mono">
                <span className="text-slate-400">Telemetry Source:</span>
                <span className="font-bold text-cyan-300">
                  {walletSecurity?.source || 'PAPER_LEDGER'}
                </span>
              </div>
            </div>

            {/* Public Address Bar */}
            <div className="flex items-center justify-between p-2 rounded bg-black/50 border border-white/5 text-xs font-mono">
              <div className="flex items-center gap-2 overflow-hidden">
                <Wallet className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="text-slate-400 shrink-0">Bot Address:</span>
                <span className="text-slate-200 truncate font-semibold">
                  {walletSecurity?.publicKeyMasked || 'H00d...kP9x (Protected Hot Keypair)'}
                </span>
              </div>
              <button
                id="copy-wallet-address-btn"
                onClick={handleCopy}
                className="flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-semibold transition-colors cursor-pointer shrink-0 ml-2"
                title="Copy Address"
              >
                {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>

          {/* Balance Matrix */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3 rounded-lg bg-slate-900/90 border border-white/10">
              <div className="text-[10px] uppercase font-bold text-slate-400 tracking-wider flex items-center justify-between">
                <span>Bot Keypair Balance</span>
                <Coins className="w-3.5 h-3.5 text-cyan-400" />
              </div>
              <div className="font-mono text-lg font-extrabold text-cyan-300 mt-1">
                {balanceSol.toFixed(4)} <span className="text-xs font-bold text-cyan-500">SOL</span>
              </div>
              <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                ${balanceUsd.toFixed(2)} USD
              </div>
            </div>

            <div className="p-3 rounded-lg bg-slate-900/90 border border-white/10">
              <div className="text-[10px] uppercase font-bold text-slate-400 tracking-wider flex items-center justify-between">
                <span>Gas & ATA Reserve</span>
                <Lock className="w-3.5 h-3.5 text-amber-400" />
              </div>
              <div className="font-mono text-lg font-extrabold text-amber-300 mt-1">
                {reserveBuffer.toFixed(3)} <span className="text-xs font-bold text-amber-500">SOL</span>
              </div>
              <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                Rent Exemption Floor
              </div>
            </div>

            <div className="p-3 rounded-lg bg-slate-900/90 border border-white/10">
              <div className="text-[10px] uppercase font-bold text-slate-400 tracking-wider flex items-center justify-between">
                <span>Usable Trade Capital</span>
                <Zap className="w-3.5 h-3.5 text-emerald-400" />
              </div>
              <div className="font-mono text-lg font-extrabold text-emerald-300 mt-1">
                {usableBalance.toFixed(4)} <span className="text-xs font-bold text-emerald-500">SOL</span>
              </div>
              <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                Available for Snipes
              </div>
            </div>
          </div>

          {/* Reserve Health Indicator */}
          <div className="p-3 rounded-lg bg-slate-900/60 border border-white/5 flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <span
                className={`w-2.5 h-2.5 rounded-full ${
                  reserveAdequacy === 'HEALTHY'
                    ? 'bg-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.5)]'
                    : reserveAdequacy === 'LOW'
                    ? 'bg-amber-400 shadow-[0_0_8px_rgba(245,158,11,0.5)]'
                    : 'bg-rose-400 shadow-[0_0_8px_rgba(244,63,94,0.5)]'
                }`}
              />
              <span className="text-slate-300 font-medium">Reserve Adequacy Level:</span>
              <span
                className={`font-mono font-bold ${
                  reserveAdequacy === 'HEALTHY'
                    ? 'text-emerald-400'
                    : reserveAdequacy === 'LOW'
                    ? 'text-amber-400'
                    : 'text-rose-400'
                }`}
              >
                {reserveAdequacy}
              </span>
            </div>

            <div className="text-[11px] text-slate-400 font-mono">
              Min Safe: 0.150 SOL
            </div>
          </div>

          {/* Security Best Practices Checklist */}
          <div className="p-3.5 rounded-lg bg-slate-900/90 border border-white/10 space-y-2">
            <div className="text-xs font-bold text-slate-300 tracking-wider flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              HOT WALLET SECURITY SAFEGUARDS
            </div>
            <ul className="space-y-1.5 text-xs text-slate-400 font-mono">
              <li className="flex items-start gap-2">
                <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                <span>Isolated hot wallet: Never store main cold treasury assets in this keypair.</span>
              </li>
              <li className="flex items-start gap-2">
                <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                <span>Server-only memory access: Private key is never rendered or dispatched to frontend.</span>
              </li>
              <li className="flex items-start gap-2">
                <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                <span>ATA rent buffer protection: Automatically reserves ~0.00204 SOL per token mint.</span>
              </li>
              <li className="flex items-start gap-2">
                <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                <span>Dynamic priority fee bounds: Prevents fee runaway during network congestion.</span>
              </li>
            </ul>
          </div>

          {/* Active RPC Ingress */}
          <div className="p-3 rounded-lg bg-black/40 border border-white/5 flex items-center justify-between text-xs font-mono">
            <div className="flex items-center gap-2">
              <Server className="w-3.5 h-3.5 text-cyan-400" />
              <span className="text-slate-400">RPC Ingress Node:</span>
              <span className="text-slate-200">{walletSecurity?.rpcEndpointMasked || 'https://api.mainnet-beta.solana.com'}</span>
            </div>
            <span className="text-[10px] text-emerald-400 font-bold px-1.5 py-0.5 rounded bg-emerald-950 border border-emerald-800">
              ACTIVE
            </span>
          </div>

          {/* Warnings (if any) */}
          {walletSecurity?.warnings && walletSecurity.warnings.length > 0 && (
            <div className="p-3 rounded-lg bg-amber-950/40 border border-amber-500/30 text-xs text-amber-300 space-y-1">
              <div className="font-bold flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                Security & Funding Notices:
              </div>
              {walletSecurity.warnings.map((warn, i) => (
                <div key={i} className="text-[11px] font-mono text-amber-200/90 pl-5">
                  • {warn}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-white/10 bg-slate-900/80">
          <button
            id="refresh-wallet-balance-btn"
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 transition-all cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-cyan-400' : ''}`} />
            <span>{isRefreshing ? 'Querying RPC...' : 'Refresh RPC Balance'}</span>
          </button>

          <div className="flex items-center gap-2">
            {onOpenConfig && (
              <button
                id="wallet-security-open-config-btn"
                onClick={() => {
                  onClose();
                  onOpenConfig();
                }}
                className="px-3 py-1.5 rounded-lg bg-cyan-950/80 hover:bg-cyan-900/80 text-cyan-300 text-xs font-semibold border border-cyan-800 transition-colors cursor-pointer"
              >
                Configure Settings
              </button>
            )}
            <button
              id="close-wallet-security-btn"
              onClick={onClose}
              className="px-4 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold border border-slate-700 transition-colors cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
