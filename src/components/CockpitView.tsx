import React, { useState, useEffect } from 'react';
import {
  TrendingUp,
  Activity,
  Zap,
  Shield,
  ExternalLink,
  Copy,
  Check,
  ArrowUpRight,
  ArrowDownRight,
  Flame,
  Clock,
  DollarSign,
  BarChart3,
  Cpu,
  Layers,
  Sparkles,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ReferenceLine,
} from 'recharts';
import { Position, PositionTelemetry, AdmissionGatesConfig } from '../types';
import { calculateAlphaProbability } from '../utils/mlPredictor';
import { evaluateAdmissionGates } from '../utils/gateEvaluator';

interface CockpitViewProps {
  positions: Position[];
  selectedTokenMint: string;
  onSelectToken: (mint: string) => void;
  gatesConfig: AdmissionGatesConfig;
  onQuickTrade: (mint: string, action: 'BUY' | 'SELL', sizeSol: number) => void;
}

export const CockpitView: React.FC<CockpitViewProps> = ({
  positions,
  selectedTokenMint,
  onSelectToken,
  gatesConfig,
  onQuickTrade,
}) => {
  const [copied, setCopied] = useState(false);
  const [activeTimeframe, setActiveTimeframe] = useState<'30s' | '1m' | '5m'>('30s');
  const [livePriceMultiplier, setLivePriceMultiplier] = useState(1.0);

  const selectedPosition =
    positions.find((p) => p.token_mint === selectedTokenMint) || positions[0];
  const telemetry = selectedPosition?.entry_telemetry;

  // Simulate real-time price tick fluctuations around current price
  useEffect(() => {
    const interval = setInterval(() => {
      const delta = (Math.random() - 0.48) * 0.015;
      setLivePriceMultiplier((prev) => Math.max(0.7, Math.min(4.5, prev + delta)));
    }, 2000);
    return () => clearInterval(interval);
  }, [selectedTokenMint]);

  const currentPrice = selectedPosition.current_price * livePriceMultiplier;
  const pnlPct = ((currentPrice - selectedPosition.entry_price) / selectedPosition.entry_price) * 100;
  const mlEvaluation = calculateAlphaProbability(telemetry || {});
  const gateEvaluation = evaluateAdmissionGates(telemetry || {}, gatesConfig);

  // Generate chart data points representing the post-graduation 32-second price run
  const chartData = React.useMemo(() => {
    const base = selectedPosition.entry_price;
    const points = [];
    const count = 30;
    let price = base * 0.85;

    for (let i = 0; i < count; i++) {
      const progress = i / count;
      const noise = (Math.sin(i * 0.8) + (Math.random() - 0.4) * 0.3) * 0.1;
      if (i < 10) {
        price = base * (0.85 + progress * 0.15 + noise);
      } else {
        price = base * (1.0 + (progress - 0.33) * (livePriceMultiplier * 1.5 - 1.0) + noise);
      }
      points.push({
        time: `T+${i * 2}s`,
        price: price * 1e6, // Scale in micro-units for readability
        volume: Math.floor(Math.random() * 25 + 5),
      });
    }
    return points;
  }, [selectedPosition, livePriceMultiplier]);

  const target2x = selectedPosition.entry_price * 2.0 * 1e6;
  const target5x = selectedPosition.entry_price * 5.0 * 1e6;
  const entryLevel = selectedPosition.entry_price * 1e6;

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-4">
      {/* Active Token Strip */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 shrink-0 px-1">
          Active Watchlist:
        </span>
        {positions.map((pos) => {
          const isSelected = pos.token_mint === selectedPosition.token_mint;
          const shortMint = `${pos.token_mint.slice(0, 5)}...${pos.token_mint.slice(-4)}`;
          const posPnl = pos.unrealized_pnl;

          return (
            <button
              key={pos.token_mint}
              id={`select-token-${pos.token_mint.slice(0, 6)}`}
              onClick={() => {
                onSelectToken(pos.token_mint);
                setLivePriceMultiplier(1.0);
              }}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-mono transition-all shrink-0 ${
                isSelected
                  ? 'bg-cyan-950/80 border-cyan-400 text-cyan-200 shadow-[0_0_12px_rgba(0,240,255,0.25)]'
                  : 'bg-slate-900/60 border-white/5 text-slate-400 hover:text-slate-200 hover:bg-slate-800'
              }`}
            >
              <div
                className={`w-2 h-2 rounded-full ${
                  isSelected ? 'bg-cyan-400 animate-ping' : 'bg-slate-500'
                }`}
              />
              <span className="font-bold text-white">{shortMint}</span>
              <span
                className={`text-[10px] font-bold ${
                  posPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {posPnl >= 0 ? '+' : ''}
                {posPnl.toFixed(1)}%
              </span>
            </button>
          );
        })}
      </div>

      {/* Main Grid: Chart + Live Stats */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Left 2 Cols: High-Fidelity Chart & Trading Tape */}
        <div className="lg:col-span-2 space-y-4">
          <div className="bg-[#0b1021] border border-white/10 rounded-xl p-4 shadow-xl relative overflow-hidden">
            {/* Laser header / decorative line */}
            <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-cyan-400 to-transparent opacity-80" />

            {/* Chart Header Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <div className="flex items-center gap-2.5">
                  <h2 className="text-lg font-bold font-mono text-white flex items-center gap-2">
                    <span>{selectedPosition.token_mint.slice(0, 8)}...pump</span>
                    <button
                      onClick={() => handleCopy(selectedPosition.token_mint)}
                      className="text-slate-400 hover:text-cyan-400 transition-colors p-1"
                      title="Copy Mint Address"
                    >
                      {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </h2>
                  <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/40">
                    SCORE {selectedPosition.entry_score}
                  </span>
                  {telemetry?.candidate_setup && (
                    <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-purple-500/20 text-purple-300 border border-purple-500/40">
                      {telemetry.candidate_setup}
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-400 mt-1 flex items-center gap-3">
                  <span>Pool: <strong className="text-slate-300">{telemetry?.pool.slice(0, 6)}...</strong></span>
                  <span>Entry: <strong className="text-slate-300">${(selectedPosition.entry_price * 1e6).toFixed(4)} μSOL</strong></span>
                  <a
                    href={telemetry?.dexscreener_pair_url || `https://dexscreener.com/solana/${selectedPosition.token_mint}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-cyan-400 hover:underline flex items-center gap-1"
                  >
                    DexScreener <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>

              {/* Price & PnL Big Metric */}
              <div className="text-right">
                <div className="text-xs uppercase tracking-wider text-slate-400">Current Price (Replay)</div>
                <div className="text-xl font-extrabold font-mono text-white flex items-center justify-end gap-2">
                  <span>${(currentPrice * 1e6).toFixed(4)} μSOL</span>
                  <span
                    className={`text-sm px-2 py-0.5 rounded font-bold ${
                      pnlPct >= 0
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                        : 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                    }`}
                  >
                    {pnlPct >= 0 ? '+' : ''}
                    {pnlPct.toFixed(1)}%
                  </span>
                </div>
              </div>
            </div>

            {/* Interactive Timeline Chart */}
            <div className="h-[280px] w-full pt-2">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="priceGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#00f0ff" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="#00f0ff" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
                  <XAxis dataKey="time" stroke="#475569" tick={{ fill: '#94a3b8', fontSize: 10 }} />
                  <YAxis
                    stroke="#475569"
                    domain={['auto', 'auto']}
                    tick={{ fill: '#94a3b8', fontSize: 10 }}
                    tickFormatter={(v) => `${v.toFixed(2)}μ`}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#070a13',
                      borderColor: 'rgba(0,240,255,0.3)',
                      borderRadius: '8px',
                      color: '#fff',
                      fontFamily: 'monospace',
                      fontSize: '12px',
                    }}
                    formatter={(value: any) => [`${Number(value).toFixed(4)} μSOL`, 'Price']}
                  />
                  {/* Target Reference Lines */}
                  <ReferenceLine y={entryLevel} stroke="#94a3b8" strokeDasharray="3 3" label={{ value: 'Entry', fill: '#94a3b8', fontSize: 10 }} />
                  <ReferenceLine y={target2x} stroke="#10b981" strokeDasharray="4 4" label={{ value: 'TP 2.0x (50%)', fill: '#10b981', fontSize: 10 }} />
                  <ReferenceLine y={target5x} stroke="#00f0ff" strokeDasharray="4 4" label={{ value: 'TP 5.0x (30%)', fill: '#00f0ff', fontSize: 10 }} />
                  <Area
                    type="monotone"
                    dataKey="price"
                    stroke="#00f0ff"
                    strokeWidth={2.5}
                    fillOpacity={1}
                    fill="url(#priceGradient)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>

            {/* Quick Action Bar for Order Manager */}
            <div className="mt-3 pt-3 border-t border-white/5 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-slate-400">
                <span>Rungs Status:</span>
                <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-200 font-mono">
                  R1 (2.0x): {pnlPct >= 100 ? 'TRIGGERED' : 'PENDING'}
                </span>
                <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-200 font-mono">
                  R2 (5.0x): {pnlPct >= 400 ? 'TRIGGERED' : 'PENDING'}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  id="quick-buy-btn"
                  onClick={() => onQuickTrade(selectedPosition.token_mint, 'BUY', 0.025)}
                  className="px-3 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-bold transition-colors flex items-center gap-1"
                >
                  <ArrowUpRight className="w-3.5 h-3.5" />
                  <span>Snipe 0.025 SOL</span>
                </button>
                <button
                  id="quick-sell-btn"
                  onClick={() => onQuickTrade(selectedPosition.token_mint, 'SELL', 0.025)}
                  className="px-3 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white font-bold transition-colors flex items-center gap-1"
                >
                  <ArrowDownRight className="w-3.5 h-3.5" />
                  <span>Market Exit</span>
                </button>
              </div>
            </div>
          </div>

          {/* Real-time Telemetry Metrics Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-[#0b1021] border border-white/10 rounded-lg p-3">
              <div className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">30s Buys / Sells</div>
              <div className="font-mono text-base font-bold text-white mt-1 flex items-center gap-1.5">
                <span className="text-emerald-400">{telemetry?.n_buys_30s || 0} buys</span>
                <span className="text-slate-600">/</span>
                <span className="text-rose-400">{telemetry?.n_sells_30s || 0} sells</span>
              </div>
              <div className="text-[10px] text-slate-500 mt-1">Velocity floor: &ge; 10</div>
            </div>

            <div className="bg-[#0b1021] border border-white/10 rounded-lg p-3">
              <div className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Distinct Wallets</div>
              <div className="font-mono text-base font-bold text-cyan-300 mt-1">
                {telemetry?.n_distinct_wallets_30s || 0} Wallets
              </div>
              <div className="text-[10px] text-slate-500 mt-1">
                Dispersion: {telemetry?.wallet_dispersion?.toFixed(2) || '1.0'}x
              </div>
            </div>

            <div className="bg-[#0b1021] border border-white/10 rounded-lg p-3">
              <div className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">30s SOL Volume</div>
              <div className="font-mono text-base font-bold text-amber-300 mt-1">
                {telemetry?.buy_sol_total_30s?.toFixed(2) || '0.00'} SOL
              </div>
              <div className="text-[10px] text-slate-500 mt-1">
                Median: {telemetry?.buy_sol_median_30s?.toFixed(4)} SOL
              </div>
            </div>

            <div className="bg-[#0b1021] border border-white/10 rounded-lg p-3">
              <div className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Market Cap</div>
              <div className="font-mono text-base font-bold text-purple-300 mt-1">
                ${Math.round(telemetry?.market_cap_usd || 0).toLocaleString()}
              </div>
              <div className="text-[10px] text-slate-500 mt-1">
                Density: {telemetry?.capital_density_sol?.toFixed(2)} SOL
              </div>
            </div>
          </div>
        </div>

        {/* Right 1 Col: ML Alpha Predictor Card & Gate Auditor */}
        <div className="space-y-4">
          {/* ML Alpha Model Live Output */}
          <div className="bg-[#0b1021] border border-cyan-500/30 rounded-xl p-4 shadow-[0_0_15px_rgba(0,240,255,0.1)]">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Cpu className="w-4 h-4 text-cyan-400" />
                <h3 className="font-mono font-bold text-sm text-white">ML Alpha Conviction</h3>
              </div>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-cyan-950 text-cyan-300 border border-cyan-800">
                Random Forest 8-Feat
              </span>
            </div>

            <div className="p-3 bg-slate-900/90 rounded-lg border border-white/5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400">2x Probability:</span>
                <span className="font-mono font-extrabold text-base text-cyan-300">
                  {(mlEvaluation.probability * 100).toFixed(1)}%
                </span>
              </div>

              {/* Progress bar */}
              <div className="w-full bg-slate-800 h-2.5 rounded-full overflow-hidden relative">
                <div
                  className={`h-full transition-all duration-500 ${
                    mlEvaluation.isSelected ? 'bg-gradient-to-r from-cyan-500 to-emerald-400' : 'bg-slate-600'
                  }`}
                  style={{ width: `${mlEvaluation.probability * 100}%` }}
                />
                {/* 0.60 threshold indicator */}
                <div className="absolute top-0 bottom-0 left-[60%] w-[2px] bg-yellow-400" title="0.60 Selection Threshold" />
              </div>

              <div className="flex items-center justify-between text-[11px] pt-1">
                <span className="text-slate-400">Model Selection:</span>
                <span
                  className={`font-bold px-1.5 py-0.5 rounded ${
                    mlEvaluation.isSelected
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                      : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {mlEvaluation.isSelected ? 'SELECTED (PASS)' : 'BELOW 0.60 THRESHOLD'}
                </span>
              </div>

              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-400">Expected 2x Lift:</span>
                <span className="font-mono font-bold text-emerald-400">
                  +{mlEvaluation.expectedLiftPp.toFixed(2)}% pp
                </span>
              </div>
            </div>

            {/* Feature attribution breakdown */}
            <div className="mt-3 space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Feature Weights in Decision:
              </div>
              {mlEvaluation.featureContributions.slice(0, 4).map((fc) => (
                <div key={fc.feature} className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-400 font-mono truncate max-w-[140px]">{fc.feature}</span>
                  <div className="flex items-center gap-2">
                    <div className="w-16 bg-slate-800 h-1.5 rounded-full overflow-hidden">
                      <div className="bg-cyan-400 h-full" style={{ width: `${fc.score * 100}%` }} />
                    </div>
                    <span className="font-mono text-slate-300 text-[10px]">{(fc.score * 100).toFixed(0)}%</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Admission Gate Verification Box */}
          <div className="bg-[#0b1021] border border-white/10 rounded-xl p-4">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-emerald-400" />
                <h3 className="font-mono font-bold text-sm text-white">Deterministic Gates</h3>
              </div>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                  gateEvaluation.passed
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    : 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                }`}
              >
                {gateEvaluation.passed ? 'ALL GATES PASSED' : 'GATE VIOLATION'}
              </span>
            </div>

            <div className="space-y-2">
              {gateEvaluation.checks.map((chk) => (
                <div
                  key={chk.name}
                  className="flex items-center justify-between p-2 rounded bg-slate-900/60 border border-white/5 text-xs"
                >
                  <div className="flex items-center gap-2">
                    {chk.passed ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    ) : (
                      <div className="w-3.5 h-3.5 rounded-full bg-rose-500/20 border border-rose-500 flex items-center justify-center text-[9px] font-bold text-rose-400 shrink-0">
                        !
                      </div>
                    )}
                    <span className="text-slate-300 font-medium">{chk.name}</span>
                  </div>
                  <span className="font-mono text-slate-400 text-[11px]">{chk.actual}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
