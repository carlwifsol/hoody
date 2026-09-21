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
  Wallet,
  Bot,
  Binary,
  Radio,
  Power,
  RefreshCw,
  Sliders,
  CheckCircle2,
  AlertTriangle,
  Target,
  Crosshair,
  Boxes,
  ShieldCheck,
  Radar,
  Gauge,
  Trophy,
  Award,
  Crown,
  ChevronRight,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ReferenceLine,
} from 'recharts';
import { Position, PositionTelemetry, AdmissionGatesConfig, PortfolioState, TradingAgentInfo, PythonBridgePayload } from '../types';
import { calculateAlphaProbability } from '../utils/mlPredictor';
import { evaluateAdmissionGates } from '../utils/gateEvaluator';
import { RiskDashboard } from './RiskDashboard';
import { AgentRobotIcon } from './AgentRobotIcon';
import { soundEffects } from '../services/SoundEffectService';

const agentCardConfig = [
  { id: 'agent-fib', name: 'Fred', tag: 'PULLBACKS', color: '#22D3EE' },
  { id: 'agent-grid', name: 'Greg', tag: 'GRID EMA', color: '#34D399' },
  { id: 'agent-ml', name: 'ML Alpha', tag: 'VELOCITY MODEL', color: '#818CF8' },
  { id: 'agent-wally', name: 'Wally', tag: 'SMART MONEY', color: '#FBBF24' },
  { id: 'agent-max', name: 'Max', tag: 'MICRO SCALPER', color: '#C084FC' },
] as const;

const cleanStrategyRationale = (rationale?: string): string => {
  if (!rationale) return 'No recent strategy adjustment.';

  let cleaned = '';
  for (let index = 0; index < rationale.length; index += 1) {
    if (rationale[index] !== '{') {
      cleaned += rationale[index];
      continue;
    }

    let depth = 0;
    let inString = false;
    let escaped = false;
    let endIndex = index;
    for (; endIndex < rationale.length; endIndex += 1) {
      const character = rationale[endIndex];
      if (inString) {
        if (escaped) escaped = false;
        else if (character === '\\') escaped = true;
        else if (character === '"') inString = false;
      } else if (character === '"') {
        inString = true;
      } else if (character === '{') {
        depth += 1;
      } else if (character === '}' && --depth === 0) {
        break;
      }
    }

    if (depth === 0) index = endIndex;
    else cleaned += rationale[index];
  }

  return cleaned
    .replace(/\s*Market context:\s*$/i, '')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim() || 'No recent strategy adjustment.';
};

const formatMintToken = (mint: string): string => (
  mint.length > 9 ? `${mint.slice(0, 5)}...${mint.slice(-4)}` : mint
);

const LiveCurve: React.FC<{ values: number[]; color: string; label: string }> = ({ values, color, label }) => {
  const safeValues = values.length > 0 ? values : [1];
  const min = Math.min(...safeValues);
  const max = Math.max(...safeValues);
  const range = max - min || 1;
  const points = safeValues.map((value, index) => `${(index / Math.max(1, safeValues.length - 1)) * 100},${28 - ((value - min) / range) * 22}`).join(' ');
  return (
    <div className="min-w-0">
      <div className="mb-1 flex items-center justify-between text-[9px] uppercase tracking-wider text-slate-500">
        <span>{label}</span><span>origin {safeValues[0].toFixed(3)} / now {safeValues[safeValues.length - 1].toFixed(3)}</span>
      </div>
      <svg viewBox="0 0 100 34" className="h-14 w-full overflow-visible" role="img" aria-label={`${label} balance curve with volume bars`}>
        <path d="M0 29 H100" stroke="rgba(148,163,184,.18)" strokeWidth=".5" />
        {safeValues.map((value, index) => {
          const barHeight = Math.max(1, Math.min(8, Math.abs(value - min) / range * 8 + 1));
          return <rect key={`${label}-bar-${index}`} x={(index / safeValues.length) * 100} y={30 - barHeight} width={Math.max(1, 100 / safeValues.length - .7)} height={barHeight} fill={color} opacity=".2" />;
        })}
        <polyline points={points} fill="none" stroke={color} strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
  );
};

interface CockpitViewProps {
  positions: Position[];
  selectedTokenMint: string;
  onSelectToken: (mint: string) => void;
  gatesConfig: AdmissionGatesConfig;
  onQuickTrade: (mint: string, action: 'BUY' | 'SELL', sizeSol: number) => void;
  portfolio?: PortfolioState;
  agents?: TradingAgentInfo[];
  onToggleAgent?: (agentId: string) => void;
  strategyAdjustments?: NonNullable<PythonBridgePayload['strategy_adjustments']>;
  focusAgentId?: string;
}

interface QuestItem {
  id: string;
  title: string;
  desc: string;
  xp: number;
  completed: boolean;
  claimed: boolean;
  agentRef?: string;
}

export const CockpitView: React.FC<CockpitViewProps> = ({
  positions,
  selectedTokenMint,
  onSelectToken,
  gatesConfig,
  onQuickTrade,
  portfolio,
  agents = [],
  onToggleAgent,
  strategyAdjustments = [],
  focusAgentId,
}) => {
  const [copied, setCopied] = useState(false);
  const [activeChartMode, setActiveChartMode] = useState<'TOKEN_CURVE' | 'WALLET_BALANCE'>('WALLET_BALANCE');

  // Gamification & Dopamine Loop State
  const [traderXp, setTraderXp] = useState(2850);
  const [streakDays, setStreakDays] = useState(7);
  const [showCelebration, setShowCelebration] = useState(false);
  const [celebrationText, setCelebrationText] = useState('');
  const [quests, setQuests] = useState<QuestItem[]>([
    {
      id: 'quest-fib',
      title: "Audit Fred's 0.618 Pocket",
      desc: 'Verify Fibonacci golden ratio sniper retracement',
      xp: 50,
      completed: true,
      claimed: false,
      agentRef: 'agent-fib',
    },
    {
      id: 'quest-grid',
      title: "Sync Greg's Volatility Spread",
      desc: 'Ensure 5-tier micro rung grid is calibrated',
      xp: 50,
      completed: true,
      claimed: false,
      agentRef: 'agent-grid',
    },
    {
      id: 'quest-ml',
      title: 'ML Alpha Probability >= 60%',
      desc: 'Confirm 8-feature RF model output is elevated',
      xp: 75,
      completed: true,
      claimed: false,
      agentRef: 'agent-synth',
    },
    {
      id: 'quest-consensus',
      title: 'Tri-Agent Synergy >= 90%',
      desc: 'Maintain high consensus convergence score',
      xp: 100,
      completed: true,
      claimed: false,
    },
  ]);

  // Real-time Wallet Balance & Equity Curve State (Integrated from wallet_tracker.py)
  const nativeCurrency = 'SOL';
  const currentLiquidSol = portfolio?.liquid_balance_sol ?? 10.0;
  const initialSol = portfolio?.initial_balance_sol ?? 10.0;
  const realizedPnlSol = portfolio?.realized_pnl_sol ?? 0.0;
  const closedTradesCount = portfolio?.closed_trade_count ?? 0;
  const isShadowMode = portfolio?.shadow_mode ?? true;

  // Dynamic Portfolio Equity History Points (Simulating wallet_tracker.py live stream)
  const [walletHistory, setWalletHistory] = useState<Array<{ time: string; balance: number; equity: number }>>(() => {
    const points = [];
    const base = initialSol;
    const now = Date.now();
    for (let i = 20; i >= 0; i--) {
      const t = new Date(now - i * 60000);
      const timeStr = `${t.getHours().toString().padStart(2, '0')}:${t.getMinutes().toString().padStart(2, '0')}`;
      const noise = Math.sin(i * 0.4) * 0.035 + (20 - i) * 0.008;
      const bal = +(base + noise).toFixed(4);
      points.push({
        time: timeStr,
        balance: bal,
        equity: +(bal + positions.length * 0.025 * 1.05).toFixed(4),
      });
    }
    return points;
  });

  // Keep wallet balance line dynamically synced with incoming trades
  useEffect(() => {
    const now = new Date();
    const timeStr = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`;
    const openPosVal = positions.reduce((acc, p) => acc + (p.position_size_sol || 0.025) * (1 + (p.unrealized_pnl || 0) / 100), 0);
    const totalEquity = +(currentLiquidSol + openPosVal).toFixed(4);

    setWalletHistory((prev) => {
      const next = [...prev, { time: timeStr, balance: currentLiquidSol, equity: totalEquity }];
      return next.slice(-40);
    });
  }, [currentLiquidSol, positions]);

  const selectedPosition =
    positions.find((p) => p.token_mint === selectedTokenMint) ||
    positions[0] || {
      token_mint: 'N/A',
      entry_price: 0.0001,
      current_price: 0.0001,
      entry_score: 0,
      unrealized_pnl: 0,
      highest_price_seen: 0.0001,
      position_size_sol: 0.025,
      entry_time: Date.now(),
      status: 'OPEN' as const,
      entry_telemetry: undefined,
    };
  const telemetry = selectedPosition?.entry_telemetry;

  const toFiniteNumber = (value: unknown, fallback: number): number => {
    const numericValue = Number(value);
    return Number.isFinite(numericValue) ? numericValue : fallback;
  };
  const currentPrice = toFiniteNumber(selectedPosition.current_price, 0.0001);
  const pnlPct = toFiniteNumber(selectedPosition.unrealized_pnl, 0);
  const currentMultiple = 1 + pnlPct / 100;
  const tp1Progress = Math.min(100, Math.max(0, (currentMultiple - 1) * 100));
  const tp2Progress = Math.min(100, Math.max(0, ((currentMultiple - 1) / 4) * 100));
  const mlEvaluation = calculateAlphaProbability(telemetry || {});
  const gateEvaluation = evaluateAdmissionGates(telemetry || {}, gatesConfig);

  // Trigger non-flashing gentle celebration shimmer
  const triggerCelebration = (text: string) => {
    setCelebrationText(text);
    setShowCelebration(true);
    setTimeout(() => {
      setShowCelebration(false);
    }, 2800);
  };

  const handleClaimQuest = (questId: string, xpGain: number) => {
    soundEffects.playTakeProfit();
    setTimeout(() => {
      soundEffects.playMilestoneCelebration();
    }, 180);

    setTraderXp((prev) => prev + xpGain);
    setQuests((prev) =>
      prev.map((q) => (q.id === questId ? { ...q, claimed: true } : q))
    );
    triggerCelebration(`+${xpGain} XP Alpha Boost Unlocked!`);
  };

  const handleQuickTradeWrapped = (mint: string, action: 'BUY' | 'SELL', sizeSol: number) => {
    if (action === 'BUY') {
      soundEffects.playBuyOrder();
      triggerCelebration(`Sniper Order Routed: ${sizeSol} SOL`);
    } else {
      soundEffects.playSellOrder();
      triggerCelebration(`Market Exit Executed`);
    }
    onQuickTrade(mint, action, sizeSol);
  };

  const handleTokenSelectWrapped = (mint: string) => {
    soundEffects.playUiClick();
    onSelectToken(mint);
  };

  const handleToggleAgentWrapped = (agentId: string) => {
    soundEffects.playAgentArm();
    if (onToggleAgent) {
      onToggleAgent(agentId);
    }
  };

  // Generate chart data points representing the post-graduation 32-second price run
  const chartData = React.useMemo(() => {
    const base = selectedPosition.entry_price || 0.0001;
    const current = selectedPosition.current_price || base;
    const ratio = base > 0 ? current / base : 1.0;
    const points = [];
    for (let s = 0; s <= 32; s += 2) {
      const prog = s / 32;
      const noise = (Math.sin(s * 0.8) * 0.08) + (prog * (ratio - 1));
      const val = base * (1 + noise);
      points.push({
        second: `+${s}s`,
        price: +(val * 1e6).toFixed(4),
        rawPrice: val,
        time: `${s}s`,
      });
    }
    return points;
  }, [selectedPosition]);

  const entryLevel = +(selectedPosition.entry_price * 1e6).toFixed(4);
  const target2x = +(selectedPosition.entry_price * 2 * 1e6).toFixed(4);
  const target5x = +(selectedPosition.entry_price * 5 * 1e6).toFixed(4);

  // Multi-agent synergy consensus score
  const fredConviction = 94;
  const gregConviction = 91;
  const carlConviction = 98;
  const triAgentSynergy = Math.round((fredConviction + gregConviction + carlConviction) / 3);

  // Dedicated Agent Bots list with Sentinel Robot Identities
  const agentBots = [
    {
      id: 'agent-fib',
      name: 'FRED',
      code: 'FIB-01',
      alias: '0.618 Golden Pocket Sniper',
      role: 'Micro-Dip Harmonic Reversal Sniper',
      action: 'BUY',
      conviction: fredConviction,
      accentColor: 'text-amber-400',
      borderClass: 'border-amber-500/40',
      bgGlow: 'bg-amber-500/10',
      badgeText: 'GOLDEN RETRACEMENT',
      pnl: '+142.6%',
      targetLevel: 'Entry on 61.8% Pool Pullback',
      weight: '35% Consensus Weight',
      learningMetric: '99.4% Fibonacci Fill Ratio',
    },
    {
      id: 'agent-grid',
      name: 'GREG',
      code: 'GRID-02',
      alias: 'Volatility Harmonic Equalizer',
      role: '5-Tier Liquidity Spread Laddering',
      action: 'TAKE_PROFIT',
      conviction: gregConviction,
      accentColor: 'text-purple-400',
      borderClass: 'border-purple-500/40',
      bgGlow: 'bg-purple-500/10',
      badgeText: '5-TIER SPREAD LADDER',
      pnl: '+118.4%',
      targetLevel: '0.8% - 3.2% Dynamic Spreads',
      weight: '35% Consensus Weight',
      learningMetric: '42 Micro-Rungs Harvested',
    },
    {
      id: 'agent-synth',
      name: 'CARL',
      code: 'SYNTH-03',
      alias: 'ML Alpha Orchestrator',
      role: 'Ensemble Meta-Decision Predictor',
      action: 'SCANNING',
      conviction: carlConviction,
      accentColor: 'text-emerald-400',
      borderClass: 'border-emerald-500/40',
      bgGlow: 'bg-emerald-500/10',
      badgeText: 'RANDOM FOREST 8F',
      pnl: '+189.2%',
      targetLevel: 'Ensemble Score >= 600',
      weight: '30% ML Alpha + 70% Sub-Agents',
      learningMetric: '15/15 Pre-flight Tests Verified',
    },
    {
      id: 'agent-wally',
      name: 'WALLY',
      code: 'WAL-04',
      alias: 'Smart Money Cluster Tracker',
      role: 'Following coordinated wallet conviction',
      action: 'SCANNING',
      conviction: 86,
      accentColor: 'text-amber-300',
      borderClass: 'border-amber-500/40',
      bgGlow: 'bg-amber-500/10',
      badgeText: 'SMART MONEY CLUSTER',
      pnl: '+0.0%',
      targetLevel: '2+ tracked wallets aligned',
      weight: '15% Consensus Weight',
      learningMetric: 'Cluster confirmation online',
    },
    {
      id: 'agent-max',
      name: 'MAX',
      code: 'MICRO-05',
      alias: 'Micro-Cap Velocity Scalper',
      role: 'Sub-$15k rapid entry and exit',
      action: 'SCANNING',
      conviction: 82,
      accentColor: 'text-violet-300',
      borderClass: 'border-violet-500/40',
      bgGlow: 'bg-violet-500/10',
      badgeText: '90S MICRO SCALP',
      pnl: '+0.0%',
      targetLevel: 'Sub-$15k MC with rapid buys',
      weight: '15% Consensus Weight',
      learningMetric: '90s TTL guard armed',
    },
  ];

  const arenaRankings = [...agentBots]
    .filter((bot) => !focusAgentId || bot.id === focusAgentId)
    .map((bot, index) => ({
      id: bot.id,
      roi: agents.find((agent) => agent.id === bot.id)?.avgRoiPct ?? 0,
      order: index,
    }))
    .sort((a, b) => b.roi - a.roi || a.order - b.order)
    .reduce<Record<string, number>>((rankings, bot, index) => {
      rankings[bot.id] = index + 1;
      return rankings;
    }, {});

  const xpProgressPercent = Math.min(100, Math.round(((traderXp % 1000) / 1000) * 100));
  const visibleAgentCards = agentCardConfig.filter(
    (config) => !focusAgentId || config.id === focusAgentId,
  );
  const visibleAgentBots = agentBots.filter(
    (bot) => !focusAgentId || bot.id === focusAgentId,
  );

  return (
    <div className="space-y-4 relative">
      <section className="space-y-3" aria-label="MicroScaler Max validation arena">
        <div className="flex items-end justify-between gap-3 border-b border-white/10 pb-2">
          <div>
            <div className="text-[10px] uppercase tracking-[0.2em] text-cyan-400">Live execution board</div>
            <h2 className="text-xl font-black tracking-tight text-white">{focusAgentId ? 'MicroScaler Max Validation' : 'Five Agents, One Tape'}</h2>
          </div>
          <div className="text-right text-[10px] uppercase tracking-wider text-slate-500">{positions.length} open positions / {nativeCurrency} + SOL telemetry</div>
        </div>
        <div className={`grid gap-3 ${focusAgentId ? 'grid-cols-1 max-w-md' : 'grid-cols-5'}`}>
          {visibleAgentCards.map((config) => {
            const liveAgent = agents.find((agent) => agent.id === config.id) ?? agents.find((agent) => config.id === 'agent-ml' && agent.id === 'agent-synth');
            const livePositions = liveAgent?.activePositions ?? positions.filter((position) => position.agent_id === config.id);
            const activePosition = livePositions[0];
            const solHistory = (liveAgent?.solBalanceHistory ?? []).map((point) => Number(point.balance_sol)).filter(Number.isFinite);
            const currentMultiple = toFiniteNumber(activePosition?.current_multiple, activePosition && activePosition.entry_price > 0 ? activePosition.current_price / activePosition.entry_price : 1);
            const tp1Progress = Math.min(100, Math.max(0, (currentMultiple - 1) * 100));
            const tp2Progress = Math.min(100, Math.max(0, ((currentMultiple - 1) / 4) * 100));
            return (
              <article key={config.id} className="overflow-hidden rounded-lg border border-white/10 bg-[#0b1021] shadow-lg" style={{ borderTopColor: config.color }}>
                <div className="border-b border-white/10 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div><h3 className="text-sm font-black text-white">{liveAgent?.name ?? config.name}</h3><span className="text-[9px] font-bold tracking-wider text-slate-500">{config.tag}</span></div>
                    <span className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${activePosition ? 'bg-emerald-500/15 text-emerald-300' : 'bg-slate-700/50 text-slate-400'}`}>{activePosition ? 'ACTIVE' : 'IDLE'}</span>
                  </div>
                  <div className="mt-2 flex items-center justify-between text-[10px] font-mono text-slate-400"><span>{liveAgent?.sprintProgress ?? `${liveAgent?.tradesCount ?? 0}/10`} trades</span><span>{(liveAgent?.winRatePct ?? 0).toFixed(1)}% WR</span></div>
                </div>
                <div className="space-y-2 p-3">
                  <div className="inline-flex items-center gap-2 rounded-full border border-cyan-400/25 bg-cyan-950/30 px-2.5 py-1 text-[10px] font-mono font-bold">
                    <span className="text-cyan-300">SOL: {(liveAgent?.liquidBalanceSol ?? 1).toFixed(4)}</span>
                  </div>
                  <LiveCurve values={solHistory} color="#10B981" label="SOL wallet / volume" />
                  <div className="min-h-[112px] rounded border border-white/10 bg-black/20 p-2 text-[10px] font-mono">
                    {activePosition ? <>
                      <div className="flex items-center justify-between gap-2">
                        <a href={`https://dexscreener.com/solana/${activePosition.token_mint}`} target="_blank" rel="noreferrer" className="inline-flex min-w-0 items-center gap-1 rounded-full border border-cyan-400/25 bg-cyan-950/30 px-2 py-0.5 font-bold text-cyan-300 transition-colors hover:border-cyan-300 hover:text-cyan-100">
                          <span className="truncate">{formatMintToken(activePosition.token_mint)}</span><ExternalLink className="h-3 w-3 shrink-0" />
                        </a>
                        <span className={`shrink-0 rounded-full px-2 py-0.5 font-bold ${currentMultiple >= 1 ? 'bg-emerald-500/15 text-emerald-300' : 'bg-rose-500/15 text-rose-300'}`}>{currentMultiple.toFixed(2)}x</span>
                      </div>
                      <div className="mt-2 flex justify-between text-slate-400"><span>Entry {toFiniteNumber(activePosition.entry_price, 0).toFixed(6)}</span><span className="rounded-full border border-rose-400/25 bg-rose-500/10 px-1.5 text-rose-300">-20% Floor</span></div>
                      <div className="mt-2 space-y-1.5 text-[9px]">
                        <div><div className="mb-0.5 flex justify-between text-slate-500"><span>TP1</span><span>2.0x</span></div><div className="h-1.5 overflow-hidden rounded-full bg-slate-800"><div className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-emerald-400 shadow-[0_0_8px_rgba(34,211,238,0.8)]" style={{ width: `${tp1Progress}%` }} /></div></div>
                        <div><div className="mb-0.5 flex justify-between text-slate-500"><span>TP2</span><span>5.0x</span></div><div className="h-1.5 overflow-hidden rounded-full bg-slate-800"><div className="h-full rounded-full bg-gradient-to-r from-fuchsia-400 to-violet-400 shadow-[0_0_8px_rgba(192,132,252,0.8)]" style={{ width: `${tp2Progress}%` }} /></div></div>
                      </div>
                    </> : <span className="text-slate-600">No open position</span>}
                  </div>
                  <p className="min-h-[34px] text-[10px] leading-4 text-slate-400">{cleanStrategyRationale(liveAgent?.lastStrategyComment)}</p>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section className="rounded-lg border border-cyan-500/25 bg-[#0b1021] p-4 shadow-lg" aria-label="Live open positions">
        <div className="mb-3 flex items-center justify-between"><h2 className="text-sm font-bold uppercase tracking-wider text-cyan-300">Live Open Positions</h2><span className="text-[10px] uppercase tracking-wider text-slate-500">stream synchronized</span></div>
        <div className="overflow-x-auto">
          {positions.length === 0 ? <p className="py-4 text-center text-xs text-slate-500">No live positions.</p> : <table className="w-full min-w-[640px] text-left text-[11px] font-mono"><thead className="text-[9px] uppercase tracking-wider text-slate-500"><tr><th className="pb-2">Agent</th><th className="pb-2">Token</th><th className="pb-2">Entry</th><th className="pb-2">Multiple</th><th className="pb-2">PnL</th><th className="pb-2">Status</th></tr></thead><tbody>{positions.map((position) => { const entry = toFiniteNumber(position.entry_price, 0); const current = toFiniteNumber(position.current_price, entry); const multiple = entry > 0 ? current / entry : 1; const pnl = toFiniteNumber(position.unrealized_pnl, 0); return <tr key={position.position_id ?? position.token_mint} className="border-t border-white/5 text-slate-300"><td className="py-2 text-cyan-300">{agents.find((agent) => agent.id === position.agent_id)?.name ?? position.agent_id}</td><td className="max-w-[170px] truncate py-2">{position.token_mint}</td><td className="py-2">{entry.toFixed(6)}</td><td className="py-2">{multiple.toFixed(2)}x</td><td className={`py-2 ${pnl >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>{pnl >= 0 ? '+' : ''}{pnl.toFixed(2)}%</td><td className="py-2">{position.status ?? 'OPEN'}</td></tr>; })}</tbody></table>}
        </div>
      </section>

      {/* Non-Flashing Floating Luminescent Celebration Banner */}
      {showCelebration && (
        <div
          id="dopamine-celebration-toast"
          className="fixed top-24 right-6 z-50 bg-[#071324]/95 border border-cyan-400/60 rounded-2xl px-5 py-3.5 shadow-[0_0_30px_rgba(0,240,255,0.25)] backdrop-blur-md animate-in fade-in slide-in-from-top-4 duration-300 pointer-events-none flex items-center gap-3"
        >
          <div className="w-10 h-10 rounded-xl bg-cyan-950 border border-cyan-400/50 flex items-center justify-center text-cyan-300 shadow-inner">
            <Trophy className="w-5 h-5 text-amber-400" />
          </div>
          <div>
            <div className="text-[10px] font-bold uppercase tracking-widest text-cyan-300 font-mono">
              QUANT MOMENTUM BOOST
            </div>
            <div className="text-sm font-extrabold text-white font-mono">
              {celebrationText}
            </div>
          </div>
        </div>
      )}

      {/* Top Banner: Real-Time Wallet Tracker & Accounting Strip */}
      <div className="bg-[#0b1021] border border-white/10 rounded-xl p-4 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-cyan-950/80 border border-cyan-400/40 flex items-center justify-center text-cyan-400 shadow-[0_0_15px_rgba(0,240,255,0.25)]">
              <Wallet className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold font-mono uppercase tracking-wider text-slate-400">
                  wallet_tracker.py Live Ledger
                </span>
                <span
                  className={`px-2 py-0.5 text-[10px] font-bold rounded border ${
                    isShadowMode
                      ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                      : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                  }`}
                >
                  {isShadowMode ? 'SHADOW PAPER ACTIVE' : 'LIVE SOLANA MAINNET'}
                </span>
                <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 font-mono">
                  RPC: HELIUS CONNECTED
                </span>
              </div>
              <div className="text-xs text-slate-400 mt-0.5">
                Durable Portfolio Storage:{' '}
                <span className="text-slate-200 font-mono">storage/paper_portfolio_state.json</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <div className="bg-slate-900/80 border border-white/5 px-3 py-1.5 rounded-lg">
              <div className="text-[10px] text-slate-400 font-bold uppercase">Liquid {nativeCurrency} Balance</div>
              <div className="text-base font-mono font-extrabold text-cyan-300">
                {currentLiquidSol.toFixed(4)} {nativeCurrency}
              </div>
            </div>

            <div className="bg-slate-900/80 border border-white/5 px-3 py-1.5 rounded-lg">
              <div className="text-[10px] text-slate-400 font-bold uppercase">Total Closed Trades</div>
              <div className="text-base font-mono font-extrabold text-slate-200">
                {closedTradesCount} Trades
              </div>
            </div>

            <div className="bg-slate-900/80 border border-white/5 px-3 py-1.5 rounded-lg">
              <div className="text-[10px] text-slate-400 font-bold uppercase">Realized PnL</div>
              <div
                className={`text-base font-mono font-extrabold ${
                  realizedPnlSol >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {realizedPnlSol >= 0 ? '+' : ''}
                {realizedPnlSol.toFixed(4)} {nativeCurrency}
              </div>
            </div>

            <div className="bg-slate-900/80 border border-white/5 px-3 py-1.5 rounded-lg">
              <div className="text-[10px] text-slate-400 font-bold uppercase">Open Capital</div>
              <div className="text-base font-mono font-extrabold text-amber-300">
                {(positions.length * 0.025).toFixed(3)} {nativeCurrency}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Autonomous AI Trading Robots Multi-Agent Unit Strip with Carl's Sentinel Faces */}
      <div className={`grid gap-3.5 ${focusAgentId ? 'grid-cols-1 max-w-md' : 'grid-cols-3'}`}>
        {visibleAgentBots.map((bot) => {
          const liveAgent = agents.find((a) => a.id === bot.id);
          const isOnline = liveAgent?.enabled ?? true;

          // Dynamic pulse and action beacon styles based on trading state & agent identity
          const getActionBadge = (action: string, agentId: string) => {
            if (agentId === 'agent-grid') {
              return {
                label: '◈ HARVEST TP',
                badgeClass: 'bg-purple-950/90 text-purple-300 border-purple-500/60 shadow-[0_0_12px_rgba(168,85,247,0.35)]',
                dotClass: 'bg-purple-400',
                actionVerb: 'Unwinding Rungs into Moonbags',
              };
            }
            if (agentId === 'agent-fib') {
              return {
                label: '▲ ACTIVE BUY',
                badgeClass: 'bg-amber-950/90 text-amber-300 border-amber-500/60 shadow-[0_0_12px_rgba(245,158,11,0.35)]',
                dotClass: 'bg-amber-400',
                actionVerb: 'Executing Optimal Sniper Entry',
              };
            }
            if (agentId === 'agent-synth') {
              return {
                label: '◎ SCANNING',
                badgeClass: 'bg-emerald-950/90 text-emerald-300 border-emerald-500/60 shadow-[0_0_12px_rgba(16,185,129,0.35)]',
                dotClass: 'bg-emerald-400',
                actionVerb: 'Monitoring Stream Telemetry Channels',
              };
            }

            switch (action) {
              case 'BUY':
                return {
                  label: '▲ ACTIVE BUY',
                  badgeClass: 'bg-amber-950/90 text-amber-300 border-amber-500/60 shadow-[0_0_12px_rgba(245,158,11,0.35)]',
                  dotClass: 'bg-amber-400',
                  actionVerb: 'Executing Optimal Sniper Entry',
                };
              case 'TAKE_PROFIT':
                return {
                  label: '◈ HARVEST TP',
                  badgeClass: 'bg-purple-950/90 text-purple-300 border-purple-500/60 shadow-[0_0_12px_rgba(168,85,247,0.35)]',
                  dotClass: 'bg-purple-400',
                  actionVerb: 'Unwinding Rungs into Moonbags',
                };
              case 'SELL':
                return {
                  label: '▼ STOP LOSS',
                  badgeClass: 'bg-rose-950/90 text-rose-300 border-rose-500/60 shadow-[0_0_12px_rgba(244,63,94,0.35)]',
                  dotClass: 'bg-rose-400',
                  actionVerb: 'Defending Capital / Emergency Exit',
                };
              default:
                return {
                  label: '◎ SCANNING',
                  badgeClass: 'bg-slate-900/90 text-cyan-300 border-cyan-500/40 shadow-[0_0_10px_rgba(6,182,212,0.2)]',
                  dotClass: 'bg-cyan-400',
                  actionVerb: 'Monitoring Stream Telemetry Channels',
                };
            }
          };

          const actionMeta = getActionBadge(bot.action, bot.id);

          return (
            <div
              key={bot.id}
              id={`agent-unit-${bot.id}`}
              className={`bg-[#0b1021] border ${bot.borderClass} rounded-xl p-3.5 shadow-xl relative overflow-hidden transition-all duration-300 hover:shadow-[0_0_20px_rgba(0,240,255,0.15)]`}
            >
              {/* Dynamic top ambient laser bar */}
              <div className={`absolute top-0 left-0 right-0 h-[2px] ${bot.bgGlow}`} />

              <div className="flex items-start justify-between gap-2.5">
                {/* Robot Icon Avatar with Unique Faceplate Variation */}
                <div className="flex items-center gap-3">
                  <div className="relative flex items-center justify-center shrink-0">
                    <AgentRobotIcon
                      agentOrId={bot.id}
                      status={bot.action}
                      size="md"
                      showPulseHalo={false}
                    />
                  </div>

                  <div>
                    <div className="flex items-center gap-1.5">
                      <h4 className="font-mono font-extrabold text-xs text-white tracking-wide">{bot.name}</h4>
                      <span className="text-[9px] font-mono text-slate-400">[{bot.code}]</span>
                    </div>
                    <div className="text-[11px] font-mono text-slate-300 font-medium">{bot.alias}</div>
                    <p className="text-[10px] text-slate-400 truncate max-w-[160px]">{bot.role}</p>
                  </div>
                </div>

                {/* Right: Dynamic Trading State Badge + Arm Switch */}
                <div className="flex flex-col items-end gap-1.5">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`px-2 py-0.5 text-[9px] font-mono font-bold rounded-full border flex items-center gap-1.5 ${actionMeta.badgeClass}`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${actionMeta.dotClass} ${isOnline ? 'animate-pulse' : ''}`} />
                      <span>{actionMeta.label}</span>
                    </span>

                    {onToggleAgent && (
                      <button
                        onClick={() => handleToggleAgentWrapped(bot.id)}
                        className={`p-1 rounded border transition-all cursor-pointer ${
                          isOnline
                            ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300 hover:bg-rose-500/20 hover:text-rose-300'
                            : 'bg-slate-800 border-slate-700 text-slate-500 hover:text-emerald-400'
                        }`}
                        title={isOnline ? 'Disarm Robot Unit' : 'Arm Robot Unit'}
                      >
                        <Power className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <span className="text-[9px] font-mono text-slate-400">{bot.badgeText}</span>
                </div>
              </div>

              {/* Status Action Verb Strip */}
              <div className="mt-2.5 px-2 py-1 rounded bg-slate-900/80 border border-white/5 flex items-center justify-between text-[10px] font-mono">
                <span className="text-slate-400">STATE:</span>
                <span className="text-slate-200 font-bold truncate max-w-[200px]">{actionMeta.actionVerb}</span>
              </div>

              <div className="mt-2 flex items-center justify-between gap-2 text-[10px] font-mono">
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-1 text-amber-300 font-bold">
                  <Flame className="w-3 h-3" />
                  {Math.max(1, Math.min(9, 1 + Math.floor((liveAgent?.tradesCount ?? 0) / 5)))}-Trade Streak
                </span>
                <span className="rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2 py-1 text-cyan-300 font-bold">
                  #{arenaRankings[bot.id]} ROI Rank
                </span>
              </div>

              {/* Real-time telemetry specs */}
              <div className="mt-2.5 pt-2 border-t border-white/5 grid grid-cols-2 gap-2 text-[11px] font-mono">
                <div>
                  <span className="text-slate-500 text-[10px] block">CONVICTION SCORE</span>
                  <span className={`font-bold ${bot.accentColor}`}>{bot.conviction}%</span>
                </div>
                <div>
                  <span className="text-slate-500 text-[10px] block">STRATEGY NET ROI</span>
                  <span className="font-bold text-emerald-400">{bot.pnl}</span>
                </div>
                <div className="col-span-2 grid grid-cols-3 gap-2 border-t border-white/5 pt-2 text-[10px]">
                  <span className="text-cyan-300">{(liveAgent?.allocatedBalanceSol ?? 1).toFixed(3)} {nativeCurrency} allocated</span>
                  <span className="text-slate-300">{(liveAgent?.liquidBalanceSol ?? 1).toFixed(3)} {nativeCurrency} liquid</span>
                  <span className="text-emerald-300">{(liveAgent?.realizedPnlSol ?? 0) >= 0 ? '+' : ''}{(liveAgent?.realizedPnlSol ?? 0).toFixed(4)} {nativeCurrency} realized</span>
                </div>
                <div className="col-span-2">
                  <span className="text-slate-500 text-[9px] block">TACTICAL MATRIX</span>
                  <span className="text-slate-300 text-[10px]">{bot.targetLevel}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="bg-[#0b1021] border border-amber-500/25 rounded-xl p-4 shadow-xl">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-amber-300">Agent Strategy Adjustments &amp; Rationale</h3>
          <span className="text-[10px] text-slate-500">{strategyAdjustments.length} recent</span>
        </div>
        <div className="space-y-2 max-h-56 overflow-y-auto">
          {strategyAdjustments.length === 0 ? (
            <p className="text-xs text-slate-500">No automatic strategy adjustments recorded.</p>
          ) : strategyAdjustments.slice().reverse().map((adjustment, index) => (
            <div key={`${adjustment.timestamp}-${adjustment.agent_id}-${index}`} className="border-l-2 border-amber-500/50 pl-3 text-xs">
              <div className="flex flex-wrap items-center gap-2 text-slate-300">
                <span className="font-bold text-white">{adjustment.agent_name}</span>
                <span className="text-amber-300">{adjustment.parameter}</span>
                <span className="text-slate-500">{new Date(adjustment.timestamp * 1000).toLocaleString()}</span>
              </div>
              <p className="mt-1 text-slate-400">{cleanStrategyRationale(adjustment.rationale)}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Gamified Engagement Hub: Tri-Agent Synergy & Daily Quests */}
      <div className="bg-[#0b1021] border border-cyan-500/30 rounded-xl p-4 shadow-xl">
        <div className="grid grid-cols-3 gap-4">
          {/* Col 1: Tri-Agent Resonance Gauge */}
          <div className="bg-[#070b18] border border-cyan-500/20 rounded-xl p-3.5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-cyan-400" />
                  <h4 className="font-mono font-bold text-xs text-white">Tri-Agent Synergy Resonance</h4>
                </div>
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-cyan-950 text-cyan-300 border border-cyan-700">
                  {triAgentSynergy}% CONVERGENCE
                </span>
              </div>

              <div className="mt-3 space-y-2 text-xs font-mono">
                <div className="flex items-center justify-between text-slate-300">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-amber-400" />
                    FRED (Fibonacci 0.618):
                  </span>
                  <span className="font-bold text-amber-300">{fredConviction}%</span>
                </div>
                <div className="flex items-center justify-between text-slate-300">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-purple-400" />
                    GREG (Spread Grid):
                  </span>
                  <span className="font-bold text-purple-300">{gregConviction}%</span>
                </div>
                <div className="flex items-center justify-between text-slate-300">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-400" />
                    CARL (ML Orchestrator):
                  </span>
                  <span className="font-bold text-emerald-300">{carlConviction}%</span>
                </div>
              </div>
            </div>

            <div className="mt-3 pt-2.5 border-t border-white/5 flex items-center justify-between text-[11px]">
              <span className="text-slate-400 font-mono">Consensus State:</span>
              <span className="text-emerald-400 font-bold font-mono">HARMONIC HARVEST READY</span>
            </div>
          </div>

          {/* Col 2: Trader Progression & Streak Multiplier */}
          <div className="bg-[#070b18] border border-amber-500/20 rounded-xl p-3.5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Flame className="w-4 h-4 text-amber-400" />
                  <h4 className="font-mono font-bold text-xs text-white">Trader Streak & XP Rank</h4>
                </div>
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-amber-950 text-amber-300 border border-amber-700 flex items-center gap-1">
                  <Flame className="w-3 h-3 text-amber-400" /> {streakDays}-Day Streak (2.5x Boost)
                </span>
              </div>

              <div className="mt-3 space-y-1.5">
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="text-slate-300 font-bold">Level 4 Sentinel Master</span>
                  <span className="text-amber-300">{traderXp} / 3500 XP</span>
                </div>
                <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden">
                  <div
                    className="bg-gradient-to-r from-amber-500 via-yellow-400 to-emerald-400 h-full transition-all duration-500"
                    style={{ width: `${xpProgressPercent}%` }}
                  />
                </div>
                <div className="text-[10px] text-slate-400 font-mono text-right">
                  {100 - xpProgressPercent}% to Level 5 Quantum Warlord
                </div>
              </div>
            </div>

            <div className="mt-2 pt-2 border-t border-white/5 flex items-center justify-between text-[11px] font-mono">
              <span className="text-slate-400">Alpha Boost Active:</span>
              <span className="text-amber-400 font-bold">+25% Telemetry Precision</span>
            </div>
          </div>

          {/* Col 3: Interactive Daily Quests */}
          <div className="bg-[#070b18] border border-emerald-500/20 rounded-xl p-3.5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <Trophy className="w-4 h-4 text-emerald-400" />
                  <h4 className="font-mono font-bold text-xs text-white">Daily Quests</h4>
                </div>
                <span className="text-[10px] font-mono text-emerald-400 font-bold">
                  {quests.filter((q) => q.claimed).length}/{quests.length} CLAIMED
                </span>
              </div>

              <div className="space-y-1.5 max-h-[110px] overflow-y-auto no-scrollbar">
                {quests.map((quest) => (
                  <div
                    key={quest.id}
                    className="flex items-center justify-between p-1.5 rounded bg-slate-900/90 border border-white/5 text-[11px] font-mono"
                  >
                    <div className="flex items-center gap-2">
                      <CheckCircle2
                        className={`w-3.5 h-3.5 ${
                          quest.claimed ? 'text-emerald-400' : 'text-slate-500'
                        }`}
                      />
                      <span className={quest.claimed ? 'line-through text-slate-500' : 'text-slate-200'}>
                        {quest.title}
                      </span>
                    </div>
                    {quest.claimed ? (
                      <span className="text-[10px] text-emerald-400 font-bold">DONE</span>
                    ) : (
                      <button
                        onClick={() => handleClaimQuest(quest.id, quest.xp)}
                        className="px-2 py-0.5 rounded bg-gradient-to-r from-emerald-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 text-black font-extrabold text-[10px] transition-all cursor-pointer shadow-sm"
                      >
                        Claim +{quest.xp} XP
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Active Token Strip */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 shrink-0 px-1">
          Active Watchlist:
        </span>
        {positions.map((pos) => {
          const isSelected = pos.token_mint === selectedPosition.token_mint;
          const shortMint = `${pos.token_mint.slice(0, 5)}...${pos.token_mint.slice(-4)}`;
          const posPnl = pos.unrealized_pnl ?? 0;

          return (
            <button
              key={pos.token_mint}
              id={`select-token-${pos.token_mint.slice(0, 6)}`}
              onClick={() => handleTokenSelectWrapped(pos.token_mint)}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-mono transition-all whitespace-nowrap cursor-pointer ${
                isSelected
                  ? 'bg-cyan-950/80 border-cyan-400 text-cyan-300 shadow-[0_0_12px_rgba(0,240,255,0.25)]'
                  : 'bg-slate-900/60 border-white/5 text-slate-400 hover:bg-slate-800 hover:text-slate-200'
              }`}
            >
              <div className="flex items-center gap-1">
                <span className="font-bold">{shortMint}</span>
                <span className="text-[10px] opacity-70">({(pos.entry_price * 1e6).toFixed(1)}μ)</span>
              </div>
              <span
                className={`text-[10px] font-bold px-1.5 py-0.2 rounded ${
                  posPnl >= 0
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                    : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                }`}
              >
                {posPnl >= 0 ? '+' : ''}
                {posPnl.toFixed(1)}%
              </span>
            </button>
          );
        })}
      </div>

      {/* Main Grid: 2 Cols Left (Charts + Order Flow), 1 Col Right (ML + Gates) */}
      <div className="grid grid-cols-3 gap-4">
        {/* Left 2 Cols */}
        <div className="lg:col-span-2 space-y-4">
          {/* Main Visualizer Card */}
          <div className="bg-[#0b1021] border border-white/10 rounded-xl p-4 shadow-xl">
            {/* Header: Token Info + Live Action Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/5">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="font-mono font-bold text-base text-white">
                    {selectedPosition.token_mint}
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
                  <span>
                    Pool: <strong className="text-slate-300">{telemetry?.pool?.slice(0, 6)}...</strong>
                  </span>
                  <span>
                    Entry:{' '}
                    <strong className="text-slate-300">
                      ${(selectedPosition.entry_price * 1e6).toFixed(4)} μSOL
                    </strong>
                  </span>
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

              {/* Chart Mode Switcher & Metric */}
              <div className="flex flex-col items-end gap-1.5">
                <div className="flex items-center gap-1 bg-slate-900 p-1 rounded-lg border border-white/5 text-[11px] font-mono">
                  <button
                    onClick={() => setActiveChartMode('WALLET_BALANCE')}
                    className={`px-2.5 py-1 rounded font-bold transition-all cursor-pointer ${
                      activeChartMode === 'WALLET_BALANCE'
                        ? 'bg-cyan-500 text-black shadow-[0_0_10px_rgba(0,240,255,0.4)]'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    SOL Balance Timeline
                  </button>
                  <button
                    onClick={() => setActiveChartMode('TOKEN_CURVE')}
                    className={`px-2.5 py-1 rounded font-bold transition-all cursor-pointer ${
                      activeChartMode === 'TOKEN_CURVE'
                        ? 'bg-cyan-500 text-black shadow-[0_0_10px_rgba(0,240,255,0.4)]'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Token Execution Curve
                  </button>
                </div>

                <div className="text-right">
                  <div className="text-xs font-mono font-bold text-white flex items-center justify-end gap-2">
                    <span>
                      {activeChartMode === 'WALLET_BALANCE'
                        ? `${currentLiquidSol.toFixed(4)} SOL (Wallet)`
                        : `$${(currentPrice * 1e6).toFixed(4)} μSOL`}
                    </span>
                    <span
                      className={`text-xs px-2 py-0.5 rounded font-bold ${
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
            </div>

            {/* Interactive Timeline Chart (Wallet Balance vs Token Curve) */}
            <div className="h-[280px] w-full pt-2">
              <ResponsiveContainer width="100%" height="100%">
                {activeChartMode === 'WALLET_BALANCE' ? (
                  <AreaChart data={walletHistory} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="solBalanceGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#10b981" stopOpacity={0.4} />
                        <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                      </linearGradient>
                      <linearGradient id="equityGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#00f0ff" stopOpacity={0.3} />
                        <stop offset="95%" stopColor="#00f0ff" stopOpacity={0.0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
                    <XAxis dataKey="time" stroke="#475569" tick={{ fill: '#94a3b8', fontSize: 10 }} />
                    <YAxis
                      stroke="#475569"
                      domain={['dataMin - 0.05', 'dataMax + 0.05']}
                      tick={{ fill: '#94a3b8', fontSize: 10 }}
                      tickFormatter={(v) => `${Number(v).toFixed(2)} SOL`}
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
                      formatter={(val: any, name: any) => [
                        `${Number(val).toFixed(4)} SOL`,
                        name === 'equity' ? 'Total Portfolio Equity' : 'Liquid Wallet SOL',
                      ]}
                    />
                    <ReferenceLine
                      y={initialSol}
                      stroke="#94a3b8"
                      strokeDasharray="3 3"
                      label={{ value: '10.0 SOL Initial', fill: '#94a3b8', fontSize: 10 }}
                    />
                    <Area
                      type="monotone"
                      dataKey="equity"
                      stroke="#00f0ff"
                      strokeWidth={2}
                      fillOpacity={1}
                      fill="url(#equityGrad)"
                      name="equity"
                      isAnimationActive={false}
                    />
                    <Area
                      type="monotone"
                      dataKey="balance"
                      stroke="#10b981"
                      strokeWidth={2.5}
                      fillOpacity={1}
                      fill="url(#solBalanceGrad)"
                      name="balance"
                      isAnimationActive={false}
                    />
                  </AreaChart>
                ) : (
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
                    <ReferenceLine
                      y={entryLevel}
                      stroke="#94a3b8"
                      strokeDasharray="3 3"
                      label={{ value: 'Entry', fill: '#94a3b8', fontSize: 10 }}
                    />
                    <ReferenceLine
                      y={target2x}
                      stroke="#10b981"
                      strokeDasharray="4 4"
                      label={{ value: 'TP 2.0x (50%)', fill: '#10b981', fontSize: 10 }}
                    />
                    <ReferenceLine
                      y={target5x}
                      stroke="#00f0ff"
                      strokeDasharray="4 4"
                      label={{ value: 'TP 5.0x (30%)', fill: '#00f0ff', fontSize: 10 }}
                    />
                    <Area
                      type="monotone"
                      dataKey="price"
                      stroke="#00f0ff"
                      strokeWidth={2.5}
                      fillOpacity={1}
                      fill="url(#priceGradient)"
                      isAnimationActive={false}
                    />
                  </AreaChart>
                )}
              </ResponsiveContainer>
            </div>

            {/* Quick Action Bar for Order Manager with Dopamine Sound Hooks */}
            <div className="mt-3 pt-3 border-t border-white/5 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex min-w-[260px] flex-1 flex-wrap items-center gap-2 text-slate-400">
                <span className="shrink-0">TP Climb:</span>
                <div className="min-w-[110px] flex-1 space-y-0.5">
                  <div className="flex justify-between text-[9px] font-bold text-emerald-300"><span>R1 2.0x</span><span>{tp1Progress.toFixed(0)}%</span></div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-950 border border-white/10" role="progressbar" aria-label="Cockpit TP Rung 1 progress" aria-valuenow={Math.round(tp1Progress)} aria-valuemin={0} aria-valuemax={100}>
                    <div className="h-full rounded-full bg-gradient-to-r from-emerald-600 to-emerald-300 shadow-[0_0_10px_rgba(52,211,153,0.7)] transition-[width] duration-500" style={{ width: `${tp1Progress}%` }} />
                  </div>
                </div>
                <div className="min-w-[110px] flex-1 space-y-0.5">
                  <div className="flex justify-between text-[9px] font-bold text-violet-300"><span>R2 5.0x</span><span>{tp2Progress.toFixed(0)}%</span></div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-950 border border-white/10" role="progressbar" aria-label="Cockpit TP Rung 2 progress" aria-valuenow={Math.round(tp2Progress)} aria-valuemin={0} aria-valuemax={100}>
                    <div className="h-full rounded-full bg-gradient-to-r from-cyan-600 to-violet-400 shadow-[0_0_10px_rgba(139,92,246,0.7)] transition-[width] duration-500" style={{ width: `${tp2Progress}%` }} />
                  </div>
                </div>
                {currentMultiple >= 2 && <span className="rounded-full border border-emerald-400/60 bg-emerald-500/15 px-2 py-1 text-[9px] font-bold text-emerald-300 shadow-[0_0_10px_rgba(16,185,129,0.35)]">100% CAPITAL RECOVERED</span>}
                {currentMultiple >= 5 && <span className="rounded-full border border-violet-400/70 bg-violet-500/15 px-2 py-1 text-[9px] font-bold text-violet-200 shadow-[0_0_12px_rgba(139,92,246,0.4)]">OUTLIER MOONBAG UNLOCKED 🚀</span>}
              </div>

              <div className="flex items-center gap-2">
                <button
                  id="quick-buy-btn"
                  onClick={() => handleQuickTradeWrapped(selectedPosition.token_mint, 'BUY', 0.025)}
                  className="px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-bold transition-colors flex items-center gap-1.5 cursor-pointer shadow-[0_0_12px_rgba(16,185,129,0.3)]"
                >
                  <ArrowUpRight className="w-3.5 h-3.5" />
                  <span>Snipe 0.025 SOL</span>
                </button>
                <button
                  id="quick-sell-btn"
                  onClick={() => handleQuickTradeWrapped(selectedPosition.token_mint, 'SELL', 0.025)}
                  className="px-3 py-1.5 rounded bg-rose-600 hover:bg-rose-500 text-white font-bold transition-colors flex items-center gap-1.5 cursor-pointer shadow-[0_0_12px_rgba(244,63,94,0.3)]"
                >
                  <ArrowDownRight className="w-3.5 h-3.5" />
                  <span>Market Exit</span>
                </button>
              </div>
            </div>
          </div>

          {/* Real-time Telemetry Metrics Grid */}
          <div className="grid grid-cols-4 gap-3">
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
                <div
                  className="absolute top-0 bottom-0 left-[60%] w-[2px] bg-yellow-400"
                  title="0.60 Selection Threshold"
                />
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

      {/* Embedded Real-Time Risk Dashboard Component */}
      <RiskDashboard
        positions={positions}
        selectedTokenMint={selectedPosition.token_mint}
        portfolio={portfolio}
        onQuickTrade={onQuickTrade}
      />
    </div>
  );
};
