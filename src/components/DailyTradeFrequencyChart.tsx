import React, { useState, useMemo } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  ReferenceLine,
} from 'recharts';
import {
  BarChart2,
  Layers,
  Crosshair,
  Grid as GridIcon,
  Calendar,
  Sparkles,
  Zap,
  TrendingUp,
  Activity,
  Filter,
  Info,
  Scale,
  Percent,
  CheckCircle2,
} from 'lucide-react';
import { FocusStrategyBadge } from './AgentsHubView';

export interface DailyAgentFrequency {
  day: number;
  dateLabel: string;
  displayDate: string;
  fredTrades: number;
  gregTrades: number;
  carlTrades: number;
  totalTrades: number;
  solVolumeEstimated: number;
  marketRegime: string;
  regimeType: 'CHOP' | 'TREND' | 'VOLATILITY' | 'BREAKOUT';
  notableEvent?: string;
}

// Realistic 30-day trade frequency series reflecting the three distinct algorithmic profiles:
// - Fred (Fibonacci): Low frequency / high selectivity sniper (6-22 trades/day)
// - Greg (Grid): High frequency market maker / orderbook harvester (42-92 trades/day)
// - Carl (Combined Consensus): Medium frequency ML-gated orchestrator (18-46 trades/day)
export const DAILY_TRADE_FREQUENCY_30D: DailyAgentFrequency[] = [
  { day: 1, dateLabel: 'Day 1', displayDate: 'D-30', fredTrades: 8, gregTrades: 42, carlTrades: 19, totalTrades: 69, solVolumeEstimated: 4.8, marketRegime: 'Baseline Initialization', regimeType: 'CHOP', notableEvent: 'Swarm Cold Start' },
  { day: 2, dateLabel: 'Day 2', displayDate: 'D-29', fredTrades: 14, gregTrades: 58, carlTrades: 28, totalTrades: 100, solVolumeEstimated: 7.2, marketRegime: 'Graduation Window Surge', regimeType: 'BREAKOUT' },
  { day: 3, dateLabel: 'Day 3', displayDate: 'D-28', fredTrades: 19, gregTrades: 62, carlTrades: 34, totalTrades: 115, solVolumeEstimated: 9.4, marketRegime: 'Fib 0.618 Pocket Capture', regimeType: 'TREND', notableEvent: 'Fred Snipes 2.8x Dip' },
  { day: 4, dateLabel: 'Day 4', displayDate: 'D-27', fredTrades: 6, gregTrades: 84, carlTrades: 22, totalTrades: 112, solVolumeEstimated: 8.6, marketRegime: 'Sideways AMM Chop', regimeType: 'CHOP', notableEvent: 'Greg Grid Peak Harvest' },
  { day: 5, dateLabel: 'Day 5', displayDate: 'D-26', fredTrades: 7, gregTrades: 89, carlTrades: 25, totalTrades: 121, solVolumeEstimated: 9.1, marketRegime: 'Greg 6-Tier Grid Turnover', regimeType: 'CHOP' },
  { day: 6, dateLabel: 'Day 6', displayDate: 'D-25', fredTrades: 15, gregTrades: 66, carlTrades: 33, totalTrades: 114, solVolumeEstimated: 8.9, marketRegime: 'Raydium Liquidity Migration', regimeType: 'TREND' },
  { day: 7, dateLabel: 'Day 7', displayDate: 'D-24', fredTrades: 18, gregTrades: 64, carlTrades: 42, totalTrades: 124, solVolumeEstimated: 11.2, marketRegime: 'Multi-Agent Consensus Wave', regimeType: 'BREAKOUT', notableEvent: 'Carl 94% Conviction Wave' },
  { day: 8, dateLabel: 'Day 8', displayDate: 'D-23', fredTrades: 9, gregTrades: 76, carlTrades: 26, totalTrades: 111, solVolumeEstimated: 8.3, marketRegime: 'Post-Pump Retracement', regimeType: 'VOLATILITY' },
  { day: 9, dateLabel: 'Day 9', displayDate: 'D-22', fredTrades: 17, gregTrades: 59, carlTrades: 35, totalTrades: 111, solVolumeEstimated: 9.6, marketRegime: '0.786 Golden Pocket Rebound', regimeType: 'TREND' },
  { day: 10, dateLabel: 'Day 10', displayDate: 'D-21', fredTrades: 12, gregTrades: 68, carlTrades: 31, totalTrades: 111, solVolumeEstimated: 8.7, marketRegime: 'Steady Orderflow Velocity', regimeType: 'CHOP' },
  { day: 11, dateLabel: 'Day 11', displayDate: 'D-20', fredTrades: 8, gregTrades: 82, carlTrades: 24, totalTrades: 114, solVolumeEstimated: 8.4, marketRegime: 'Flash Invalidation Test', regimeType: 'VOLATILITY' },
  { day: 12, dateLabel: 'Day 12', displayDate: 'D-19', fredTrades: 21, gregTrades: 54, carlTrades: 39, totalTrades: 114, solVolumeEstimated: 10.8, marketRegime: 'Pump.fun Graduation Rush', regimeType: 'BREAKOUT', notableEvent: 'Fred 3.5x Impulse Entry' },
  { day: 13, dateLabel: 'Day 13', displayDate: 'D-18', fredTrades: 16, gregTrades: 61, carlTrades: 36, totalTrades: 113, solVolumeEstimated: 9.9, marketRegime: 'High Capital Density Flow', regimeType: 'TREND' },
  { day: 14, dateLabel: 'Day 14', displayDate: 'D-17', fredTrades: 7, gregTrades: 92, carlTrades: 27, totalTrades: 126, solVolumeEstimated: 9.5, marketRegime: 'Tight Consolidation Range', regimeType: 'CHOP', notableEvent: '92 Grid Swaps Filled' },
  { day: 15, dateLabel: 'Day 15', displayDate: 'D-16', fredTrades: 15, gregTrades: 65, carlTrades: 34, totalTrades: 114, solVolumeEstimated: 9.8, marketRegime: 'Multi-Agent De-Risk 2.0x', regimeType: 'VOLATILITY' },
  { day: 16, dateLabel: 'Day 16', displayDate: 'D-15', fredTrades: 10, gregTrades: 71, carlTrades: 29, totalTrades: 110, solVolumeEstimated: 8.1, marketRegime: 'Solana High Gas Congestion', regimeType: 'CHOP' },
  { day: 17, dateLabel: 'Day 17', displayDate: 'D-14', fredTrades: 16, gregTrades: 58, carlTrades: 32, totalTrades: 106, solVolumeEstimated: 9.2, marketRegime: 'Harmonic 1.618 Extension', regimeType: 'TREND' },
  { day: 18, dateLabel: 'Day 18', displayDate: 'D-13', fredTrades: 18, gregTrades: 63, carlTrades: 44, totalTrades: 125, solVolumeEstimated: 12.1, marketRegime: 'Meme Liquidity Breakout', regimeType: 'BREAKOUT', notableEvent: 'Carl Syncs 3 Targets' },
  { day: 19, dateLabel: 'Day 19', displayDate: 'D-12', fredTrades: 8, gregTrades: 86, carlTrades: 26, totalTrades: 120, solVolumeEstimated: 8.8, marketRegime: 'Rangebound Volatility Band', regimeType: 'CHOP' },
  { day: 20, dateLabel: 'Day 20', displayDate: 'D-11', fredTrades: 17, gregTrades: 60, carlTrades: 35, totalTrades: 112, solVolumeEstimated: 9.7, marketRegime: 'Golden Pocket Reversal', regimeType: 'TREND' },
  { day: 21, dateLabel: 'Day 21', displayDate: 'D-10', fredTrades: 22, gregTrades: 52, carlTrades: 41, totalTrades: 115, solVolumeEstimated: 11.8, marketRegime: 'Moonbag Rung 2 Hit (5.0x)', regimeType: 'BREAKOUT', notableEvent: 'Fred 5.0x Multiplier Peak' },
  { day: 22, dateLabel: 'Day 22', displayDate: 'D-9', fredTrades: 9, gregTrades: 79, carlTrades: 23, totalTrades: 111, solVolumeEstimated: 7.9, marketRegime: 'Developer Drain Avoided', regimeType: 'VOLATILITY' },
  { day: 23, dateLabel: 'Day 23', displayDate: 'D-8', fredTrades: 14, gregTrades: 67, carlTrades: 36, totalTrades: 117, solVolumeEstimated: 10.1, marketRegime: 'Raydium Liquidity Squeeze', regimeType: 'TREND' },
  { day: 24, dateLabel: 'Day 24', displayDate: 'D-7', fredTrades: 13, gregTrades: 64, carlTrades: 38, totalTrades: 115, solVolumeEstimated: 10.4, marketRegime: 'ML Alpha Probability 0.88', regimeType: 'TREND' },
  { day: 25, dateLabel: 'Day 25', displayDate: 'D-6', fredTrades: 8, gregTrades: 88, carlTrades: 25, totalTrades: 121, solVolumeEstimated: 8.9, marketRegime: 'Inventory Neutrality Maintained', regimeType: 'CHOP' },
  { day: 26, dateLabel: 'Day 26', displayDate: 'D-5', fredTrades: 16, gregTrades: 62, carlTrades: 37, totalTrades: 115, solVolumeEstimated: 10.3, marketRegime: '0.618 Pocket Sweep', regimeType: 'TREND' },
  { day: 27, dateLabel: 'Day 27', displayDate: 'D-4', fredTrades: 15, gregTrades: 57, carlTrades: 33, totalTrades: 105, solVolumeEstimated: 9.6, marketRegime: 'Harmonic 2.618 Extension Target', regimeType: 'TREND' },
  { day: 28, dateLabel: 'Day 28', displayDate: 'D-3', fredTrades: 9, gregTrades: 91, carlTrades: 28, totalTrades: 128, solVolumeEstimated: 9.3, marketRegime: 'Greg 8-Rung Grid Spread Fill', regimeType: 'CHOP', notableEvent: '91 Grid Scalps Filled' },
  { day: 29, dateLabel: 'Day 29', displayDate: 'D-2', fredTrades: 14, gregTrades: 69, carlTrades: 43, totalTrades: 126, solVolumeEstimated: 11.5, marketRegime: 'Triple-Agent Synergy Spike', regimeType: 'BREAKOUT', notableEvent: 'Consensus Score 0.92' },
  { day: 30, dateLabel: 'Day 30', displayDate: 'Today', fredTrades: 16, gregTrades: 78, carlTrades: 38, totalTrades: 132, solVolumeEstimated: 12.4, marketRegime: 'Current Live Market State', regimeType: 'TREND', notableEvent: '132 Daily Swarm Swaps' },
];

export interface DailyTradeFrequencyChartProps {
  className?: string;
}

export const DailyTradeFrequencyChart: React.FC<DailyTradeFrequencyChartProps> = ({
  className = '',
}) => {
  const [timeframe, setTimeframe] = useState<'7D' | '14D' | '30D'>('30D');
  const [chartMode, setChartMode] = useState<'GROUPED' | 'STACKED'>('GROUPED');
  const [visibleAgents, setVisibleAgents] = useState<Record<string, boolean>>({
    fred: true,
    greg: true,
    carl: true,
  });

  const toggleAgent = (key: string) => {
    setVisibleAgents((prev) => {
      const activeCount = Object.values(prev).filter(Boolean).length;
      if (activeCount === 1 && prev[key]) return prev; // prevent zero selection
      return { ...prev, [key]: !prev[key] };
    });
  };

  const filteredData = useMemo(() => {
    let count = 30;
    if (timeframe === '7D') count = 7;
    else if (timeframe === '14D') count = 14;
    return DAILY_TRADE_FREQUENCY_30D.slice(30 - count);
  }, [timeframe]);

  // Aggregate stats across the selected timeframe
  const summaryStats = useMemo(() => {
    let fredTotal = 0;
    let gregTotal = 0;
    let carlTotal = 0;
    let grandTotal = 0;
    let totalSolVolume = 0;
    let peakDay = filteredData[0];

    filteredData.forEach((d) => {
      fredTotal += d.fredTrades;
      gregTotal += d.gregTrades;
      carlTotal += d.carlTrades;
      grandTotal += d.totalTrades;
      totalSolVolume += d.solVolumeEstimated;
      if (d.totalTrades > (peakDay?.totalTrades || 0)) {
        peakDay = d;
      }
    });

    const days = filteredData.length || 1;
    const fredAvg = +(fredTotal / days).toFixed(1);
    const gregAvg = +(gregTotal / days).toFixed(1);
    const carlAvg = +(carlTotal / days).toFixed(1);
    const swarmDailyAvg = +(grandTotal / days).toFixed(1);

    const fredSharePct = +((fredTotal / grandTotal) * 100).toFixed(1);
    const gregSharePct = +((gregTotal / grandTotal) * 100).toFixed(1);
    const carlSharePct = +((carlTotal / grandTotal) * 100).toFixed(1);

    return {
      fredTotal,
      gregTotal,
      carlTotal,
      grandTotal,
      totalSolVolume: +totalSolVolume.toFixed(1),
      fredAvg,
      gregAvg,
      carlAvg,
      swarmDailyAvg,
      fredSharePct,
      gregSharePct,
      carlSharePct,
      peakDay,
    };
  }, [filteredData]);

  // Custom Glassmorphic Tooltip for Trade Frequency
  const CustomTooltip = ({ active, payload, label }: any) => {
    if (!active || !payload || !payload.length) return null;
    const dataItem = payload[0]?.payload as DailyAgentFrequency;
    const activeDailyTotal =
      (visibleAgents.fred ? dataItem.fredTrades : 0) +
      (visibleAgents.greg ? dataItem.gregTrades : 0) +
      (visibleAgents.carl ? dataItem.carlTrades : 0);

    return (
      <div className="bg-[#090d1a]/95 backdrop-blur-md border border-white/15 rounded-xl p-3.5 shadow-2xl font-mono text-xs z-50 min-w-[270px]">
        <div className="flex items-center justify-between pb-2 mb-2 border-b border-white/10">
          <div className="flex items-center gap-1.5 font-bold text-white">
            <Calendar className="w-3.5 h-3.5 text-blue-400" />
            <span>{dataItem.dateLabel} ({dataItem.displayDate})</span>
          </div>
          <span className="text-[10px] font-bold text-slate-300 bg-white/5 px-2 py-0.5 rounded border border-white/10">
            {dataItem.totalTrades} Total Swaps
          </span>
        </div>

        <div className="space-y-2 mb-2.5">
          {visibleAgents.greg && (
            <div className="flex items-center justify-between gap-3 text-purple-300">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#a855f7]"></span>
                <span className="font-semibold">Greg (Grid):</span>
                <span className="text-[10px] text-purple-400/70 font-normal">
                  ({((dataItem.gregTrades / dataItem.totalTrades) * 100).toFixed(0)}%)
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <strong className="text-sm text-purple-200">{dataItem.gregTrades}</strong>
                <span className="text-[10px] text-slate-400">trades</span>
              </div>
            </div>
          )}

          {visibleAgents.carl && (
            <div className="flex items-center justify-between gap-3 text-emerald-300">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#10b981]"></span>
                <span className="font-semibold">Carl (Combined):</span>
                <span className="text-[10px] text-emerald-400/70 font-normal">
                  ({((dataItem.carlTrades / dataItem.totalTrades) * 100).toFixed(0)}%)
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <strong className="text-sm text-emerald-200">{dataItem.carlTrades}</strong>
                <span className="text-[10px] text-slate-400">trades</span>
              </div>
            </div>
          )}

          {visibleAgents.fred && (
            <div className="flex items-center justify-between gap-3 text-amber-300">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#f59e0b]"></span>
                <span className="font-semibold">Fred (Fibonacci):</span>
                <span className="text-[10px] text-amber-400/70 font-normal">
                  ({((dataItem.fredTrades / dataItem.totalTrades) * 100).toFixed(0)}%)
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <strong className="text-sm text-amber-200">{dataItem.fredTrades}</strong>
                <span className="text-[10px] text-slate-400">trades</span>
              </div>
            </div>
          )}
        </div>

        <div className="pt-2 border-t border-white/10 space-y-1 text-[11px]">
          <div className="flex items-center justify-between text-slate-300">
            <span className="text-slate-400">Est. 24h Swarm Volume:</span>
            <span className="text-cyan-300 font-semibold">{dataItem.solVolumeEstimated} SOL</span>
          </div>
          <div className="flex items-center justify-between text-slate-300">
            <span className="text-slate-400">Market Regime:</span>
            <span className="text-slate-200 font-medium">{dataItem.marketRegime}</span>
          </div>
        </div>

        {dataItem.notableEvent && (
          <div className="mt-2 px-2 py-1 rounded bg-amber-500/10 border border-amber-500/20 text-amber-300 text-[10px] flex items-center gap-1.5">
            <Sparkles className="w-3 h-3 text-amber-400 shrink-0" />
            <span className="font-semibold">{dataItem.notableEvent}</span>
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      id="daily-trade-frequency-container"
      className={`bg-[#0e1526] border border-white/10 rounded-xl p-5 space-y-5 ${className}`}
    >
      {/* Header & Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-white/10">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <BarChart2 className="w-5 h-5 text-blue-400" />
            <h3 className="font-bold text-white text-base tracking-tight">
              30-Day Daily Trade Frequency & Strategy Volume Analysis
            </h3>
            <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-blue-500/20 text-blue-300 border border-blue-500/40">
              TRIPARTITE SWARM FREQUENCY
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Visualizing distinct daily execution volumes: High-Frequency Grid MM (Emerald), ML Alpha Director (Purple), and Selective Fibonacci Sniper (Blue).
          </p>
        </div>

        {/* Action Controls: Chart Mode & Timeframe */}
        <div className="flex items-center gap-2.5 flex-wrap">
          {/* Grouped vs Stacked Toggle */}
          <div className="flex items-center bg-[#090d1a] border border-white/10 rounded-lg p-1 text-xs font-mono">
            <button
              onClick={() => setChartMode('GROUPED')}
              className={`px-2.5 py-1 rounded transition-all font-semibold ${
                chartMode === 'GROUPED'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
              title="Side-by-side comparative bars for each strategy"
            >
              Grouped
            </button>
            <button
              onClick={() => setChartMode('STACKED')}
              className={`px-2.5 py-1 rounded transition-all font-semibold ${
                chartMode === 'STACKED'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
              title="Stacked bars showing total daily swarm throughput"
            >
              Stacked
            </button>
          </div>

          {/* Timeframe Selector */}
          <div className="flex items-center bg-[#090d1a] border border-white/10 rounded-lg p-1 text-xs font-mono">
            {(['7D', '14D', '30D'] as const).map((tf) => (
              <button
                key={tf}
                onClick={() => setTimeframe(tf)}
                className={`px-2.5 py-1 rounded transition-all font-bold ${
                  timeframe === tf
                    ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {tf}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Agent Filter Toggles */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 bg-[#090d1a] p-3 rounded-lg border border-white/5 text-xs font-mono">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-slate-400 text-[11px] font-medium flex items-center gap-1">
            <Filter className="w-3.5 h-3.5 text-slate-400" /> Filter Series:
          </span>

          {/* Fred Filter (Fibonacci - Amber) */}
          <button
            onClick={() => toggleAgent('fred')}
            className={`px-2.5 py-1 rounded-md border flex items-center gap-1.5 transition-all ${
              visibleAgents.fred
                ? 'bg-amber-500/20 text-amber-300 border-amber-500/50 shadow-sm'
                : 'bg-white/5 text-slate-500 border-white/5 opacity-50 hover:opacity-80'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-amber-400"></span>
            <span className="font-bold">Fred</span>
            <span className="text-[10px] text-amber-300/80">(Fibonacci: ~{summaryStats.fredAvg}/d)</span>
          </button>

          {/* Greg Filter (Grid - Purple) */}
          <button
            onClick={() => toggleAgent('greg')}
            className={`px-2.5 py-1 rounded-md border flex items-center gap-1.5 transition-all ${
              visibleAgents.greg
                ? 'bg-purple-500/20 text-purple-300 border-purple-500/50 shadow-sm'
                : 'bg-white/5 text-slate-500 border-white/5 opacity-50 hover:opacity-80'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-purple-400"></span>
            <span className="font-bold">Greg</span>
            <span className="text-[10px] text-purple-300/80">(Grid MM: ~{summaryStats.gregAvg}/d)</span>
          </button>

          {/* Carl Filter (Combined - Emerald) */}
          <button
            onClick={() => toggleAgent('carl')}
            className={`px-2.5 py-1 rounded-md border flex items-center gap-1.5 transition-all ${
              visibleAgents.carl
                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50 shadow-sm'
                : 'bg-white/5 text-slate-500 border-white/5 opacity-50 hover:opacity-80'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
            <span className="font-bold">Carl</span>
            <span className="text-[10px] text-emerald-300/80">(Combined ML: ~{summaryStats.carlAvg}/d)</span>
          </button>
        </div>

        {/* Quick Volume Ratio Pill */}
        <div className="flex items-center gap-2 text-[11px] text-slate-400 bg-white/5 px-2.5 py-1 rounded border border-white/5">
          <Scale className="w-3.5 h-3.5 text-cyan-400" />
          <span>Volume Ratio:</span>
          <span className="text-purple-400 font-bold">{summaryStats.gregSharePct}% Grid</span>
          <span className="text-slate-600">|</span>
          <span className="text-emerald-400 font-bold">{summaryStats.carlSharePct}% Combined</span>
          <span className="text-slate-600">|</span>
          <span className="text-amber-400 font-bold">{summaryStats.fredSharePct}% Fib</span>
        </div>
      </div>

      {/* Main Bar Chart Container */}
      <div className="w-full h-80 pt-2 pb-1 relative">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={filteredData}
            margin={{ top: 12, right: 12, left: -10, bottom: 4 }}
            barCategoryGap={chartMode === 'GROUPED' ? '18%' : '25%'}
            barGap={2}
          >
            <defs>
              {/* Fred Fibonacci Gradient (Amber) */}
              <linearGradient id="freqGradFred" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#fbbf24" stopOpacity={0.95} />
                <stop offset="100%" stopColor="#d97706" stopOpacity={0.7} />
              </linearGradient>
              {/* Greg Grid Gradient (Purple) */}
              <linearGradient id="freqGradGreg" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#c084fc" stopOpacity={0.95} />
                <stop offset="100%" stopColor="#7e22ce" stopOpacity={0.7} />
              </linearGradient>
              {/* Carl Combined Gradient (Emerald) */}
              <linearGradient id="freqGradCarl" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#34d399" stopOpacity={0.95} />
                <stop offset="100%" stopColor="#059669" stopOpacity={0.7} />
              </linearGradient>
            </defs>

            <CartesianGrid strokeDasharray="3 3" stroke="#ffffff10" vertical={false} />
            <XAxis
              dataKey="displayDate"
              stroke="#64748b"
              fontSize={11}
              fontFamily="monospace"
              tickLine={false}
              axisLine={{ stroke: '#ffffff15' }}
            />
            <YAxis
              stroke="#64748b"
              fontSize={11}
              fontFamily="monospace"
              tickLine={false}
              axisLine={{ stroke: '#ffffff15' }}
              label={{
                value: 'Trades / Day',
                angle: -90,
                position: 'insideLeft',
                offset: 16,
                fill: '#94a3b8',
                fontSize: 10,
                fontFamily: 'monospace',
              }}
            />
            <Tooltip content={<CustomTooltip />} />

            {/* Average Swarm Activity Reference Line */}
            {chartMode === 'STACKED' && (
              <ReferenceLine
                y={summaryStats.swarmDailyAvg}
                stroke="#38bdf8"
                strokeDasharray="4 4"
                label={{
                  value: `Avg: ${summaryStats.swarmDailyAvg}/d`,
                  fill: '#38bdf8',
                  fontSize: 10,
                  fontFamily: 'monospace',
                  position: 'top',
                }}
              />
            )}

            {/* Greg - Grid MM Bar (Purple) */}
            {visibleAgents.greg && (
              <Bar
                dataKey="gregTrades"
                name="Greg (Grid MM)"
                fill="url(#freqGradGreg)"
                stroke="#a855f7"
                strokeWidth={1}
                stackId={chartMode === 'STACKED' ? 'swarm' : undefined}
                radius={chartMode === 'STACKED' ? [0, 0, 0, 0] : [4, 4, 0, 0]}
              />
            )}

            {/* Carl - Combined ML Bar (Emerald) */}
            {visibleAgents.carl && (
              <Bar
                dataKey="carlTrades"
                name="Carl (Combined Consensus)"
                fill="url(#freqGradCarl)"
                stroke="#10b981"
                strokeWidth={1}
                stackId={chartMode === 'STACKED' ? 'swarm' : undefined}
                radius={chartMode === 'STACKED' ? [0, 0, 0, 0] : [4, 4, 0, 0]}
              />
            )}

            {/* Fred - Fibonacci Sniper Bar (Amber) */}
            {visibleAgents.fred && (
              <Bar
                dataKey="fredTrades"
                name="Fred (Fibonacci Sniper)"
                fill="url(#freqGradFred)"
                stroke="#f59e0b"
                strokeWidth={1}
                stackId={chartMode === 'STACKED' ? 'swarm' : undefined}
                radius={chartMode === 'STACKED' ? [4, 4, 0, 0] : [4, 4, 0, 0]}
              />
            )}
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* Comparative Summary Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 font-mono">
        {/* Total Swarm Trades Card */}
        <div className="bg-[#090d1a] border border-white/10 rounded-lg p-3.5 space-y-1">
          <div className="flex items-center justify-between text-slate-400 text-xs">
            <span className="flex items-center gap-1.5 text-slate-300">
              <Zap className="w-3.5 h-3.5 text-amber-400" />
              Total Swarm Volume
            </span>
            <span className="text-[10px] text-slate-500">{timeframe}</span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-xl font-bold text-white">{summaryStats.grandTotal.toLocaleString()}</span>
            <span className="text-xs text-slate-400">swaps</span>
          </div>
          <div className="flex items-center justify-between text-[11px] pt-1 border-t border-white/5 text-slate-400">
            <span>Daily Mean:</span>
            <span className="text-cyan-400 font-bold">{summaryStats.swarmDailyAvg} / day</span>
          </div>
        </div>

        {/* Greg (Grid MM) Stat Card */}
        <div className="bg-[#090d1a] border border-purple-500/30 rounded-lg p-3.5 space-y-1 bg-purple-950/10">
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 text-purple-300 font-bold">
              <GridIcon className="w-3.5 h-3.5 text-purple-400" />
              Greg (Grid MM)
            </span>
            <span className="text-[10px] text-purple-400 bg-purple-500/10 px-1.5 py-0.2 rounded border border-purple-500/20">
              {summaryStats.gregSharePct}% Vol
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-xl font-bold text-purple-300">{summaryStats.gregTotal.toLocaleString()}</span>
            <span className="text-xs text-slate-400">trades</span>
          </div>
          <div className="flex items-center justify-between text-[11px] pt-1 border-t border-white/5 text-slate-400">
            <span>Avg Frequency:</span>
            <span className="text-purple-400 font-bold">{summaryStats.gregAvg} / day</span>
          </div>
        </div>

        {/* Carl (Combined ML) Stat Card */}
        <div className="bg-[#090d1a] border border-emerald-500/30 rounded-lg p-3.5 space-y-1 bg-emerald-950/10">
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 text-emerald-300 font-bold">
              <Layers className="w-3.5 h-3.5 text-emerald-400" />
              Carl (Combined ML)
            </span>
            <span className="text-[10px] text-emerald-400 bg-emerald-500/10 px-1.5 py-0.2 rounded border border-emerald-500/20">
              {summaryStats.carlSharePct}% Vol
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-xl font-bold text-emerald-300">{summaryStats.carlTotal.toLocaleString()}</span>
            <span className="text-xs text-slate-400">trades</span>
          </div>
          <div className="flex items-center justify-between text-[11px] pt-1 border-t border-white/5 text-slate-400">
            <span>Avg Frequency:</span>
            <span className="text-emerald-400 font-bold">{summaryStats.carlAvg} / day</span>
          </div>
        </div>

        {/* Fred (Fibonacci Sniper) Stat Card */}
        <div className="bg-[#090d1a] border border-amber-500/30 rounded-lg p-3.5 space-y-1 bg-amber-950/10">
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 text-amber-300 font-bold">
              <Crosshair className="w-3.5 h-3.5 text-amber-400" />
              Fred (Fibonacci)
            </span>
            <span className="text-[10px] text-amber-400 bg-amber-500/10 px-1.5 py-0.2 rounded border border-amber-500/20">
              {summaryStats.fredSharePct}% Vol
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-xl font-bold text-amber-300">{summaryStats.fredTotal.toLocaleString()}</span>
            <span className="text-xs text-slate-400">trades</span>
          </div>
          <div className="flex items-center justify-between text-[11px] pt-1 border-t border-white/5 text-slate-400">
            <span>Avg Frequency:</span>
            <span className="text-amber-400 font-bold">{summaryStats.fredAvg} / day</span>
          </div>
        </div>
      </div>

      {/* Architectural Context: Why Strategy Frequencies Differ */}
      <div className="p-4 rounded-xl bg-gradient-to-r from-amber-950/20 via-slate-900/60 to-purple-950/20 border border-white/10 text-xs space-y-2.5">
        <div className="flex items-center gap-2 text-white font-semibold">
          <Info className="w-4 h-4 text-cyan-400 shrink-0" />
          <span>Strategic Execution Mechanics & Trade Volume Divergence</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-slate-300 text-[11px] leading-relaxed">
          <div className="p-2.5 rounded-lg bg-amber-500/5 border border-amber-500/20 space-y-1">
            <div className="flex items-center gap-1.5 text-amber-300 font-bold">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400"></span>
              <span>Fred (Fibonacci Sniper - ~12/d)</span>
            </div>
            <p className="text-slate-400">
              Low frequency by design. Waits patiently for sharp price retracements into the <strong>0.618–0.786 Golden Pocket</strong> with volume exhaustion before executing single high-conviction sniper orders.
            </p>
          </div>

          <div className="p-2.5 rounded-lg bg-purple-500/5 border border-purple-500/20 space-y-1">
            <div className="flex items-center gap-1.5 text-purple-300 font-bold">
              <span className="w-1.5 h-1.5 rounded-full bg-purple-400"></span>
              <span>Greg (Grid MM - ~65/d)</span>
            </div>
            <p className="text-slate-400">
              High frequency market maker. Continually opens and closes <strong>6 to 8 geometric price grid tiers</strong>, scalping micro-spreads and liquidity rebate fees during sideways consolidation chop.
            </p>
          </div>

          <div className="p-2.5 rounded-lg bg-emerald-500/5 border border-emerald-500/20 space-y-1">
            <div className="flex items-center gap-1.5 text-emerald-300 font-bold">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
              <span>Carl (Combined ML - ~31/d)</span>
            </div>
            <p className="text-slate-400">
              Medium frequency signal gatekeeper. Filters out low-confidence market noise, synthesizes sub-agent signals with <strong>RF-8Feat ML predictions</strong>, and dispatches capital only on consensus $\ge 0.60$.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
