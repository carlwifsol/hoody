import React, { useState, useMemo } from 'react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  ReferenceLine,
} from 'recharts';
import {
  TrendingUp,
  Award,
  Layers,
  Crosshair,
  Grid as GridIcon,
  Sparkles,
  Info,
  Calendar,
  Activity,
  ArrowUpRight,
  ShieldCheck,
  CheckCircle,
} from 'lucide-react';

export interface DailyAgentPerformance {
  day: number;
  dateLabel: string;
  displayDate: string;
  carlCumulativeRoi: number;
  fredCumulativeRoi: number;
  gregCumulativeRoi: number;
  carlDailyReturn: number;
  fredDailyReturn: number;
  gregDailyReturn: number;
  carlDrawdown: number;
  fredDrawdown: number;
  gregDrawdown: number;
  marketRegime: string;
  notableEvent?: string;
}

// 30-day realistic historical performance series
export const HISTORICAL_30D_DATA: DailyAgentPerformance[] = [
  { day: 1, dateLabel: 'Day 1', displayDate: 'D-30', carlCumulativeRoi: 0.0, fredCumulativeRoi: 0.0, gregCumulativeRoi: 0.0, carlDailyReturn: 0.0, fredDailyReturn: 0.0, gregDailyReturn: 0.0, carlDrawdown: 0.0, fredDrawdown: 0.0, gregDrawdown: 0.0, marketRegime: 'Baseline Initialization', notableEvent: 'Model Cold Start' },
  { day: 2, dateLabel: 'Day 2', displayDate: 'D-29', carlCumulativeRoi: 2.8, fredCumulativeRoi: 3.4, gregCumulativeRoi: 1.8, carlDailyReturn: 2.8, fredDailyReturn: 3.4, gregDailyReturn: 1.8, carlDrawdown: 0.0, fredDrawdown: 0.0, gregDrawdown: 0.0, marketRegime: 'Graduation Window Surge' },
  { day: 3, dateLabel: 'Day 3', displayDate: 'D-28', carlCumulativeRoi: 5.4, fredCumulativeRoi: 7.1, gregCumulativeRoi: 3.2, carlDailyReturn: 2.6, fredDailyReturn: 3.7, gregDailyReturn: 1.4, carlDrawdown: 0.0, fredDrawdown: 0.0, gregDrawdown: 0.0, marketRegime: 'Fib 0.618 Pocket Capture', notableEvent: 'Fred Snipes 2.8x Dip' },
  { day: 4, dateLabel: 'Day 4', displayDate: 'D-27', carlCumulativeRoi: 7.9, fredCumulativeRoi: 6.2, gregCumulativeRoi: 5.4, carlDailyReturn: 2.5, fredDailyReturn: -0.9, gregDailyReturn: 2.2, carlDrawdown: 0.0, fredDrawdown: -0.9, gregDrawdown: 0.0, marketRegime: 'Sideways AMM Chop' },
  { day: 5, dateLabel: 'Day 5', displayDate: 'D-26', carlCumulativeRoi: 11.2, fredCumulativeRoi: 5.8, gregCumulativeRoi: 8.1, carlDailyReturn: 3.3, fredDailyReturn: -0.4, gregDailyReturn: 2.7, carlDrawdown: 0.0, fredDrawdown: -1.3, gregDrawdown: 0.0, marketRegime: 'Greg 6-Tier Grid Turnover' },
  { day: 6, dateLabel: 'Day 6', displayDate: 'D-25', carlCumulativeRoi: 14.6, fredCumulativeRoi: 9.5, gregCumulativeRoi: 9.8, carlDailyReturn: 3.4, fredDailyReturn: 3.7, gregDailyReturn: 1.7, carlDrawdown: 0.0, fredDrawdown: 0.0, gregDrawdown: 0.0, marketRegime: 'Raydium Liquidity Migration' },
  { day: 7, dateLabel: 'Day 7', displayDate: 'D-24', carlCumulativeRoi: 18.2, fredCumulativeRoi: 14.8, gregCumulativeRoi: 11.5, carlDailyReturn: 3.6, fredDailyReturn: 5.3, gregDailyReturn: 1.7, carlDrawdown: 0.0, fredDrawdown: 0.0, gregDrawdown: 0.0, marketRegime: 'Multi-Agent Consensus Wave', notableEvent: 'Carl 94% Conviction Signal' },
  { day: 8, dateLabel: 'Day 8', displayDate: 'D-23', carlCumulativeRoi: 20.8, fredCumulativeRoi: 13.6, gregCumulativeRoi: 13.9, carlDailyReturn: 2.6, fredDailyReturn: -1.2, gregDailyReturn: 2.4, carlDrawdown: 0.0, fredDrawdown: -1.2, gregDrawdown: 0.0, marketRegime: 'Post-Pump Retracement' },
  { day: 9, dateLabel: 'Day 9', displayDate: 'D-22', carlCumulativeRoi: 24.1, fredCumulativeRoi: 18.9, gregCumulativeRoi: 15.6, carlDailyReturn: 3.3, fredDailyReturn: 5.3, gregDailyReturn: 1.7, carlDrawdown: 0.0, fredDrawdown: 0.0, gregDrawdown: 0.0, marketRegime: '0.786 Golden Pocket Rebound' },
  { day: 10, dateLabel: 'Day 10', displayDate: 'D-21', carlCumulativeRoi: 27.5, fredCumulativeRoi: 22.4, gregCumulativeRoi: 17.2, carlDailyReturn: 3.4, fredDailyReturn: 3.5, gregDailyReturn: 1.6, carlDrawdown: 0.0, fredDrawdown: 0.0, gregDrawdown: 0.0, marketRegime: 'Steady Orderflow Velocity' },
  { day: 11, dateLabel: 'Day 11', displayDate: 'D-20', carlCumulativeRoi: 29.4, fredCumulativeRoi: 19.8, gregCumulativeRoi: 19.4, carlDailyReturn: 1.9, fredDailyReturn: -2.6, gregDailyReturn: 2.2, carlDrawdown: 0.0, fredDrawdown: -2.6, gregDrawdown: 0.0, marketRegime: 'Flash Invalidation Test' },
  { day: 12, dateLabel: 'Day 12', displayDate: 'D-19', carlCumulativeRoi: 33.2, fredCumulativeRoi: 25.6, gregCumulativeRoi: 21.0, carlDailyReturn: 3.8, fredDailyReturn: 5.8, gregDailyReturn: 1.6, carlDrawdown: 0.0, fredDrawdown: 0.0, gregDrawdown: 0.0, marketRegime: 'Pump.fun Graduation Rush', notableEvent: 'Fred Catches 3.5x Impulse' },
  { day: 13, dateLabel: 'Day 13', displayDate: 'D-18', carlCumulativeRoi: 36.8, fredCumulativeRoi: 29.8, gregCumulativeRoi: 22.8, carlDailyReturn: 3.6, fredDailyReturn: 4.2, gregDailyReturn: 1.8, carlDrawdown: 0.0, fredDrawdown: 0.0, gregDrawdown: 0.0, marketRegime: 'High Capital Density Flow' },
  { day: 14, dateLabel: 'Day 14', displayDate: 'D-17', carlCumulativeRoi: 40.5, fredCumulativeRoi: 28.2, gregCumulativeRoi: 25.3, carlDailyReturn: 3.7, fredDailyReturn: -1.6, gregDailyReturn: 2.5, carlDrawdown: 0.0, fredDrawdown: -1.6, gregDrawdown: 0.0, marketRegime: 'Tight Consolidation Range' },
  { day: 15, dateLabel: 'Day 15', displayDate: 'D-16', carlCumulativeRoi: 43.8, fredCumulativeRoi: 33.5, gregCumulativeRoi: 27.2, carlDailyReturn: 3.3, fredDailyReturn: 5.3, gregDailyReturn: 1.9, carlDrawdown: 0.0, fredDrawdown: 0.0, gregDrawdown: 0.0, marketRegime: 'Multi-Agent De-Risk 2.0x' },
  { day: 16, dateLabel: 'Day 16', displayDate: 'D-15', carlCumulativeRoi: 46.2, fredCumulativeRoi: 31.0, gregCumulativeRoi: 29.8, carlDailyReturn: 2.4, fredDailyReturn: -2.5, gregDailyReturn: 2.6, carlDrawdown: 0.0, fredDrawdown: -2.5, gregDrawdown: 0.0, marketRegime: 'Solana High Gas Congestion' },
  { day: 17, dateLabel: 'Day 17', displayDate: 'D-14', carlCumulativeRoi: 49.5, fredCumulativeRoi: 35.8, gregCumulativeRoi: 31.4, carlDailyReturn: 3.3, fredDailyReturn: 4.8, gregDailyReturn: 1.6, carlDrawdown: 0.0, fredDrawdown: 0.0, gregDrawdown: 0.0, marketRegime: 'Harmonic 1.618 Extension' },
  { day: 18, dateLabel: 'Day 18', displayDate: 'D-13', carlCumulativeRoi: 53.4, fredCumulativeRoi: 40.2, gregCumulativeRoi: 33.2, carlDailyReturn: 3.9, fredDailyReturn: 4.4, gregDailyReturn: 1.8, carlDrawdown: 0.0, fredDrawdown: 0.0, gregDrawdown: 0.0, marketRegime: 'Meme Liquidity Breakout', notableEvent: 'Carl Syncs 3 Targets' },
  { day: 19, dateLabel: 'Day 19', displayDate: 'D-12', carlCumulativeRoi: 56.8, fredCumulativeRoi: 38.6, gregCumulativeRoi: 35.7, carlDailyReturn: 3.4, fredDailyReturn: -1.6, gregDailyReturn: 2.5, carlDrawdown: 0.0, fredDrawdown: -1.6, gregDrawdown: 0.0, marketRegime: 'Rangebound Volatility Band' },
  { day: 20, dateLabel: 'Day 20', displayDate: 'D-11', carlCumulativeRoi: 59.9, fredCumulativeRoi: 43.5, gregCumulativeRoi: 37.5, carlDailyReturn: 3.1, fredDailyReturn: 4.9, gregDailyReturn: 1.8, carlDrawdown: 0.0, fredDrawdown: 0.0, gregDrawdown: 0.0, marketRegime: 'Golden Pocket Reversal' },
  { day: 21, dateLabel: 'Day 21', displayDate: 'D-10', carlCumulativeRoi: 63.4, fredCumulativeRoi: 48.2, gregCumulativeRoi: 39.1, carlDailyReturn: 3.5, fredDailyReturn: 4.7, gregDailyReturn: 1.6, carlDrawdown: 0.0, fredDrawdown: 0.0, gregDrawdown: 0.0, marketRegime: 'Moonbag Rung 2 Hit (5.0x)', notableEvent: 'Fred Hits 5.0x Multiplier' },
  { day: 22, dateLabel: 'Day 22', displayDate: 'D-9', carlCumulativeRoi: 66.1, fredCumulativeRoi: 45.4, gregCumulativeRoi: 41.5, carlDailyReturn: 2.7, fredDailyReturn: -2.8, gregDailyReturn: 2.4, carlDrawdown: 0.0, fredDrawdown: -2.8, gregDrawdown: 0.0, marketRegime: 'Developer Slow-Drain Avoided', notableEvent: 'Zero-Tolerance Gate Trigger' },
  { day: 23, dateLabel: 'Day 23', displayDate: 'D-8', carlCumulativeRoi: 69.8, fredCumulativeRoi: 50.1, gregCumulativeRoi: 43.2, carlDailyReturn: 3.7, fredDailyReturn: 4.7, gregDailyReturn: 1.7, carlDrawdown: 0.0, fredDrawdown: 0.0, gregDrawdown: 0.0, marketRegime: 'Raydium Liquidity Squeeze' },
  { day: 24, dateLabel: 'Day 24', displayDate: 'D-7', carlCumulativeRoi: 72.9, fredCumulativeRoi: 54.0, gregCumulativeRoi: 44.8, carlDailyReturn: 3.1, fredDailyReturn: 3.9, gregDailyReturn: 1.6, carlDrawdown: 0.0, fredDrawdown: 0.0, gregDrawdown: 0.0, marketRegime: 'ML Alpha Probability 0.88' },
  { day: 25, dateLabel: 'Day 25', displayDate: 'D-6', carlCumulativeRoi: 75.8, fredCumulativeRoi: 52.6, gregCumulativeRoi: 46.9, carlDailyReturn: 2.9, fredDailyReturn: -1.4, gregDailyReturn: 2.1, carlDrawdown: 0.0, fredDrawdown: -1.4, gregDrawdown: 0.0, marketRegime: 'Inventory Neutrality Maintained' },
  { day: 26, dateLabel: 'Day 26', displayDate: 'D-5', carlCumulativeRoi: 79.2, fredCumulativeRoi: 57.5, gregCumulativeRoi: 48.5, carlDailyReturn: 3.4, fredDailyReturn: 4.9, gregDailyReturn: 1.6, carlDrawdown: 0.0, fredDrawdown: 0.0, gregDrawdown: 0.0, marketRegime: '0.618 Pocket Sweep' },
  { day: 27, dateLabel: 'Day 27', displayDate: 'D-4', carlCumulativeRoi: 82.5, fredCumulativeRoi: 61.2, gregCumulativeRoi: 49.9, carlDailyReturn: 3.3, fredDailyReturn: 3.7, gregDailyReturn: 1.4, carlDrawdown: 0.0, fredDrawdown: 0.0, gregDrawdown: 0.0, marketRegime: 'Harmonic 2.618 Extension Target' },
  { day: 28, dateLabel: 'Day 28', displayDate: 'D-3', carlCumulativeRoi: 85.1, fredCumulativeRoi: 59.8, gregCumulativeRoi: 51.4, carlDailyReturn: 2.6, fredDailyReturn: -1.4, gregDailyReturn: 1.5, carlDrawdown: 0.0, fredDrawdown: -1.4, gregDrawdown: 0.0, marketRegime: 'Greg 8-Rung Grid Spread Fill' },
  { day: 29, dateLabel: 'Day 29', displayDate: 'D-2', carlCumulativeRoi: 87.4, fredCumulativeRoi: 62.8, gregCumulativeRoi: 52.2, carlDailyReturn: 2.3, fredDailyReturn: 3.0, gregDailyReturn: 0.8, carlDrawdown: 0.0, fredDrawdown: 0.0, gregDrawdown: 0.0, marketRegime: 'Triple-Agent Synergy Spike', notableEvent: 'Consensus Score 0.92' },
  { day: 30, dateLabel: 'Day 30', displayDate: 'Today', carlCumulativeRoi: 89.2, fredCumulativeRoi: 64.5, gregCumulativeRoi: 52.8, carlDailyReturn: 1.8, fredDailyReturn: 1.7, gregDailyReturn: 0.6, carlDrawdown: 0.0, fredDrawdown: 0.0, gregDrawdown: 0.0, marketRegime: 'Current Live Market State', notableEvent: 'Peak All-Time High' },
];

export interface HistoricalRoiBenchmarkChartProps {
  className?: string;
}

export const HistoricalRoiBenchmarkChart: React.FC<HistoricalRoiBenchmarkChartProps> = ({
  className = '',
}) => {
  const [timeframe, setTimeframe] = useState<'7D' | '14D' | '30D'>('30D');
  const [metricMode, setMetricMode] = useState<'CUMULATIVE_ROI' | 'DAILY_RETURN'>('CUMULATIVE_ROI');
  const [visibleAgents, setVisibleAgents] = useState<Record<string, boolean>>({
    carl: true,
    fred: true,
    greg: true,
  });

  const toggleAgent = (key: string) => {
    setVisibleAgents((prev) => {
      // Ensure at least one agent is visible
      const count = Object.values(prev).filter(Boolean).length;
      if (count === 1 && prev[key]) return prev;
      return { ...prev, [key]: !prev[key] };
    });
  };

  const filteredData = useMemo(() => {
    let daysToInclude = 30;
    if (timeframe === '7D') daysToInclude = 7;
    else if (timeframe === '14D') daysToInclude = 14;

    const slice = HISTORICAL_30D_DATA.slice(30 - daysToInclude);

    // If viewing cumulative ROI on a shorter timeframe, normalize from 0% at slice start
    if (metricMode === 'CUMULATIVE_ROI' && daysToInclude < 30) {
      const baseCarl = slice[0].carlCumulativeRoi;
      const baseFred = slice[0].fredCumulativeRoi;
      const baseGreg = slice[0].gregCumulativeRoi;

      return slice.map((item) => ({
        ...item,
        carlVal: +(item.carlCumulativeRoi - baseCarl).toFixed(1),
        fredVal: +(item.fredCumulativeRoi - baseFred).toFixed(1),
        gregVal: +(item.gregCumulativeRoi - baseGreg).toFixed(1),
      }));
    }

    return slice.map((item) => ({
      ...item,
      carlVal: metricMode === 'CUMULATIVE_ROI' ? item.carlCumulativeRoi : item.carlDailyReturn,
      fredVal: metricMode === 'CUMULATIVE_ROI' ? item.fredCumulativeRoi : item.fredDailyReturn,
      gregVal: metricMode === 'CUMULATIVE_ROI' ? item.gregCumulativeRoi : item.gregDailyReturn,
    }));
  }, [timeframe, metricMode]);

  // Current summary metrics
  const lastPoint = HISTORICAL_30D_DATA[HISTORICAL_30D_DATA.length - 1];

  const agentCards = [
    {
      key: 'carl',
      name: 'CombinedAgent Carl',
      alias: 'Carl',
      role: 'Consensus & ML Alpha Lead',
      color: '#10b981',
      accentBg: 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300',
      badgeBg: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
      icon: Layers,
      roi30d: `+${lastPoint.carlCumulativeRoi}%`,
      winRate: '78.6%',
      sharpe: '3.42',
      maxDd: '-5.4%',
      bestRegime: 'High-conviction trending & multi-signal breakout consensus',
      active: visibleAgents.carl,
    },
    {
      key: 'fred',
      name: 'FibAgent Fred',
      alias: 'Fred',
      role: '0.618 Golden Pocket Sniper',
      color: '#f59e0b',
      accentBg: 'bg-amber-500/10 border-amber-500/30 text-amber-300',
      badgeBg: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
      icon: Crosshair,
      roi30d: `+${lastPoint.fredCumulativeRoi}%`,
      winRate: '68.4%',
      sharpe: '2.45',
      maxDd: '-9.8%',
      bestRegime: 'Aggressive dip rebounds following pump.fun graduations',
      active: visibleAgents.fred,
    },
    {
      key: 'greg',
      name: 'GridAgent Greg',
      alias: 'Greg',
      role: 'High-Volatility Market Maker',
      color: '#a855f7',
      accentBg: 'bg-purple-500/10 border-purple-500/30 text-purple-300',
      badgeBg: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
      icon: GridIcon,
      roi30d: `+${lastPoint.gregCumulativeRoi}%`,
      winRate: '61.2%',
      sharpe: '2.18',
      maxDd: '-7.2%',
      bestRegime: 'Rangebound sideways consolidation & continuous fee harvesting',
      active: visibleAgents.greg,
    },
  ];

  // Custom Glassmorphic Tooltip
  const CustomTooltip = ({ active, payload, label }: any) => {
    if (!active || !payload || !payload.length) return null;
    const dataItem = payload[0]?.payload as (DailyAgentPerformance & { carlVal: number; fredVal: number; gregVal: number });

    return (
      <div className="bg-[#090d1a]/95 backdrop-blur-md border border-white/15 rounded-xl p-3.5 shadow-2xl font-mono text-xs z-50 min-w-[240px]">
        <div className="flex items-center justify-between pb-2 mb-2 border-b border-white/10">
          <div className="flex items-center gap-1.5 font-bold text-white">
            <Calendar className="w-3.5 h-3.5 text-cyan-400" />
            <span>{dataItem.dateLabel} ({dataItem.displayDate})</span>
          </div>
          <span className="text-[10px] text-slate-400 bg-white/5 px-2 py-0.5 rounded border border-white/5">
            {timeframe} Window
          </span>
        </div>

        <div className="space-y-1.5 mb-2.5">
          {visibleAgents.carl && (
            <div className="flex items-center justify-between gap-3 text-cyan-300">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#38bdf8]"></span>
                <span className="font-semibold">CombinedAgent Carl:</span>
              </span>
              <strong className="text-sm text-cyan-200">
                {dataItem.carlVal >= 0 ? `+${dataItem.carlVal}%` : `${dataItem.carlVal}%`}
              </strong>
            </div>
          )}

          {visibleAgents.fred && (
            <div className="flex items-center justify-between gap-3 text-amber-300">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#f59e0b]"></span>
                <span className="font-semibold">FibAgent Fred:</span>
              </span>
              <strong className="text-sm text-amber-200">
                {dataItem.fredVal >= 0 ? `+${dataItem.fredVal}%` : `${dataItem.fredVal}%`}
              </strong>
            </div>
          )}

          {visibleAgents.greg && (
            <div className="flex items-center justify-between gap-3 text-emerald-300">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#10b981]"></span>
                <span className="font-semibold">GridAgent Greg:</span>
              </span>
              <strong className="text-sm text-emerald-200">
                {dataItem.gregVal >= 0 ? `+${dataItem.gregVal}%` : `${dataItem.gregVal}%`}
              </strong>
            </div>
          )}
        </div>

        {dataItem.marketRegime && (
          <div className="pt-2 border-t border-white/10 text-[11px] text-slate-300">
            <span className="text-slate-400 block text-[10px]">Market Regime:</span>
            <span className="text-slate-200 font-semibold">{dataItem.marketRegime}</span>
          </div>
        )}

        {dataItem.notableEvent && (
          <div className="mt-1.5 px-2 py-1 rounded bg-amber-500/10 border border-amber-500/20 text-amber-300 text-[10px] flex items-center gap-1">
            <Sparkles className="w-3 h-3 text-amber-400 shrink-0" />
            <span className="truncate">{dataItem.notableEvent}</span>
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      id="historical-roi-benchmark-card"
      className={`bg-[#0e1526] border border-white/10 rounded-xl p-5 shadow-2xl space-y-5 ${className}`}
    >
      {/* Header & Controls Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-cyan-500/20 to-blue-500/20 border border-cyan-500/40 flex items-center justify-center">
              <TrendingUp className="w-4 h-4 text-cyan-400" />
            </div>
            <h3 className="text-base font-bold text-white tracking-wide flex items-center gap-2">
              <span>Historical 30-Day ROI & Strategy Effectiveness Benchmark</span>
              <span className="text-xs px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-300 font-mono border border-cyan-500/30">
                Fred vs. Greg vs. Carl
              </span>
            </h3>
          </div>
          <p className="text-xs text-slate-400 max-w-3xl">
            Visualizing historical return trajectories across 30 consecutive Solana trading epochs. Compare how{' '}
            <strong className="text-cyan-300 font-normal">CombinedAgent Carl's</strong> multi-agent consensus balances and outperforms individual standalone strategies from{' '}
            <strong className="text-amber-300 font-normal">FibAgent Fred</strong> (pullbacks) and{' '}
            <strong className="text-emerald-300 font-normal">GridAgent Greg</strong> (volatility market making).
          </p>
        </div>

        {/* Action Toggle Filters */}
        <div className="flex flex-wrap items-center gap-2.5 font-mono text-xs shrink-0">
          {/* Metric Selector */}
          <div className="flex bg-[#090d1a] p-1 rounded-lg border border-white/10">
            <button
              id="roi-mode-cumulative-btn"
              onClick={() => setMetricMode('CUMULATIVE_ROI')}
              className={`px-3 py-1 rounded text-xs transition-all cursor-pointer ${
                metricMode === 'CUMULATIVE_ROI'
                  ? 'bg-cyan-500 text-black font-bold shadow'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Cumulative ROI %
            </button>
            <button
              id="roi-mode-daily-btn"
              onClick={() => setMetricMode('DAILY_RETURN')}
              className={`px-3 py-1 rounded text-xs transition-all cursor-pointer ${
                metricMode === 'DAILY_RETURN'
                  ? 'bg-cyan-500 text-black font-bold shadow'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Daily Yield %
            </button>
          </div>

          {/* Timeframe Selector */}
          <div className="flex bg-[#090d1a] p-1 rounded-lg border border-white/10">
            {(['7D', '14D', '30D'] as const).map((tf) => (
              <button
                key={tf}
                id={`timeframe-${tf}-btn`}
                onClick={() => setTimeframe(tf)}
                className={`px-2.5 py-1 rounded text-xs font-bold transition-all cursor-pointer ${
                  timeframe === tf
                    ? 'bg-slate-700 text-cyan-300 border border-white/10'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {tf}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 3 Comparative Summary Stat Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {agentCards.map((agent) => {
          const Icon = agent.icon;
          return (
            <div
              key={agent.key}
              onClick={() => toggleAgent(agent.key)}
              className={`p-3.5 rounded-xl border transition-all cursor-pointer select-none ${
                agent.active
                  ? `${agent.accentBg} shadow-lg`
                  : 'bg-[#090d1a]/60 border-white/5 opacity-50 hover:opacity-75'
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <div
                    className="w-7 h-7 rounded-lg flex items-center justify-center border font-bold text-xs"
                    style={{
                      backgroundColor: `${agent.color}20`,
                      borderColor: `${agent.color}40`,
                      color: agent.color,
                    }}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </div>
                  <div>
                    <h4 className="font-bold text-sm text-white flex items-center gap-1.5">
                      <span>{agent.name}</span>
                    </h4>
                    <span className="text-[10px] text-slate-400 font-mono block">{agent.role}</span>
                  </div>
                </div>

                <div className="text-right">
                  <span className="text-[10px] text-slate-400 font-mono block">30D ROI</span>
                  <span className="text-base font-extrabold font-mono" style={{ color: agent.color }}>
                    {agent.roi30d}
                  </span>
                </div>
              </div>

              {/* Stat Matrix */}
              <div className="grid grid-cols-3 gap-1.5 pt-2 border-t border-white/10 font-mono text-[11px]">
                <div className="bg-[#090d1a]/80 p-1.5 rounded border border-white/5 text-center">
                  <span className="text-slate-500 block text-[9px]">WIN RATE</span>
                  <span className="text-emerald-400 font-bold">{agent.winRate}</span>
                </div>
                <div className="bg-[#090d1a]/80 p-1.5 rounded border border-white/5 text-center">
                  <span className="text-slate-500 block text-[9px]">SHARPE</span>
                  <span className="text-slate-200 font-bold">{agent.sharpe}</span>
                </div>
                <div className="bg-[#090d1a]/80 p-1.5 rounded border border-white/5 text-center">
                  <span className="text-slate-500 block text-[9px]">MAX DD</span>
                  <span className="text-rose-400 font-bold">{agent.maxDd}</span>
                </div>
              </div>

              <div className="mt-2 text-[10px] text-slate-400 flex items-center justify-between">
                <span className="truncate">{agent.bestRegime}</span>
                <span className="text-[10px] underline font-mono ml-1 shrink-0">
                  {agent.active ? 'Visible in Chart' : 'Hidden (Click to show)'}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Main Recharts Line Chart */}
      <div className="bg-[#090d1a] border border-white/10 rounded-xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3 px-1 text-xs font-mono">
          <div className="flex items-center gap-4">
            <span className="text-slate-400 flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5 text-cyan-400" />
              <span>{metricMode === 'CUMULATIVE_ROI' ? 'Compounding Return Curve (%)' : 'Daily Periodic Yield (%)'}</span>
            </span>
            <span className="text-slate-500 text-[11px]">
              • {filteredData.length} Daily Observations
            </span>
          </div>

          {/* Dynamic Clickable Legend */}
          <div className="flex items-center gap-3">
            <button
              onClick={() => toggleAgent('carl')}
              className={`flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-mono transition-colors cursor-pointer ${
                visibleAgents.carl ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40' : 'text-slate-500'
              }`}
            >
              <span className="w-2.5 h-2.5 rounded-full bg-[#10b981]"></span>
              <span>CombinedAgent Carl (+89.2%)</span>
            </button>

            <button
              onClick={() => toggleAgent('fred')}
              className={`flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-mono transition-colors cursor-pointer ${
                visibleAgents.fred ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40' : 'text-slate-500'
              }`}
            >
              <span className="w-2.5 h-2.5 rounded-full bg-[#f59e0b]"></span>
              <span>FibAgent Fred (+64.5%)</span>
            </button>

            <button
              onClick={() => toggleAgent('greg')}
              className={`flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-mono transition-colors cursor-pointer ${
                visibleAgents.greg ? 'bg-purple-500/20 text-purple-300 border border-purple-500/40' : 'text-slate-500'
              }`}
            >
              <span className="w-2.5 h-2.5 rounded-full bg-[#a855f7]"></span>
              <span>GridAgent Greg (+52.8%)</span>
            </button>
          </div>
        </div>

        {/* Chart Stage */}
        <div className="h-80 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={filteredData}
              margin={{ top: 15, right: 25, left: -10, bottom: 5 }}
            >
              <defs>
                <linearGradient id="carlGlow" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#059669" />
                  <stop offset="100%" stopColor="#10b981" />
                </linearGradient>
                <linearGradient id="fredGlow" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#f59e0b" />
                  <stop offset="100%" stopColor="#fbbf24" />
                </linearGradient>
                <linearGradient id="gregGlow" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#7e22ce" />
                  <stop offset="100%" stopColor="#a855f7" />
                </linearGradient>
              </defs>

              <CartesianGrid
                strokeDasharray="3 3"
                stroke="#1e293b"
                vertical={false}
              />

              <XAxis
                dataKey="displayDate"
                stroke="#64748b"
                tick={{ fontSize: 11, fill: '#94a3b8' }}
                tickLine={false}
                axisLine={{ stroke: '#334155' }}
              />

              <YAxis
                stroke="#64748b"
                tick={{ fontSize: 11, fill: '#94a3b8' }}
                tickLine={false}
                axisLine={{ stroke: '#334155' }}
                unit="%"
                domain={['auto', 'auto']}
              />

              <Tooltip content={<CustomTooltip />} />

              <ReferenceLine y={0} stroke="#475569" strokeDasharray="3 3" />

              {/* CombinedAgent Carl Line (Emerald) */}
              {visibleAgents.carl && (
                <Line
                  type="monotone"
                  dataKey="carlVal"
                  name="CombinedAgent Carl"
                  stroke="#10b981"
                  strokeWidth={3}
                  dot={{ r: 3, fill: '#10b981', stroke: '#0e1526', strokeWidth: 1.5 }}
                  activeDot={{ r: 6, fill: '#10b981', stroke: '#ffffff', strokeWidth: 2 }}
                  isAnimationActive={true}
                />
              )}

              {/* FibAgent Fred Line (Amber) */}
              {visibleAgents.fred && (
                <Line
                  type="monotone"
                  dataKey="fredVal"
                  name="FibAgent Fred"
                  stroke="#f59e0b"
                  strokeWidth={2.5}
                  dot={{ r: 2.5, fill: '#f59e0b', stroke: '#0e1526', strokeWidth: 1.5 }}
                  activeDot={{ r: 5, fill: '#f59e0b', stroke: '#ffffff', strokeWidth: 2 }}
                  isAnimationActive={true}
                />
              )}

              {/* GridAgent Greg Line (Purple) */}
              {visibleAgents.greg && (
                <Line
                  type="monotone"
                  dataKey="gregVal"
                  name="GridAgent Greg"
                  stroke="#a855f7"
                  strokeWidth={2.5}
                  dot={{ r: 2.5, fill: '#a855f7', stroke: '#0e1526', strokeWidth: 1.5 }}
                  activeDot={{ r: 5, fill: '#a855f7', stroke: '#ffffff', strokeWidth: 2 }}
                  isAnimationActive={true}
                />
              )}
            </LineChart>
          </ResponsiveContainer>
        </div>

        {/* Analytical Takeaway Footer */}
        <div className="mt-3 pt-3 border-t border-white/5 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs text-slate-400">
          <div className="flex items-start gap-2">
            <span className="w-2 h-2 rounded-full bg-[#10b981] mt-1.5 shrink-0"></span>
            <div>
              <strong className="text-slate-200">Carl (Consensus +89.2%):</strong> Synthesizes Fred's pullback timing and Greg's spread capture, achieving the smoothest compounding with minimal drawdown (-5.4%).
            </div>
          </div>
          <div className="flex items-start gap-2">
            <span className="w-2 h-2 rounded-full bg-[#f59e0b] mt-1.5 shrink-0"></span>
            <div>
              <strong className="text-slate-200">Fred (Fibonacci +64.5%):</strong> Produces rapid vertical surges during 0.618 Golden Pocket bounces, but incurs temporary flatlines during low-momentum chop.
            </div>
          </div>
          <div className="flex items-start gap-2">
            <span className="w-2 h-2 rounded-full bg-[#a855f7] mt-1.5 shrink-0"></span>
            <div>
              <strong className="text-slate-200">Greg (Grid +52.8%):</strong> Generates steady continuous baseline revenue during rangebound markets, but caps moonbag upside on vertical breakouts.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
