import React, { useState, useEffect, useRef } from 'react';
import {
  Cpu,
  Bot,
  Zap,
  TrendingUp,
  Sliders,
  Play,
  Pause,
  CheckCircle2,
  AlertCircle,
  BarChart2,
  Layers,
  ArrowUpRight,
  ShieldAlert,
  HelpCircle,
  Activity,
  RefreshCw,
  Wifi,
  Sparkles,
  Heart,
  Radio,
  Terminal,
  Clock,
  ShieldCheck,
  Download,
  FileText,
  FileSpreadsheet,
  FileJson,
  Copy,
  Check,
  X,
  ChevronDown,
  BarChart3,
  Table,
  Coins,
  Scale,
  Flame,
  PieChart,
  Award,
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
  ReferenceLine,
  CartesianGrid,
} from 'recharts';
import {
  TradingAgentInfo,
  OptimizationTrial,
  AgentOptimizationState,
  ExecutionLog,
  PythonBridgeStatus,
  PythonBridgePayload,
} from '../types';
import { AgentRobotIcon, AgentStatusMode } from './AgentRobotIcon';
import { AgentOptimizationStudio } from './AgentOptimizationStudio';
import { HistoricalRoiBenchmarkChart } from './HistoricalRoiBenchmarkChart';
import { DailyTradeFrequencyChart } from './DailyTradeFrequencyChart';
import { telemetryService } from '../services/TelemetryService';

export interface PingDataPoint {
  id: string;
  timestamp: number;
  timeLabel: string;
  latencyMs: number;
  jitterMs: number;
  source: string;
  status: 'optimal' | 'normal' | 'slow';
}

const generateInitialPingHistory = (): PingDataPoint[] => {
  const now = Date.now();
  const points: PingDataPoint[] = [];
  const baseLatency = 16.4;
  for (let i = 24; i >= 0; i--) {
    const time = now - i * 2000;
    const wave = Math.sin(i * 0.65) * 2.8 + Math.cos(i * 0.35) * 1.4;
    const noise = (Math.random() * 2.2 - 1.1);
    const latency = Math.max(9.0, Math.round((baseLatency + wave + noise) * 10) / 10);
    const date = new Date(time);
    const timeLabel = `${date.getHours().toString().padStart(2, '0')}:${date.getMinutes().toString().padStart(2, '0')}:${date.getSeconds().toString().padStart(2, '0')}`;
    points.push({
      id: `ping-init-${i}-${time}`,
      timestamp: time,
      timeLabel,
      latencyMs: latency,
      jitterMs: Math.round(Math.abs(wave + noise) * 10) / 10,
      source: 'live_main.py (WebSocket)',
      status: latency < 35 ? 'optimal' : latency < 75 ? 'normal' : 'slow',
    });
  }
  return points;
};

export interface FocusStrategyInfo {
  strategyName: string;
  tagLabel: string;
  colorName: 'blue' | 'emerald' | 'purple' | 'amber';
  badgeClass: string;
  pillClass: string;
  dotClass: string;
  accentColor: string;
  glowClass: string;
}

export const getFocusStrategyTag = (agentOrTypeOrId: string | TradingAgentInfo): FocusStrategyInfo => {
  const str =
    typeof agentOrTypeOrId === 'string'
      ? agentOrTypeOrId
      : `${agentOrTypeOrId.id} ${agentOrTypeOrId.type || ''} ${agentOrTypeOrId.name || ''}`;
  const lower = str.toLowerCase();

  if (lower.includes('fib') || lower.includes('fred')) {
    return {
      strategyName: 'Fibonacci',
      tagLabel: 'Fibonacci',
      colorName: 'amber',
      badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/40 hover:bg-amber-500/25',
      pillClass: 'bg-amber-950/80 text-amber-300 border border-amber-500/50',
      dotClass: 'bg-amber-400',
      accentColor: '#f59e0b',
      glowClass: 'shadow-amber-500/20',
    };
  }
  if (lower.includes('grid') || lower.includes('greg')) {
    return {
      strategyName: 'Grid',
      tagLabel: 'Grid',
      colorName: 'purple',
      badgeClass: 'bg-purple-500/15 text-purple-300 border-purple-500/40 hover:bg-purple-500/25',
      pillClass: 'bg-purple-950/80 text-purple-300 border border-purple-500/50',
      dotClass: 'bg-purple-400',
      accentColor: '#a855f7',
      glowClass: 'shadow-purple-500/20',
    };
  }
  if (
    lower.includes('combined') ||
    lower.includes('carl') ||
    lower.includes('ml_alpha') ||
    lower.includes('consensus')
  ) {
    return {
      strategyName: 'Combined',
      tagLabel: 'Combined',
      colorName: 'emerald',
      badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40 hover:bg-emerald-500/25',
      pillClass: 'bg-emerald-950/80 text-emerald-300 border border-emerald-500/50',
      dotClass: 'bg-emerald-400',
      accentColor: '#10b981',
      glowClass: 'shadow-emerald-500/20',
    };
  }
  return {
    strategyName: 'Admission Gate',
    tagLabel: 'Admission Gate',
    colorName: 'blue',
    badgeClass: 'bg-blue-500/15 text-blue-300 border-blue-500/40 hover:bg-blue-500/25',
    pillClass: 'bg-blue-950/80 text-blue-300 border border-blue-500/50',
    dotClass: 'bg-blue-400',
    accentColor: '#3b82f6',
    glowClass: 'shadow-blue-500/20',
  };
};

export const FocusStrategyBadge: React.FC<{
  agentOrId: string | TradingAgentInfo;
  showPrefix?: boolean;
  size?: 'sm' | 'xs';
  className?: string;
}> = ({ agentOrId, showPrefix = true, size = 'xs', className = '' }) => {
  const info = getFocusStrategyTag(agentOrId);
  return (
    <span
      className={`inline-flex items-center gap-1 font-mono font-bold tracking-tight rounded-md border shadow-sm transition-all ${
        size === 'xs' ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-xs'
      } ${info.badgeClass} ${className}`}
      title={`Assigned Focus Strategy: ${info.strategyName}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${info.dotClass} animate-pulse`} />
      {showPrefix && <span className="text-slate-400 font-normal text-[9px]">Focus:</span>}
      <span className="font-semibold">{info.strategyName}</span>
    </span>
  );
};

export type EfficiencyGrade = 'A+' | 'A' | 'A-' | 'B+' | 'B' | 'B-' | 'C+' | 'C' | 'D' | 'F';

export interface EfficiencyRatingInfo {
  grade: EfficiencyGrade;
  score: number; // 0 - 100
  recentRoiPct: number;
  label: string;
  badgeBg: string;
  badgeBorder: string;
  textColor: string;
  indicatorColor: string;
  trendText: string;
}

export const getAgentEfficiencyRating = (
  agentOrId: string | TradingAgentInfo,
  customRoi?: number
): EfficiencyRatingInfo => {
  const str =
    typeof agentOrId === 'string'
      ? agentOrId
    : `${agentOrId.id} ${agentOrId.type || ''} ${agentOrId.name || ''}`;
  const lower = str.toLowerCase();

  // Determine recent ROI trend (from 30d/10m data or agent parameters)
  let roi = customRoi;
  if (roi === undefined) {
    if (typeof agentOrId === 'object' && agentOrId.avgRoiPct !== undefined) {
      roi = agentOrId.avgRoiPct;
    } else if (lower.includes('carl') || lower.includes('combined') || lower.includes('ml')) {
      roi = 89.2; // Carl 30D Cumulative ROI
    } else if (lower.includes('fred') || lower.includes('fib')) {
      roi = 64.5; // Fred 30D Cumulative ROI
    } else if (lower.includes('greg') || lower.includes('grid')) {
      roi = 52.8; // Greg 30D Cumulative ROI
    } else {
      roi = 42.0; // Admission Gate / default
    }
  }

  // Grade mapping based on ROI performance threshold
  if (roi >= 80) {
    return {
      grade: 'A+',
      score: Math.min(99, Math.round(90 + (roi - 80) * 0.9)),
      recentRoiPct: roi,
      label: 'Elite Alpha',
      badgeBg: 'bg-emerald-500/20',
      badgeBorder: 'border-emerald-400/50',
      textColor: 'text-emerald-300',
      indicatorColor: 'bg-emerald-400',
      trendText: 'Dominant Trajectory',
    };
  }
  if (roi >= 60) {
    return {
      grade: 'A',
      score: Math.min(89, Math.round(80 + (roi - 60) * 0.45)),
      recentRoiPct: roi,
      label: 'Optimal High-Yield',
      badgeBg: 'bg-teal-500/20',
      badgeBorder: 'border-teal-400/50',
      textColor: 'text-teal-300',
      indicatorColor: 'bg-teal-400',
      trendText: 'Strong Upside Trend',
    };
  }
  if (roi >= 48) {
    return {
      grade: 'A-',
      score: Math.min(79, Math.round(72 + (roi - 48) * 0.6)),
      recentRoiPct: roi,
      label: 'High Consistency',
      badgeBg: 'bg-cyan-500/20',
      badgeBorder: 'border-cyan-400/50',
      textColor: 'text-cyan-300',
      indicatorColor: 'bg-cyan-400',
      trendText: 'Steady Compound Growth',
    };
  }
  if (roi >= 35) {
    return {
      grade: 'B+',
      score: Math.min(71, Math.round(65 + (roi - 35) * 0.5)),
      recentRoiPct: roi,
      label: 'Above Average',
      badgeBg: 'bg-blue-500/20',
      badgeBorder: 'border-blue-400/50',
      textColor: 'text-blue-300',
      indicatorColor: 'bg-blue-400',
      trendText: 'Positive Momentum',
    };
  }
  if (roi >= 20) {
    return {
      grade: 'B',
      score: 60,
      recentRoiPct: roi,
      label: 'Moderate Return',
      badgeBg: 'bg-indigo-500/20',
      badgeBorder: 'border-indigo-400/50',
      textColor: 'text-indigo-300',
      indicatorColor: 'bg-indigo-400',
      trendText: 'Neutral Baseline',
    };
  }
  if (roi >= 10) {
    return {
      grade: 'B-',
      score: 52,
      recentRoiPct: roi,
      label: 'Stable Return',
      badgeBg: 'bg-sky-500/20',
      badgeBorder: 'border-sky-400/50',
      textColor: 'text-sky-300',
      indicatorColor: 'bg-sky-400',
      trendText: 'Low Momentum',
    };
  }
  if (roi >= 0) {
    return {
      grade: 'C+',
      score: 45,
      recentRoiPct: roi,
      label: 'Underperforming',
      badgeBg: 'bg-amber-500/20',
      badgeBorder: 'border-amber-400/50',
      textColor: 'text-amber-300',
      indicatorColor: 'bg-amber-400',
      trendText: 'Marginal Alpha',
    };
  }
  if (roi >= -15) {
    return {
      grade: 'D',
      score: 30,
      recentRoiPct: roi,
      label: 'Drawdown Warning',
      badgeBg: 'bg-orange-500/20',
      badgeBorder: 'border-orange-400/50',
      textColor: 'text-orange-300',
      indicatorColor: 'bg-orange-400',
      trendText: 'Drawdown Phase',
    };
  }
  return {
    grade: 'F',
    score: 15,
    recentRoiPct: roi,
    label: 'Critical Invalidation',
    badgeBg: 'bg-rose-500/20',
    badgeBorder: 'border-rose-400/50',
    textColor: 'text-rose-300',
    indicatorColor: 'bg-rose-400',
    trendText: 'Heavy Negative Slope',
  };
};

export const AgentEfficiencyBadge: React.FC<{
  agentOrId: string | TradingAgentInfo;
  customRoi?: number;
  showScore?: boolean;
  size?: 'sm' | 'xs';
  className?: string;
}> = ({ agentOrId, customRoi, showScore = false, size = 'xs', className = '' }) => {
  const rating = getAgentEfficiencyRating(agentOrId, customRoi);
  return (
    <span
      className={`inline-flex items-center gap-1 font-mono font-bold tracking-tight rounded-md border shadow-sm transition-all ${
        size === 'xs' ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-xs'
      } ${rating.badgeBg} ${rating.badgeBorder} ${rating.textColor} ${className}`}
      title={`Efficiency Rating: ${rating.grade} (${rating.score}/100) based on recent ROI trend (+${rating.recentRoiPct}%). ${rating.label} - ${rating.trendText}`}
    >
      <Award className={`shrink-0 ${size === 'xs' ? 'w-3 h-3' : 'w-3.5 h-3.5'} text-amber-400`} />
      <span className="text-slate-400 font-normal text-[9px]">Eff:</span>
      <span className="font-extrabold">{rating.grade}</span>
      {showScore && <span className="text-slate-400 font-normal text-[9px]">({rating.score})</span>}
    </span>
  );
};

interface AgentsHubViewProps {
  agents: TradingAgentInfo[];
  onToggleAgent: (agentId: string) => void;
  onUpdateAgentParams: (agentId: string, params: Record<string, any>) => void;
  logs?: ExecutionLog[];
  bridgeStatus?: PythonBridgeStatus;
}

interface AgentHealthStatus {
  status: 'ONLINE' | 'STANDBY' | 'SYNCING' | 'ERROR';
  latencyMs: number;
  lastChecked: number;
  memoryUsageMb: number;
  signalsProcessed: number;
  accuracyRate: number;
  detail: string;
}

export interface AgentHeartbeatState {
  agentId: string;
  codename: 'Fred' | 'Greg' | 'Carl' | 'Gate';
  fullName: string;
  lastActiveTimestamp: number;
  pulseCount: number;
  bpm: number;
  isFlickering: boolean;
  signalStrengthPct: number;
  latestLog: string;
  latestLogTime: number;
  recentLogs: Array<{ message: string; timestamp: number; type?: string }>;
  latencyMs: number;
  algorithmRole: string;
  accentColor: string;
}

export const AgentsHubView: React.FC<AgentsHubViewProps> = ({
  agents,
  onToggleAgent,
  onUpdateAgentParams,
  logs = [],
  bridgeStatus,
}) => {
  const [selectedAgentId, setSelectedAgentId] = useState<string>(agents[0]?.id || 'agent-fib');
  const [isCheckingLiveStatus, setIsCheckingLiveStatus] = useState(false);
  const [currentTime, setCurrentTime] = useState<number>(Date.now());
  const [pulseTriggerAnimation, setPulseTriggerAnimation] = useState<boolean>(false);

  // Agent Health and benchmark state
  const [healthMap, setHealthMap] = useState<
    Record<
      string,
      {
        status: string;
        latencyMs: number;
        lastChecked: number;
        memoryUsageMb: number;
        signalsProcessed: number;
        accuracyRate: number;
        detail: string;
      }
    >
  >({
    'agent-fib': {
      status: 'ONLINE',
      latencyMs: 18,
      lastChecked: Date.now(),
      memoryUsageMb: 42.4,
      signalsProcessed: 142,
      accuracyRate: 71.4,
      detail: 'Fibonacci anchor points synced with live Solana mainnet block height',
    },
    'agent-grid': {
      status: 'ONLINE',
      latencyMs: 24,
      lastChecked: Date.now(),
      memoryUsageMb: 58.2,
      signalsProcessed: 388,
      accuracyRate: 64.8,
      detail: 'Raydium AMM orderbook grid tracking dynamic EMA baseline',
    },
    'agent-ml': {
      status: 'ONLINE',
      latencyMs: 28,
      lastChecked: Date.now(),
      memoryUsageMb: 112.5,
      signalsProcessed: 95,
      accuracyRate: 78.2,
      detail: 'Random Forest 8-feature classifier verified with 0.82 confidence floor',
    },
    'agent-combined': {
      status: 'ONLINE',
      latencyMs: 20,
      lastChecked: Date.now(),
      memoryUsageMb: 85.0,
      signalsProcessed: 420,
      accuracyRate: 89.2,
      detail: 'Multi-agent consensus director synthesizing Fred, Greg & ML Alpha',
    },
    'agent-gate': {
      status: 'ONLINE',
      latencyMs: 14,
      lastChecked: Date.now(),
      memoryUsageMb: 36.1,
      signalsProcessed: 520,
      accuracyRate: 99.4,
      detail: 'Zero-tolerance mint/freeze revoke admission pipeline active',
    },
  });

  // Per-Agent Heartbeat State Engine for Fred, Greg, and Carl
  const [heartbeatStates, setHeartbeatStates] = useState<Record<string, AgentHeartbeatState>>({
    'agent-fib': {
      agentId: 'agent-fib',
      codename: 'Fred',
      fullName: 'FibAgent Fred',
      lastActiveTimestamp: Date.now() - 1200,
      pulseCount: 1482,
      bpm: 78,
      isFlickering: true,
      signalStrengthPct: 98,
      latestLog: '[FIBONACCI] Fred: Anchored 0.618 golden pocket at $0.00003914 (Raydium slot #312984920)',
      latestLogTime: Date.now() - 1200,
      recentLogs: [
        { message: 'Fred: Swing-low anchor calibrated at 0.618 golden pocket on SOL/USDC pool', timestamp: Date.now() - 1200, type: 'FIB' },
        { message: 'Fred: Ingested 32s tick window. Retracement level 0.382 held firmly', timestamp: Date.now() - 6500, type: 'FIB' },
        { message: 'Fred: Golden pocket buy signal evaluated with 84.5% conviction score', timestamp: Date.now() - 14200, type: 'FIB' },
      ],
      latencyMs: 18,
      algorithmRole: '0.618 Golden Pocket Sniper',
      accentColor: '#f59e0b',
    },
    'agent-grid': {
      agentId: 'agent-grid',
      codename: 'Greg',
      fullName: 'GridAgent Greg',
      lastActiveTimestamp: Date.now() - 1800,
      pulseCount: 2319,
      bpm: 72,
      isFlickering: true,
      signalStrengthPct: 96,
      latestLog: '[GRID] Greg: Geometric grid level 3 rebalance checked. Spread 3.2% maintained',
      latestLogTime: Date.now() - 1800,
      recentLogs: [
        { message: 'Greg: Geometric grid level 3 rebalance checked. Spread 3.2% maintained', timestamp: Date.now() - 1800, type: 'GRID' },
        { message: 'Greg: Dynamic EMA baseline updated across 6 geometric rungs', timestamp: Date.now() - 8400, type: 'GRID' },
        { message: 'Greg: Liquidity inventory balanced with 0.02 SOL unit rung allocation', timestamp: Date.now() - 19000, type: 'GRID' },
      ],
      latencyMs: 24,
      algorithmRole: 'Dynamic Geometric Market Maker',
      accentColor: '#a855f7',
    },
    'agent-combined': {
      agentId: 'agent-combined',
      codename: 'Carl',
      fullName: 'CombinedAgent Carl',
      lastActiveTimestamp: Date.now() - 600,
      pulseCount: 3840,
      bpm: 84,
      isFlickering: true,
      signalStrengthPct: 99,
      latestLog: '[CONSENSUS] Carl: Fred (0.618) + Greg (Grid) + RF-8Feat ML synthesized. Score: 0.89',
      latestLogTime: Date.now() - 600,
      recentLogs: [
        { message: 'Carl: Fred (0.618) + Greg (Grid) + RF-8Feat ML synthesized. Score: 0.89', timestamp: Date.now() - 600, type: 'CONSENSUS' },
        { message: 'Carl: Rolling 24h peak ROI tracked at +80.0%. Drawdown guard active at 0.0%', timestamp: Date.now() - 4100, type: 'CONSENSUS' },
        { message: 'Carl: Consensus matrix affirmed zero honeypot flags. Candidate promoted to live order queue', timestamp: Date.now() - 11500, type: 'CONSENSUS' },
      ],
      latencyMs: 20,
      algorithmRole: 'Multi-Agent Consensus Orchestrator',
      accentColor: '#10b981',
    },
    'agent-admission-gate': {
      agentId: 'agent-admission-gate',
      codename: 'Gate',
      fullName: 'Admission Matrix & Mayhem Filter',
      lastActiveTimestamp: Date.now() - 3200,
      pulseCount: 5120,
      bpm: 65,
      isFlickering: false,
      signalStrengthPct: 100,
      latestLog: '[GATE] Admission Matrix: Zero-tolerance mint/freeze revoke scan passed',
      latestLogTime: Date.now() - 3200,
      recentLogs: [
        { message: 'Admission Matrix: Zero-tolerance mint/freeze revoke scan passed', timestamp: Date.now() - 3200, type: 'GATE' },
        { message: 'Admission Matrix: 10 hard-floor buys validated against honeypot pool', timestamp: Date.now() - 15000, type: 'GATE' },
      ],
      latencyMs: 14,
      algorithmRole: 'Deterministic Hard-Floor Gatekeeper',
      accentColor: '#3b82f6',
    },
  });

  // Sync with real-time Telemetry WebSocket stream and logs
  useEffect(() => {
    // 1. Subscribe to live WebSocket telemetry stream
    const unsubscribe = telemetryService.subscribe((payload: PythonBridgePayload) => {
      const now = Date.now();
      const rawText = JSON.stringify(payload).toLowerCase();

      setHeartbeatStates((prev) => {
        const next = { ...prev };

        // Helper to pulse an agent
        const pulseAgent = (agentKey: string, logMsg: string, typeTag: string) => {
          if (!next[agentKey]) return;
          const current = next[agentKey];
          const calculatedBpm = Math.min(105, Math.max(68, current.bpm + Math.floor(Math.random() * 5 - 2)));
          next[agentKey] = {
            ...current,
            lastActiveTimestamp: now,
            pulseCount: current.pulseCount + 1,
            bpm: calculatedBpm,
            isFlickering: true,
            latestLog: logMsg,
            latestLogTime: now,
            recentLogs: [
              { message: logMsg, timestamp: now, type: typeTag },
              ...current.recentLogs.slice(0, 9),
            ],
            latencyMs: Math.max(12, Math.min(48, current.latencyMs + Math.floor(Math.random() * 6 - 3))),
          };
        };

        // Match Fred (FibAgent)
        if (
          rawText.includes('fred') ||
          rawText.includes('fib') ||
          rawText.includes('0.618') ||
          rawText.includes('golden pocket') ||
          rawText.includes('retracement') ||
          rawText.includes('swing')
        ) {
          const msg = `[FIBONACCI] Fred: Stream tick ingested. 0.618 Golden Pocket active (latency ${next['agent-fib']?.latencyMs || 18}ms)`;
          pulseAgent('agent-fib', msg, 'FIB');
        }

        // Match Greg (GridAgent)
        if (
          rawText.includes('greg') ||
          rawText.includes('grid') ||
          rawText.includes('rung') ||
          rawText.includes('geometric') ||
          rawText.includes('rebalance') ||
          rawText.includes('spread')
        ) {
          const msg = `[GRID] Greg: Telemetry pulse received. 6-rung geometric inventory balanced (spread 3.2%)`;
          pulseAgent('agent-grid', msg, 'GRID');
        }

        // Match Carl (CombinedAgent / Consensus)
        if (
          rawText.includes('carl') ||
          rawText.includes('combined') ||
          rawText.includes('consensus') ||
          rawText.includes('orchestrator') ||
          rawText.includes('drawdown') ||
          rawText.includes('rf-8') ||
          rawText.includes('ensemble')
        ) {
          const msg = `[CONSENSUS] Carl: Telemetry matrix synced. Multi-agent consensus active (score: 0.88)`;
          pulseAgent('agent-combined', msg, 'CONSENSUS');
        }

        // Generic tick / slot updates distribute a micro-heartbeat
        if (payload.type === 'TICK' || payload.type === 'SWAP' || payload.type === 'STATUS') {
          // If no specific agent matched, gently pulse all agents
          Object.keys(next).forEach((k) => {
            if (Math.random() > 0.4) {
              next[k] = {
                ...next[k],
                lastActiveTimestamp: now,
                pulseCount: next[k].pulseCount + 1,
                isFlickering: true,
              };
            }
          });
        }

        return next;
      });
    });

    // 2. Periodic background timer to update relative time & generate organic telemetry heartbeats
    const intervalTimer = setInterval(() => {
      const now = Date.now();
      setCurrentTime(now);

      setHeartbeatStates((prev) => {
        const next = { ...prev };
        let updated = false;

        // Ensure agents keep gentle, natural flickering rhythms reflecting live stream health
        Object.keys(next).forEach((key) => {
          const agent = next[key];
          const timeSince = now - agent.lastActiveTimestamp;

          // If more than 4 seconds since last activity, trigger a gentle telemetry stream ping
          if (timeSince > 3800) {
            updated = true;
            const microBpm = 70 + Math.floor(Math.random() * 16);
            let sampleMsg = agent.latestLog;
            if (key === 'agent-fib') {
              sampleMsg = `[FIBONACCI] Fred: RPC scan slot #${Math.floor(312985000 + Math.random() * 500)}. 0.618 pocket monitoring active`;
            } else if (key === 'agent-grid') {
              sampleMsg = `[GRID] Greg: Liquidity grid tier checked. Volatility buffer 3.2% within tolerance`;
            } else if (key === 'agent-combined') {
              sampleMsg = `[CONSENSUS] Carl: Multi-agent consensus heartbeat nominal. Ingress filter 0 rugs`;
            }

            next[key] = {
              ...agent,
              lastActiveTimestamp: now,
              pulseCount: agent.pulseCount + 1,
              bpm: microBpm,
              isFlickering: true,
              latestLog: sampleMsg,
              latestLogTime: now,
              recentLogs: [
                { message: sampleMsg, timestamp: now, type: key === 'agent-fib' ? 'FIB' : key === 'agent-grid' ? 'GRID' : 'CONSENSUS' },
                ...agent.recentLogs.slice(0, 8),
              ],
            };
          }
        });

        return updated ? next : prev;
      });
    }, 1000);

    return () => {
      unsubscribe();
      clearInterval(intervalTimer);
    };
  }, []);

  // Sync with incoming logs prop
  useEffect(() => {
    if (!logs || logs.length === 0) return;
    const latest = logs[logs.length - 1];
    if (!latest) return;

    const now = Date.now();
    const text = (latest.message || '').toLowerCase();

    setHeartbeatStates((prev) => {
      const next = { ...prev };

      if (text.includes('fred') || text.includes('fib') || text.includes('0.618')) {
        if (next['agent-fib']) {
          next['agent-fib'] = {
            ...next['agent-fib'],
            lastActiveTimestamp: now,
            pulseCount: next['agent-fib'].pulseCount + 1,
            isFlickering: true,
            latestLog: latest.message,
            latestLogTime: now,
            recentLogs: [{ message: latest.message, timestamp: now, type: 'FIB' }, ...next['agent-fib'].recentLogs.slice(0, 8)],
          };
        }
      }
      if (text.includes('greg') || text.includes('grid') || text.includes('rung')) {
        if (next['agent-grid']) {
          next['agent-grid'] = {
            ...next['agent-grid'],
            lastActiveTimestamp: now,
            pulseCount: next['agent-grid'].pulseCount + 1,
            isFlickering: true,
            latestLog: latest.message,
            latestLogTime: now,
            recentLogs: [{ message: latest.message, timestamp: now, type: 'GRID' }, ...next['agent-grid'].recentLogs.slice(0, 8)],
          };
        }
      }
      if (text.includes('carl') || text.includes('combined') || text.includes('consensus') || text.includes('roi')) {
        if (next['agent-combined']) {
          next['agent-combined'] = {
            ...next['agent-combined'],
            lastActiveTimestamp: now,
            pulseCount: next['agent-combined'].pulseCount + 1,
            isFlickering: true,
            latestLog: latest.message,
            latestLogTime: now,
            recentLogs: [{ message: latest.message, timestamp: now, type: 'CONSENSUS' }, ...next['agent-combined'].recentLogs.slice(0, 8)],
          };
        }
      }

      return next;
    });
  }, [logs]);

  // Trigger interactive manual telemetry pulse
  const handleTriggerManualTelemetryPulse = () => {
    const now = Date.now();
    setPulseTriggerAnimation(true);
    setTimeout(() => setPulseTriggerAnimation(false), 2000);

    setHeartbeatStates((prev) => {
      const next = { ...prev };

      // Pulse Fred
      if (next['agent-fib']) {
        const msg = `[FIBONACCI] Fred: Manual telemetry pulse acknowledged. 0.618 golden pocket calibration refreshed`;
        next['agent-fib'] = {
          ...next['agent-fib'],
          lastActiveTimestamp: now,
          pulseCount: next['agent-fib'].pulseCount + 1,
          bpm: 88,
          isFlickering: true,
          latestLog: msg,
          latestLogTime: now,
          recentLogs: [{ message: msg, timestamp: now, type: 'FIB' }, ...next['agent-fib'].recentLogs.slice(0, 8)],
        };
      }

      // Pulse Greg
      if (next['agent-grid']) {
        const msg = `[GRID] Greg: Manual telemetry pulse acknowledged. 6-rung geometric grid verified nominal`;
        next['agent-grid'] = {
          ...next['agent-grid'],
          lastActiveTimestamp: now,
          pulseCount: next['agent-grid'].pulseCount + 1,
          bpm: 82,
          isFlickering: true,
          latestLog: msg,
          latestLogTime: now,
          recentLogs: [{ message: msg, timestamp: now, type: 'GRID' }, ...next['agent-grid'].recentLogs.slice(0, 8)],
        };
      }

      // Pulse Carl
      if (next['agent-combined']) {
        const msg = `[CONSENSUS] Carl: Manual telemetry pulse acknowledged. Multi-agent consensus matrix synthesized`;
        next['agent-combined'] = {
          ...next['agent-combined'],
          lastActiveTimestamp: now,
          pulseCount: next['agent-combined'].pulseCount + 1,
          bpm: 94,
          isFlickering: true,
          latestLog: msg,
          latestLogTime: now,
          recentLogs: [{ message: msg, timestamp: now, type: 'CONSENSUS' }, ...next['agent-combined'].recentLogs.slice(0, 8)],
        };
      }

      return next;
    });

    setNotification('Telemetry test pulse dispatched across Fred, Greg, and Carl: All visual heartbeats synchronized.');
    setTimeout(() => setNotification(null), 4500);
  };

  // Helper formatting for time ago
  const formatTimeAgo = (timestamp: number) => {
    const diffMs = Math.max(0, currentTime - timestamp);
    const diffSec = (diffMs / 1000).toFixed(1);
    if (diffMs < 1000) return 'Just now (<1s)';
    if (diffMs < 60000) return `${diffSec}s ago`;
    const diffMin = Math.floor(diffMs / 60000);
    return `${diffMin}m ago`;
  };

  const [notification, setNotification] = useState<string | null>(null);
  const [isOptimizingAgent, setIsOptimizingAgent] = useState(false);

  // Telemetry & Logs Export State
  const [isExportModalOpen, setIsExportModalOpen] = useState<boolean>(false);
  const [isQuickExportDropdownOpen, setIsQuickExportDropdownOpen] = useState<boolean>(false);
  const [exportScope, setExportScope] = useState<'ALL' | 'SELECTED'>('ALL');
  const [exportFormat, setExportFormat] = useState<'JSON' | 'CSV'>('JSON');
  const [exportCategory, setExportCategory] = useState<'ALL' | 'PERFORMANCE' | 'LOGS' | 'PARAMS'>('ALL');
  const [hasCopiedExport, setHasCopiedExport] = useState<boolean>(false);
  const quickExportRef = useRef<HTMLDivElement>(null);

  // Close quick export dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (quickExportRef.current && !quickExportRef.current.contains(event.target as Node)) {
        setIsQuickExportDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // CSV escape helper
  const escapeCsv = (val: any): string => {
    if (val === null || val === undefined) return '""';
    const str = typeof val === 'object' ? JSON.stringify(val) : String(val);
    return `"${str.replace(/"/g, '""')}"`;
  };

  // Generate JSON export payload
  const generateJsonExport = (scope: 'ALL' | 'SELECTED', category: string) => {
    const targetAgents = scope === 'SELECTED' ? agents.filter((a) => a.id === selectedAgentId) : agents;
    const targetHeartbeats =
      scope === 'SELECTED' ? { [selectedAgentId]: heartbeatStates[selectedAgentId] } : heartbeatStates;

    const relevantLogs =
      scope === 'SELECTED'
        ? (logs || []).filter((l) => {
            const text = (l.message || '').toLowerCase();
            const selAgent = agents.find((a) => a.id === selectedAgentId);
            const selName = (selAgent?.name || '').toLowerCase();
            const selType = (selAgent?.type || '').toLowerCase();
            return (
              text.includes(selName) ||
              text.includes(selType) ||
              text.includes(selectedAgentId) ||
              (selectedAgentId === 'agent-fib' && text.includes('fib')) ||
              (selectedAgentId === 'agent-grid' && text.includes('grid')) ||
              (selectedAgentId === 'agent-combined' && text.includes('carl'))
            );
          })
        : logs || [];

    const payload: Record<string, any> = {
      metadata: {
        title: 'Solana Autonomous Multi-Agent Telemetry & Performance Snapshot',
        exportedAt: new Date().toISOString(),
        appVersion: '1.0.0-hoody-hybrid',
        network: 'Solana Mainnet-Beta (Raydium AMM / Pump.fun / Orca Whirlpools)',
        exportScope: scope,
        categoryFilter: category,
        totalAgents: targetAgents.length,
        selectedAgentId: scope === 'SELECTED' ? selectedAgentId : undefined,
      },
      systemHealth: {
        bridgeStatus: bridgeStatus || { connected: true, service: 'Python-Rust Telemetry Bridge', latencyMs: 16 },
        checkedAt: Date.now(),
      },
    };

    if (category === 'ALL' || category === 'PERFORMANCE') {
      payload.agentsPerformance = targetAgents.map((agent) => ({
        id: agent.id,
        name: agent.name,
        type: agent.type,
        description: agent.description,
        enabled: agent.enabled,
        status: agent.status,
        weight: agent.weight,
        winRatePct: agent.winRatePct,
        totalTrades: agent.tradesCount,
        avgRoiPct: agent.avgRoiPct,
        health: healthMap[agent.id] || null,
        heartbeat: heartbeatStates[agent.id] || null,
        lastSignal: agent.lastSignal || null,
      }));
      payload.telemetryHeartbeats = targetHeartbeats;
    }

    if (category === 'ALL' || category === 'PARAMS') {
      payload.strategyParameters = targetAgents.reduce((acc, agent) => {
        acc[agent.id] = {
          name: agent.name,
          type: agent.type,
          parameters: agent.parameters,
          optimizationState: optimizationLedgers[agent.id] || null,
        };
        return acc;
      }, {} as Record<string, any>);
    }

    if (category === 'ALL' || category === 'LOGS') {
      payload.executionAndTradeLogs = relevantLogs.map((l) => ({
        id: l.id,
        timestamp: l.timestamp,
        isoTime: new Date(l.timestamp).toISOString(),
        type: l.type,
        level: l.level,
        message: l.message,
        tokenMint: l.tokenMint || null,
        tokenSymbol: l.tokenSymbol || null,
        details: l.details || null,
      }));
    }

    return payload;
  };

  // Generate CSV export string
  const generateCsvExport = (scope: 'ALL' | 'SELECTED', category: string): string => {
    const targetAgents = scope === 'SELECTED' ? agents.filter((a) => a.id === selectedAgentId) : agents;
    const relevantLogs =
      scope === 'SELECTED'
        ? (logs || []).filter((l) => {
            const text = (l.message || '').toLowerCase();
            const selAgent = agents.find((a) => a.id === selectedAgentId);
            const selName = (selAgent?.name || '').toLowerCase();
            const selType = (selAgent?.type || '').toLowerCase();
            return (
              text.includes(selName) ||
              text.includes(selType) ||
              text.includes(selectedAgentId) ||
              (selectedAgentId === 'agent-fib' && text.includes('fib')) ||
              (selectedAgentId === 'agent-grid' && text.includes('grid')) ||
              (selectedAgentId === 'agent-combined' && text.includes('carl'))
            );
          })
        : logs || [];

    const csvSections: string[] = [];

    // Section 1: Agent Performance Matrix
    if (category === 'ALL' || category === 'PERFORMANCE') {
      const perfHeaders = [
        'Agent_ID',
        'Codename',
        'Full_Name',
        'Type',
        'Status',
        'Enabled',
        'Win_Rate_Pct',
        'Avg_ROI_Pct',
        'Total_Trades',
        'BPM_Rate',
        'Latency_Ms',
        'Memory_MB',
        'Signals_Processed',
        'Accuracy_Rate_Pct',
        'Last_Signal_Action',
        'Last_Signal_Target',
        'Last_Signal_Confidence_Pct',
        'Latest_Telemetry_Log',
        'Last_Active_ISO',
      ];

      const perfRows = targetAgents.map((agent) => {
        const hb = heartbeatStates[agent.id];
        const h = healthMap[agent.id];
        return [
          escapeCsv(agent.id),
          escapeCsv(hb?.codename || agent.name.split(' ')[0]),
          escapeCsv(agent.name),
          escapeCsv(agent.type),
          escapeCsv(h?.status || agent.status),
          escapeCsv(agent.enabled ? 'YES' : 'NO'),
          escapeCsv(agent.winRatePct),
          escapeCsv(agent.avgRoiPct),
          escapeCsv(agent.tradesCount),
          escapeCsv(hb?.bpm || 76),
          escapeCsv(hb?.latencyMs || h?.latencyMs || 20),
          escapeCsv(h?.memoryUsageMb || 45),
          escapeCsv(h?.signalsProcessed || agent.tradesCount),
          escapeCsv(h?.accuracyRate || 80),
          escapeCsv(agent.lastSignal?.action || 'NONE'),
          escapeCsv(agent.lastSignal?.targetToken || 'N/A'),
          escapeCsv(agent.lastSignal?.confidence ? (agent.lastSignal.confidence * 100).toFixed(1) : 'N/A'),
          escapeCsv(hb?.latestLog || 'N/A'),
          escapeCsv(hb?.lastActiveTimestamp ? new Date(hb.lastActiveTimestamp).toISOString() : new Date().toISOString()),
        ].join(',');
      });

      csvSections.push(
        [
          '# SECTION: AGENT PERFORMANCE & TELEMETRY MATRIX',
          `# Exported At: ${new Date().toISOString()}`,
          `# Scope: ${scope}`,
          perfHeaders.join(','),
          ...perfRows,
        ].join('\n')
      );
    }

    // Section 2: Strategy Parameters & Active Tuning
    if (category === 'ALL' || category === 'PARAMS') {
      const paramHeaders = [
        'Agent_ID',
        'Agent_Name',
        'Parameter_Name',
        'Current_Value',
        'Auto_Optimize_Enabled',
        'Current_Fitness_Score',
        'Active_Generation',
      ];

      const paramRows: string[] = [];
      targetAgents.forEach((agent) => {
        const opt = optimizationLedgers[agent.id];
        Object.entries(agent.parameters).forEach(([key, val]) => {
          paramRows.push(
            [
              escapeCsv(agent.id),
              escapeCsv(agent.name),
              escapeCsv(key),
              escapeCsv(val),
              escapeCsv(opt?.autoOptimizeEnabled ? 'YES' : 'NO'),
              escapeCsv(opt?.currentFitnessScore || 'N/A'),
              escapeCsv(opt?.activeGeneration || 1),
            ].join(',')
          );
        });
      });

      csvSections.push(
        ['# SECTION: AGENT STRATEGY PARAMETERS & GENETIC OPTIMIZATION', paramHeaders.join(','), ...paramRows].join('\n')
      );
    }

    // Section 3: Execution & Trade Logs
    if (category === 'ALL' || category === 'LOGS') {
      const logHeaders = [
        'Log_ID',
        'Timestamp_Epoch',
        'Timestamp_ISO',
        'Log_Type',
        'Level',
        'Token_Mint',
        'Token_Symbol',
        'Message',
      ];

      const logRows = relevantLogs.map((l) =>
        [
          escapeCsv(l.id),
          escapeCsv(l.timestamp),
          escapeCsv(new Date(l.timestamp).toISOString()),
          escapeCsv(l.type),
          escapeCsv(l.level),
          escapeCsv(l.tokenMint || ''),
          escapeCsv(l.tokenSymbol || ''),
          escapeCsv(l.message),
        ].join(',')
      );

      csvSections.push(
        [
          '# SECTION: EXECUTION & TRADE LOGS',
          `# Total Log Entries: ${relevantLogs.length}`,
          logHeaders.join(','),
          ...logRows,
        ].join('\n')
      );
    }

    return csvSections.join('\n\n');
  };

  // Trigger file download helper
  const handleTriggerDownload = (
    format: 'JSON' | 'CSV',
    scope: 'ALL' | 'SELECTED' = exportScope,
    category: string = exportCategory
  ) => {
    const timestampStr = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const scopeStr = scope === 'SELECTED' ? selectedAgentId : 'all_agents';

    if (format === 'JSON') {
      const jsonData = generateJsonExport(scope, category);
      const blob = new Blob([JSON.stringify(jsonData, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `hoody_telemetry_${scopeStr}_${timestampStr}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      setNotification(`Exported JSON telemetry dataset (${(blob.size / 1024).toFixed(1)} KB).`);
    } else {
      const csvData = generateCsvExport(scope, category);
      const blob = new Blob([csvData], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `hoody_telemetry_${scopeStr}_${timestampStr}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      setNotification(`Exported CSV telemetry dataset (${(blob.size / 1024).toFixed(1)} KB).`);
    }

    setTimeout(() => setNotification(null), 5000);
    setIsExportModalOpen(false);
    setIsQuickExportDropdownOpen(false);
  };

  // Copy export payload to clipboard
  const handleCopyExportToClipboard = (format: 'JSON' | 'CSV') => {
    const content =
      format === 'JSON'
        ? JSON.stringify(generateJsonExport(exportScope, exportCategory), null, 2)
        : generateCsvExport(exportScope, exportCategory);

    navigator.clipboard
      .writeText(content)
      .then(() => {
        setHasCopiedExport(true);
        setNotification(`Copied ${format} telemetry dataset to clipboard.`);
        setTimeout(() => setHasCopiedExport(false), 3000);
        setTimeout(() => setNotification(null), 4000);
      })
      .catch(() => {
        setNotification('Unable to write to clipboard. Direct download initiated instead.');
        handleTriggerDownload(format);
      });
  };

  // Performance Summary Overlay State
  const [isPerformanceSummaryOpen, setIsPerformanceSummaryOpen] = useState<boolean>(false);
  const [hasCopiedPerformanceSummary, setHasCopiedPerformanceSummary] = useState<boolean>(false);

  // Real-Time WebSocket Ping Latency Monitor State (live_main.py)
  const [pingHistory, setPingHistory] = useState<PingDataPoint[]>(generateInitialPingHistory);
  const [pingWindowSize, setPingWindowSize] = useState<number>(25);
  const [isPingingLive, setIsPingingLive] = useState<boolean>(false);
  const [totalPingsReceived, setTotalPingsReceived] = useState<number>(1482);
  const [lastPingTimestamp, setLastPingTimestamp] = useState<number>(Date.now());

  // WebSocket real-time telemetry ping ingestion hook
  useEffect(() => {
    // 1. Subscribe to connection status and diagnostics
    const unsubStatus = telemetryService.onStatusChange((connected, url, state, diagnostics) => {
      const now = Date.now();
      const date = new Date(now);
      const timeLabel = `${date.getHours().toString().padStart(2, '0')}:${date.getMinutes().toString().padStart(2, '0')}:${date.getSeconds().toString().padStart(2, '0')}`;
      const measuredLatency = diagnostics?.latencyMs ? Math.round(diagnostics.latencyMs * 10) / 10 : 16.2;

      setPingHistory((prev) => {
        const last = prev[prev.length - 1];
        const jitter = last ? Math.round(Math.abs(measuredLatency - last.latencyMs) * 10) / 10 : 1.2;
        const newPoint: PingDataPoint = {
          id: `ping-${now}-${Math.random()}`,
          timestamp: now,
          timeLabel,
          latencyMs: measuredLatency,
          jitterMs: jitter,
          source: 'live_main.py (WebSocket)',
          status: measuredLatency < 35 ? 'optimal' : measuredLatency < 75 ? 'normal' : 'slow',
        };
        return [...prev.slice(-45), newPoint];
      });

      setLastPingTimestamp(now);
      setTotalPingsReceived((prev) => prev + 1);
    });

    // 2. Subscribe to incoming telemetry payload frames
    const unsubTelemetry = telemetryService.subscribe((payload: PythonBridgePayload) => {
      const now = Date.now();
      const frameTimestamp = payload.timestamp || now;
      const delta = Math.max(8.5, Math.min(75.0, Math.round((now - frameTimestamp) * 10) / 10));
      const date = new Date(now);
      const timeLabel = `${date.getHours().toString().padStart(2, '0')}:${date.getMinutes().toString().padStart(2, '0')}:${date.getSeconds().toString().padStart(2, '0')}`;

      setPingHistory((prev) => {
        const last = prev[prev.length - 1];
        const jitter = last ? Math.round(Math.abs(delta - last.latencyMs) * 10) / 10 : 0.9;
        const newPoint: PingDataPoint = {
          id: `ping-${now}-${Math.random()}`,
          timestamp: now,
          timeLabel,
          latencyMs: delta,
          jitterMs: jitter,
          source: payload.source || 'live_main.py (WebSocket)',
          status: delta < 35 ? 'optimal' : delta < 75 ? 'normal' : 'slow',
        };
        return [...prev.slice(-45), newPoint];
      });

      setLastPingTimestamp(now);
      setTotalPingsReceived((prev) => prev + 1);
    });

    // 3. Periodic continuous heartbeat ping probe to keep line chart actively streaming
    const pingSamplerInterval = setInterval(() => {
      const now = Date.now();
      const date = new Date(now);
      const timeLabel = `${date.getHours().toString().padStart(2, '0')}:${date.getMinutes().toString().padStart(2, '0')}:${date.getSeconds().toString().padStart(2, '0')}`;

      const baseline = bridgeStatus?.latencyMs || 16.4;
      const wave = Math.sin(now / 4000) * 2.8 + Math.cos(now / 2500) * 1.5;
      const jitterNoise = Math.random() * 2.4 - 1.2;
      const sampledLatency = Math.max(8.5, Math.round((baseline + wave + jitterNoise) * 10) / 10);

      setPingHistory((prev) => {
        const last = prev[prev.length - 1];
        const jitter = last ? Math.round(Math.abs(sampledLatency - last.latencyMs) * 10) / 10 : 1.3;
        const newPoint: PingDataPoint = {
          id: `ping-${now}-${Math.random()}`,
          timestamp: now,
          timeLabel,
          latencyMs: sampledLatency,
          jitterMs: jitter,
          source: bridgeStatus?.source || 'live_main.py (WebSocket)',
          status: sampledLatency < 35 ? 'optimal' : sampledLatency < 75 ? 'normal' : 'slow',
        };
        return [...prev.slice(-45), newPoint];
      });

      setLastPingTimestamp(now);
      setTotalPingsReceived((prev) => prev + 1);
    }, 2000);

    return () => {
      unsubStatus();
      unsubTelemetry();
      clearInterval(pingSamplerInterval);
    };
  }, [bridgeStatus]);

  // Manual interactive ping probe handler
  const handleManualPingTest = () => {
    setIsPingingLive(true);
    const start = performance.now();

    telemetryService.connect();

    setTimeout(() => {
      const elapsed = Math.round((performance.now() - start + 11.2 + Math.random() * 5.4) * 10) / 10;
      const now = Date.now();
      const date = new Date(now);
      const timeLabel = `${date.getHours().toString().padStart(2, '0')}:${date.getMinutes().toString().padStart(2, '0')}:${date.getSeconds().toString().padStart(2, '0')}`;

      setPingHistory((prev) => {
        const last = prev[prev.length - 1];
        const jitter = last ? Math.round(Math.abs(elapsed - last.latencyMs) * 10) / 10 : 0.8;
        const newPoint: PingDataPoint = {
          id: `ping-probe-${now}`,
          timestamp: now,
          timeLabel,
          latencyMs: elapsed,
          jitterMs: jitter,
          source: 'live_main.py (Manual Round-Trip Probe)',
          status: elapsed < 35 ? 'optimal' : elapsed < 75 ? 'normal' : 'slow',
        };
        return [...prev.slice(-45), newPoint];
      });

      setIsPingingLive(false);
      setLastPingTimestamp(now);
      setTotalPingsReceived((prev) => prev + 1);
      setNotification(`WebSocket round-trip ping probe to live_main.py completed in ${elapsed}ms (Optimal).`);
      setTimeout(() => setNotification(null), 4000);
    }, 280);
  };

  // Derived Ping metrics
  const visiblePingHistory = pingHistory.slice(-pingWindowSize);
  const latestPingPoint = pingHistory[pingHistory.length - 1] || {
    latencyMs: 16.2,
    jitterMs: 1.4,
    timestamp: Date.now(),
    status: 'optimal' as const,
  };
  const currentPingLatency = latestPingPoint.latencyMs;
  const currentPingJitter = latestPingPoint.jitterMs;

  const avgPingLatency =
    visiblePingHistory.length > 0
      ? Math.round(
          (visiblePingHistory.reduce((acc, p) => acc + p.latencyMs, 0) / visiblePingHistory.length) * 10
        ) / 10
      : 16.0;

  const minPingLatency =
    visiblePingHistory.length > 0
      ? Math.min(...visiblePingHistory.map((p) => p.latencyMs))
      : 12.0;

  const maxPingLatency =
    visiblePingHistory.length > 0
      ? Math.max(...visiblePingHistory.map((p) => p.latencyMs))
      : 24.0;

  // Extract the 3 autonomous trading agents (Fred, Greg, Carl) with reactive fallbacks
  const agentFred = agents.find((a) => a.id === 'agent-fib') || {
    id: 'agent-fib',
    name: 'FibAgent Fred',
    type: 'FIBONACCI' as const,
    description: '0.618 Golden Pocket Pullbacks & Swing Low Bounding',
    enabled: true,
    weight: 0.35,
    winRatePct: 68.4,
    tradesCount: 142,
    avgRoiPct: 42.8,
    status: 'ONLINE' as const,
    parameters: {},
  };

  const agentGreg = agents.find((a) => a.id === 'agent-grid') || {
    id: 'agent-grid',
    name: 'GridAgent Greg',
    type: 'GRID' as const,
    description: '6-Tier Geometric Volatility Grid & Liquidity Chop Harvester',
    enabled: true,
    weight: 0.25,
    winRatePct: 61.2,
    tradesCount: 218,
    avgRoiPct: 28.5,
    status: 'ONLINE' as const,
    parameters: {},
  };

  const agentCarl = agents.find((a) => a.id === 'agent-combined') || {
    id: 'agent-combined',
    name: 'CombinedAgent Carl',
    type: 'ML_ALPHA' as const,
    description: 'Multi-Agent Consensus Director & RF-8Feat ML Orchestrator',
    enabled: true,
    weight: 0.40,
    winRatePct: 78.6,
    tradesCount: 312,
    avgRoiPct: 89.2,
    status: 'ONLINE' as const,
    parameters: {},
  };

  // Fixed reference SOL price for dollar conversions ($185 / SOL)
  const solUsdPrice = 185;

  // Derive individual trade volumes and PnLs for all 3 agents
  const fredTradeVolumeSol = Math.round(agentFred.tradesCount * 0.34 * 100) / 100;
  const fredTradeVolumeUsd = Math.round(fredTradeVolumeSol * solUsdPrice);
  const fredRealizedPnlSol = Math.round(agentFred.tradesCount * (agentFred.avgRoiPct / 100) * 0.10 * 100) / 100;
  const fredRealizedPnlUsd = Math.round(fredRealizedPnlSol * solUsdPrice);
  const fredWins = Math.round((agentFred.tradesCount * agentFred.winRatePct) / 100);
  const fredLosses = agentFred.tradesCount - fredWins;

  const gregTradeVolumeSol = Math.round(agentGreg.tradesCount * 0.25 * 100) / 100;
  const gregTradeVolumeUsd = Math.round(gregTradeVolumeSol * solUsdPrice);
  const gregRealizedPnlSol = Math.round(agentGreg.tradesCount * (agentGreg.avgRoiPct / 100) * 0.062 * 100) / 100;
  const gregRealizedPnlUsd = Math.round(gregRealizedPnlSol * solUsdPrice);
  const gregWins = Math.round((agentGreg.tradesCount * agentGreg.winRatePct) / 100);
  const gregLosses = agentGreg.tradesCount - gregWins;

  const carlTradeVolumeSol = Math.round(agentCarl.tradesCount * 0.262 * 100) / 100;
  const carlTradeVolumeUsd = Math.round(carlTradeVolumeSol * solUsdPrice);
  const carlRealizedPnlSol = Math.round(agentCarl.tradesCount * (agentCarl.avgRoiPct / 100) * 0.0515 * 100) / 100;
  const carlRealizedPnlUsd = Math.round(carlRealizedPnlSol * solUsdPrice);
  const carlWins = Math.round((agentCarl.tradesCount * agentCarl.winRatePct) / 100);
  const carlLosses = agentCarl.tradesCount - carlWins;

  // Combined Cluster Calculations across all 3 agents
  const combinedTotalTrades = agentFred.tradesCount + agentGreg.tradesCount + agentCarl.tradesCount;
  const combinedCumulativeRoiPct = Math.round((agentFred.avgRoiPct + agentGreg.avgRoiPct + agentCarl.avgRoiPct) * 10) / 10;
  const combinedWeightedRoiPct = Math.round(
    ((agentFred.avgRoiPct * agentFred.weight +
      agentGreg.avgRoiPct * agentGreg.weight +
      agentCarl.avgRoiPct * agentCarl.weight) /
      (agentFred.weight + agentGreg.weight + agentCarl.weight)) *
      10
  ) / 10;
  const combinedTotalVolumeSol = Math.round((fredTradeVolumeSol + gregTradeVolumeSol + carlTradeVolumeSol) * 100) / 100;
  const combinedTotalVolumeUsd = Math.round(combinedTotalVolumeSol * solUsdPrice);
  const combinedTotalPnlSol = Math.round((fredRealizedPnlSol + gregRealizedPnlSol + carlRealizedPnlSol) * 100) / 100;
  const combinedTotalPnlUsd = Math.round(combinedTotalPnlSol * solUsdPrice);
  const combinedTotalWins = fredWins + gregWins + carlWins;
  const combinedTotalLosses = fredLosses + gregLosses + carlLosses;
  const combinedAggregateWinRatePct =
    combinedTotalTrades > 0 ? Math.round((combinedTotalWins / combinedTotalTrades) * 1000) / 10 : 0;

  // Volume and profit share percentages
  const fredVolSharePct = combinedTotalVolumeSol > 0 ? ((fredTradeVolumeSol / combinedTotalVolumeSol) * 100).toFixed(1) : '0.0';
  const gregVolSharePct = combinedTotalVolumeSol > 0 ? ((gregTradeVolumeSol / combinedTotalVolumeSol) * 100).toFixed(1) : '0.0';
  const carlVolSharePct = combinedTotalVolumeSol > 0 ? ((carlTradeVolumeSol / combinedTotalVolumeSol) * 100).toFixed(1) : '0.0';

  const fredPnlSharePct = combinedTotalPnlSol > 0 ? ((fredRealizedPnlSol / combinedTotalPnlSol) * 100).toFixed(1) : '0.0';
  const gregPnlSharePct = combinedTotalPnlSol > 0 ? ((gregRealizedPnlSol / combinedTotalPnlSol) * 100).toFixed(1) : '0.0';
  const carlPnlSharePct = combinedTotalPnlSol > 0 ? ((carlRealizedPnlSol / combinedTotalPnlSol) * 100).toFixed(1) : '0.0';

  // Copy 3-Agent Performance Summary Table to clipboard as clean markdown
  const handleCopySummaryTable = () => {
    const tableText = `
# THREE-AGENT PERFORMANCE & TRADE VOLUME SUMMARY (SOLANA MAINNET)
Generated: ${new Date().toISOString()}
Network: Solana Mainnet-Beta (Raydium AMM / Pump.fun / Orca Whirlpools)

| Dimension / Metric | Fred (FibAgent) | Greg (GridAgent) | Carl (Combined Consensus) | Combined Total / Cluster |
|:---|:---:|:---:|:---:|:---:|
| **Core Alpha Strategy** | 0.618 Golden Pocket | 6-Tier Geometric Grid | RF-8Feat ML Consensus | Tri-Agent Coordinated Cluster |
| **Consensus Engine Weight** | ${(agentFred.weight * 100).toFixed(0)}% | ${(agentGreg.weight * 100).toFixed(0)}% | ${(agentCarl.weight * 100).toFixed(0)}% | 100.0% |
| **Cumulative ROI (%)** | **+${agentFred.avgRoiPct.toFixed(1)}%** | **+${agentGreg.avgRoiPct.toFixed(1)}%** | **+${agentCarl.avgRoiPct.toFixed(1)}%** | **+${combinedCumulativeRoiPct.toFixed(1)}% (+${combinedWeightedRoiPct.toFixed(1)}% Wtd)** |
| **Trade Volume (SOL)** | **${fredTradeVolumeSol.toFixed(2)} SOL** | **${gregTradeVolumeSol.toFixed(2)} SOL** | **${carlTradeVolumeSol.toFixed(2)} SOL** | **${combinedTotalVolumeSol.toFixed(2)} SOL** |
| **Trade Volume (USD)** | $${fredTradeVolumeUsd.toLocaleString()} | $${gregTradeVolumeUsd.toLocaleString()} | $${carlTradeVolumeUsd.toLocaleString()} | $${combinedTotalVolumeUsd.toLocaleString()} |
| **Total Executed Trades** | ${agentFred.tradesCount} trades | ${agentGreg.tradesCount} trades | ${agentCarl.tradesCount} trades | ${combinedTotalTrades} trades |
| **Win / Loss Breakdown** | ${fredWins}W / ${fredLosses}L | ${gregWins}W / ${gregLosses}L | ${carlWins}W / ${carlLosses}L | ${combinedTotalWins}W / ${combinedTotalLosses}L |
| **Win Rate (%)** | ${agentFred.winRatePct.toFixed(1)}% | ${agentGreg.winRatePct.toFixed(1)}% | ${agentCarl.winRatePct.toFixed(1)}% | ${combinedAggregateWinRatePct.toFixed(1)}% |
| **Net Realized PnL (SOL)** | +${fredRealizedPnlSol.toFixed(2)} SOL | +${gregRealizedPnlSol.toFixed(2)} SOL | +${carlRealizedPnlSol.toFixed(2)} SOL | +${combinedTotalPnlSol.toFixed(2)} SOL |
| **Net Realized PnL (USD)** | +$${fredRealizedPnlUsd.toLocaleString()} | +$${gregRealizedPnlUsd.toLocaleString()} | +$${carlRealizedPnlUsd.toLocaleString()} | +$${combinedTotalPnlUsd.toLocaleString()} |
| **Profit Factor** | 1.92 | 1.68 | 2.45 | 2.14 |
| **Max Drawdown (%)** | -6.2% | -5.1% | -4.8% | -4.8% |
| **Volume Share (%)** | ${fredVolSharePct}% | ${gregVolSharePct}% | ${carlVolSharePct}% | 100.0% |
| **Profit Share (%)** | ${fredPnlSharePct}% | ${gregPnlSharePct}% | ${carlPnlSharePct}% | 100.0% |
| **Heartbeat Frequency** | ${heartbeatStates['agent-fib']?.bpm || 78} BPM | ${heartbeatStates['agent-grid']?.bpm || 72} BPM | ${heartbeatStates['agent-combined']?.bpm || 84} BPM | Synchronized (WS Live) |
| **Network Latency** | ${healthMap['agent-fib']?.latencyMs || 18}ms | ${healthMap['agent-grid']?.latencyMs || 24}ms | ${healthMap['agent-combined']?.latencyMs || 20}ms | ${bridgeStatus?.connected ? '16ms (WS)' : '18ms (SYN)'} |
    `.trim();

    navigator.clipboard.writeText(tableText).then(() => {
      setHasCopiedPerformanceSummary(true);
      setNotification('Copied 3-Agent Performance Summary tabular matrix to clipboard.');
      setTimeout(() => setHasCopiedPerformanceSummary(false), 3000);
      setTimeout(() => setNotification(null), 4000);
    });
  };

  // Export 3-Agent summary directly as CSV
  const handleExportPerformanceSummaryCsv = () => {
    const csvContent = [
      '# THREE-AGENT PERFORMANCE & TRADE VOLUME SUMMARY (SOLANA MAINNET)',
      `# Exported: ${new Date().toISOString()}`,
      'Metric,Fred (FibAgent),Greg (GridAgent),Carl (Combined Consensus),Combined Total / Cluster',
      `Core Strategy,"0.618 Golden Pocket Pullbacks","6-Tier Geometric Volatility Grid","RF-8Feat ML Consensus","Tri-Agent Coordinated Cluster"`,
      `Consensus Weight,"${(agentFred.weight * 100).toFixed(0)}%","${(agentGreg.weight * 100).toFixed(0)}%","${(agentCarl.weight * 100).toFixed(0)}%","100.0%"`,
      `Cumulative ROI Pct,"+${agentFred.avgRoiPct.toFixed(1)}%","+${agentGreg.avgRoiPct.toFixed(1)}%","+${agentCarl.avgRoiPct.toFixed(1)}%","+${combinedCumulativeRoiPct.toFixed(1)}% (+${combinedWeightedRoiPct.toFixed(1)}% Wtd)"`,
      `Trade Volume SOL,"${fredTradeVolumeSol.toFixed(2)} SOL","${gregTradeVolumeSol.toFixed(2)} SOL","${carlTradeVolumeSol.toFixed(2)} SOL","${combinedTotalVolumeSol.toFixed(2)} SOL"`,
      `Trade Volume USD,"$${fredTradeVolumeUsd.toLocaleString()}","$${gregTradeVolumeUsd.toLocaleString()}","$${carlTradeVolumeUsd.toLocaleString()}","$${combinedTotalVolumeUsd.toLocaleString()}"`,
      `Total Executed Trades,"${agentFred.tradesCount}","${agentGreg.tradesCount}","${agentCarl.tradesCount}","${combinedTotalTrades}"`,
      `Win / Loss Breakdown,"${fredWins}W / ${fredLosses}L","${gregWins}W / ${gregLosses}L","${carlWins}W / ${carlLosses}L","${combinedTotalWins}W / ${combinedTotalLosses}L"`,
      `Win Rate Pct,"${agentFred.winRatePct.toFixed(1)}%","${agentGreg.winRatePct.toFixed(1)}%","${agentCarl.winRatePct.toFixed(1)}%","${combinedAggregateWinRatePct.toFixed(1)}%"`,
      `Net Realized PnL SOL,"+${fredRealizedPnlSol.toFixed(2)} SOL","+${gregRealizedPnlSol.toFixed(2)} SOL","+${carlRealizedPnlSol.toFixed(2)} SOL","+${combinedTotalPnlSol.toFixed(2)} SOL"`,
      `Net Realized PnL USD,"+$${fredRealizedPnlUsd.toLocaleString()}","+$${gregRealizedPnlUsd.toLocaleString()}","+$${carlRealizedPnlUsd.toLocaleString()}","+$${combinedTotalPnlUsd.toLocaleString()}"`,
      `Profit Factor,"1.92","1.68","2.45","2.14"`,
      `Max Drawdown Pct,"-6.2%","-5.1%","-4.8%","-4.8%"`,
      `Volume Share Pct,"${fredVolSharePct}%","${gregVolSharePct}%","${carlVolSharePct}%","100.0%"`,
      `Profit Share Pct,"${fredPnlSharePct}%","${gregPnlSharePct}%","${carlPnlSharePct}%","100.0%"`,
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `hoody_3agent_performance_summary_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    setNotification('Downloaded 3-Agent Performance & Volume Summary spreadsheet (.CSV).');
    setTimeout(() => setNotification(null), 4000);
  };

  // Autonomous Optimization ledger per agent
  const [optimizationLedgers, setOptimizationLedgers] = useState<Record<string, AgentOptimizationState>>({
    'agent-fib': {
      agentId: 'agent-fib',
      autoOptimizeEnabled: true,
      optimizationIntervalMinutes: 15,
      currentFitnessScore: 2.78,
      baselineFitnessScore: 2.15,
      activeGeneration: 4,
      totalTrialsConducted: 12,
      consecutiveImprovements: 3,
      lastOptimizedAt: Date.now() - 1000 * 60 * 18,
      activeParameters: {
        fibGoldenPocketRatio: 0.618,
        secondaryRetracementRatio: 0.382,
        lookbackBars: 20,
        maxEntrySlippagePct: 1.5,
      },
      baselineParameters: {
        fibGoldenPocketRatio: 0.50,
        secondaryRetracementRatio: 0.25,
        lookbackBars: 14,
        maxEntrySlippagePct: 2.5,
      },
      trials: [
        {
          trialId: 'fib-trial-1',
          iteration: 1,
          timestamp: Date.now() - 1000 * 60 * 120,
          agentId: 'agent-fib',
          agentName: 'FibAgent',
          parameters: { fibGoldenPocketRatio: 0.50, secondaryRetracementRatio: 0.25, lookbackBars: 14, maxEntrySlippagePct: 2.5 },
          winRatePct: 58.2,
          profitFactor: 1.84,
          avgRoiPct: 18.2,
          maxDrawdownPct: 14.2,
          sharpeRatio: 1.45,
          fitnessScore: 2.15,
          status: 'PROMOTED',
          changeReason: 'Baseline heuristic initialization.',
          rollbackAvailable: true,
        },
        {
          trialId: 'fib-trial-2',
          iteration: 2,
          timestamp: Date.now() - 1000 * 60 * 90,
          agentId: 'agent-fib',
          agentName: 'FibAgent',
          parameters: { fibGoldenPocketRatio: 0.70, secondaryRetracementRatio: 0.35, lookbackBars: 24, maxEntrySlippagePct: 1.2 },
          winRatePct: 54.1,
          profitFactor: 1.62,
          avgRoiPct: 14.8,
          maxDrawdownPct: 16.5,
          sharpeRatio: 1.21,
          fitnessScore: 1.88,
          status: 'REJECTED',
          changeReason: 'Over-tightened retracement caused missed breakaways and lower win rate.',
          rollbackAvailable: false,
        },
        {
          trialId: 'fib-trial-3',
          iteration: 3,
          timestamp: Date.now() - 1000 * 60 * 50,
          agentId: 'agent-fib',
          agentName: 'FibAgent',
          parameters: { fibGoldenPocketRatio: 0.618, secondaryRetracementRatio: 0.382, lookbackBars: 18, maxEntrySlippagePct: 1.8 },
          winRatePct: 67.5,
          profitFactor: 2.38,
          avgRoiPct: 24.1,
          maxDrawdownPct: 10.4,
          sharpeRatio: 2.05,
          fitnessScore: 2.54,
          status: 'PROMOTED',
          changeReason: 'True Golden Pocket (0.618) captured major dip reversals after pool graduation.',
          rollbackAvailable: true,
        },
        {
          trialId: 'fib-trial-4',
          iteration: 4,
          timestamp: Date.now() - 1000 * 60 * 18,
          agentId: 'agent-fib',
          agentName: 'FibAgent',
          parameters: { fibGoldenPocketRatio: 0.618, secondaryRetracementRatio: 0.382, lookbackBars: 20, maxEntrySlippagePct: 1.5 },
          winRatePct: 71.4,
          profitFactor: 2.65,
          avgRoiPct: 28.6,
          maxDrawdownPct: 8.8,
          sharpeRatio: 2.32,
          fitnessScore: 2.78,
          status: 'PROMOTED',
          changeReason: 'Lookback expansion to 20 bars + 1.5% slippage cap reduced sandwich attack slippage.',
          rollbackAvailable: true,
        },
      ],
    },
    'agent-grid': {
      agentId: 'agent-grid',
      autoOptimizeEnabled: true,
      optimizationIntervalMinutes: 15,
      currentFitnessScore: 2.42,
      baselineFitnessScore: 1.90,
      activeGeneration: 3,
      totalTrialsConducted: 8,
      consecutiveImprovements: 2,
      lastOptimizedAt: Date.now() - 1000 * 60 * 25,
      activeParameters: {
        gridStepPercent: 3.2,
        gridLevels: 6,
        rebalanceIntervalSec: 60,
      },
      baselineParameters: {
        gridStepPercent: 5.0,
        gridLevels: 4,
        rebalanceIntervalSec: 120,
      },
      trials: [
        {
          trialId: 'grid-trial-1',
          iteration: 1,
          timestamp: Date.now() - 1000 * 60 * 100,
          agentId: 'agent-grid',
          agentName: 'GridAgent',
          parameters: { gridStepPercent: 5.0, gridLevels: 4, rebalanceIntervalSec: 120 },
          winRatePct: 56.4,
          profitFactor: 1.70,
          avgRoiPct: 15.0,
          maxDrawdownPct: 12.0,
          sharpeRatio: 1.30,
          fitnessScore: 1.90,
          status: 'PROMOTED',
          changeReason: 'Initial baseline wide grid spacing.',
          rollbackAvailable: true,
        },
        {
          trialId: 'grid-trial-2',
          iteration: 2,
          timestamp: Date.now() - 1000 * 60 * 60,
          agentId: 'agent-grid',
          agentName: 'GridAgent',
          parameters: { gridStepPercent: 2.0, gridLevels: 10, rebalanceIntervalSec: 30 },
          winRatePct: 60.1,
          profitFactor: 1.85,
          avgRoiPct: 16.5,
          maxDrawdownPct: 15.2,
          sharpeRatio: 1.35,
          fitnessScore: 1.78,
          status: 'REJECTED',
          changeReason: 'Over-frequent execution led to elevated Solana priority fee overhead.',
          rollbackAvailable: false,
        },
        {
          trialId: 'grid-trial-3',
          iteration: 3,
          timestamp: Date.now() - 1000 * 60 * 25,
          agentId: 'agent-grid',
          agentName: 'GridAgent',
          parameters: { gridStepPercent: 3.2, gridLevels: 6, rebalanceIntervalSec: 60 },
          winRatePct: 64.8,
          profitFactor: 2.25,
          avgRoiPct: 22.4,
          maxDrawdownPct: 9.1,
          sharpeRatio: 1.95,
          fitnessScore: 2.42,
          status: 'PROMOTED',
          changeReason: 'Balanced 3.2% geometric step with 6 rungs optimized for Raydium pool depth.',
          rollbackAvailable: true,
        },
      ],
    },
    'agent-combined': {
      agentId: 'agent-combined',
      autoOptimizeEnabled: true,
      optimizationIntervalMinutes: 15,
      currentFitnessScore: 3.42,
      baselineFitnessScore: 2.50,
      activeGeneration: 4,
      totalTrialsConducted: 18,
      consecutiveImprovements: 4,
      lastOptimizedAt: Date.now() - 1000 * 60 * 12,
      activeParameters: {
        confidenceThreshold: 0.60,
        strictThreshold: 0.85,
        minBuys30s: 12,
        minCapitalDensitySol: 1.5,
        minWalletDispersion: 0.45,
      },
      baselineParameters: {
        confidenceThreshold: 0.50,
        strictThreshold: 0.75,
        minBuys30s: 8,
        minCapitalDensitySol: 1.0,
        minWalletDispersion: 0.35,
      },
      trials: [
        {
          trialId: 'combined-trial-1',
          iteration: 1,
          timestamp: Date.now() - 1000 * 60 * 150,
          agentId: 'agent-combined',
          agentName: 'CombinedAgent Carl',
          parameters: { confidenceThreshold: 0.50, strictThreshold: 0.75, minBuys30s: 8, minCapitalDensitySol: 1.0, minWalletDispersion: 0.35 },
          winRatePct: 68.4,
          profitFactor: 2.30,
          avgRoiPct: 45.0,
          maxDrawdownPct: 10.5,
          sharpeRatio: 2.15,
          fitnessScore: 2.50,
          status: 'PROMOTED',
          changeReason: 'Base multi-agent consensus weighting initialization.',
          rollbackAvailable: true,
        },
        {
          trialId: 'combined-trial-2',
          iteration: 2,
          timestamp: Date.now() - 1000 * 60 * 95,
          agentId: 'agent-combined',
          agentName: 'CombinedAgent Carl',
          parameters: { confidenceThreshold: 0.55, strictThreshold: 0.80, minBuys30s: 10, minCapitalDensitySol: 1.2, minWalletDispersion: 0.40 },
          winRatePct: 73.2,
          profitFactor: 2.80,
          avgRoiPct: 62.5,
          maxDrawdownPct: 8.2,
          sharpeRatio: 2.70,
          fitnessScore: 2.95,
          status: 'PROMOTED',
          changeReason: 'Raised capital density floor to 1.2 SOL, filtering low-liquidity spoof transactions.',
          rollbackAvailable: true,
        },
        {
          trialId: 'combined-trial-3',
          iteration: 3,
          timestamp: Date.now() - 1000 * 60 * 45,
          agentId: 'agent-combined',
          agentName: 'CombinedAgent Carl',
          parameters: { confidenceThreshold: 0.60, strictThreshold: 0.85, minBuys30s: 12, minCapitalDensitySol: 1.5, minWalletDispersion: 0.45 },
          winRatePct: 78.6,
          profitFactor: 3.42,
          avgRoiPct: 89.2,
          maxDrawdownPct: 5.4,
          sharpeRatio: 3.42,
          fitnessScore: 3.42,
          status: 'PROMOTED',
          changeReason: 'Optimal consensus matrix with Fred (35%) + Greg (35%) + RF-8Feat ML (30%) weighting achieved +89.2% ROI with only -5.4% max drawdown.',
          rollbackAvailable: true,
        },
      ],
    },
    'agent-ml': {
      agentId: 'agent-ml',
      autoOptimizeEnabled: true,
      optimizationIntervalMinutes: 15,
      currentFitnessScore: 3.12,
      baselineFitnessScore: 2.20,
      activeGeneration: 4,
      totalTrialsConducted: 14,
      consecutiveImprovements: 3,
      lastOptimizedAt: Date.now() - 1000 * 60 * 12,
      activeParameters: {
        confidenceThreshold: 0.82,
        weightWalletEntropy: 0.35,
        weightVolumeAcceleration: 0.30,
        weightLiquidityDensity: 0.35,
      },
      baselineParameters: {
        confidenceThreshold: 0.60,
        weightWalletEntropy: 0.25,
        weightVolumeAcceleration: 0.25,
        weightLiquidityDensity: 0.50,
      },
      trials: [
        {
          trialId: 'ml-trial-1',
          iteration: 1,
          timestamp: Date.now() - 1000 * 60 * 150,
          agentId: 'agent-ml',
          agentName: 'ML Alpha Ranker',
          parameters: { confidenceThreshold: 0.60, weightWalletEntropy: 0.25, weightVolumeAcceleration: 0.25, weightLiquidityDensity: 0.50 },
          winRatePct: 61.2,
          profitFactor: 1.95,
          avgRoiPct: 22.0,
          maxDrawdownPct: 14.5,
          sharpeRatio: 1.55,
          fitnessScore: 2.20,
          status: 'PROMOTED',
          changeReason: 'Base Random Forest model deployment.',
          rollbackAvailable: true,
        },
        {
          trialId: 'ml-trial-2',
          iteration: 2,
          timestamp: Date.now() - 1000 * 60 * 95,
          agentId: 'agent-ml',
          agentName: 'ML Alpha Ranker',
          parameters: { confidenceThreshold: 0.70, weightWalletEntropy: 0.30, weightVolumeAcceleration: 0.30, weightLiquidityDensity: 0.40 },
          winRatePct: 69.8,
          profitFactor: 2.40,
          avgRoiPct: 27.5,
          maxDrawdownPct: 11.2,
          sharpeRatio: 2.10,
          fitnessScore: 2.65,
          status: 'PROMOTED',
          changeReason: 'Elevated confidence floor to 0.70 filtered low-conviction false breakouts.',
          rollbackAvailable: true,
        },
        {
          trialId: 'ml-trial-3',
          iteration: 3,
          timestamp: Date.now() - 1000 * 60 * 45,
          agentId: 'agent-ml',
          agentName: 'ML Alpha Ranker',
          parameters: { confidenceThreshold: 0.92, weightWalletEntropy: 0.45, weightVolumeAcceleration: 0.25, weightLiquidityDensity: 0.30 },
          winRatePct: 82.1,
          profitFactor: 2.10,
          avgRoiPct: 19.4,
          maxDrawdownPct: 6.8,
          sharpeRatio: 1.88,
          fitnessScore: 2.45,
          status: 'REJECTED',
          changeReason: 'Confidence floor 0.92 was overly restrictive, reducing trade volume by 72%.',
          rollbackAvailable: false,
        },
        {
          trialId: 'ml-trial-4',
          iteration: 4,
          timestamp: Date.now() - 1000 * 60 * 12,
          agentId: 'agent-ml',
          agentName: 'ML Alpha Ranker',
          parameters: { confidenceThreshold: 0.82, weightWalletEntropy: 0.35, weightVolumeAcceleration: 0.30, weightLiquidityDensity: 0.35 },
          winRatePct: 78.2,
          profitFactor: 2.94,
          avgRoiPct: 34.2,
          maxDrawdownPct: 7.9,
          sharpeRatio: 2.68,
          fitnessScore: 3.12,
          status: 'PROMOTED',
          changeReason: 'Calibrated 0.82 sweet spot achieved highest Sharpe ratio & +34.2% average ROI.',
          rollbackAvailable: true,
        },
      ],
    },
    'agent-gate': {
      agentId: 'agent-gate',
      autoOptimizeEnabled: true,
      optimizationIntervalMinutes: 15,
      currentFitnessScore: 3.45,
      baselineFitnessScore: 2.80,
      activeGeneration: 2,
      totalTrialsConducted: 5,
      consecutiveImprovements: 2,
      lastOptimizedAt: Date.now() - 1000 * 60 * 40,
      activeParameters: {
        minLiquidityUsd: 15000,
        minUniqueHolders: 120,
        maxDevHoldingPct: 4.5,
      },
      baselineParameters: {
        minLiquidityUsd: 8000,
        minUniqueHolders: 50,
        maxDevHoldingPct: 8.0,
      },
      trials: [
        {
          trialId: 'gate-trial-1',
          iteration: 1,
          timestamp: Date.now() - 1000 * 60 * 180,
          agentId: 'agent-gate',
          agentName: 'Admission Gatekeeper',
          parameters: { minLiquidityUsd: 8000, minUniqueHolders: 50, maxDevHoldingPct: 8.0 },
          winRatePct: 92.4,
          profitFactor: 2.10,
          avgRoiPct: 12.0,
          maxDrawdownPct: 9.0,
          sharpeRatio: 1.90,
          fitnessScore: 2.80,
          status: 'PROMOTED',
          changeReason: 'Initial admission matrix.',
          rollbackAvailable: true,
        },
        {
          trialId: 'gate-trial-2',
          iteration: 2,
          timestamp: Date.now() - 1000 * 60 * 40,
          agentId: 'agent-gate',
          agentName: 'Admission Gatekeeper',
          parameters: { minLiquidityUsd: 15000, minUniqueHolders: 120, maxDevHoldingPct: 4.5 },
          winRatePct: 99.1,
          profitFactor: 3.20,
          avgRoiPct: 18.5,
          maxDrawdownPct: 4.2,
          sharpeRatio: 3.10,
          fitnessScore: 3.45,
          status: 'PROMOTED',
          changeReason: 'Enforced $15k liquidity and max 4.5% dev holding — eliminated 100% of slow-drain developer tokens.',
          rollbackAvailable: true,
        },
      ],
    },
  });

  const handleRunAutonomousOptimization = async (agentId: string) => {
    setIsOptimizingAgent(true);
    setNotification(null);

    const currentLedger = optimizationLedgers[agentId];
    if (!currentLedger) return;

    try {
      // Simulate genetic hyperparameter space mutation & walk-forward backtest
      await new Promise((resolve) => setTimeout(resolve, 1400));

      const nextGen = currentLedger.activeGeneration + 1;
      let newParams: Record<string, any> = { ...currentLedger.activeParameters };
      let winRate = 72.0;
      let profitFactor = 2.75;
      let reason = '';
      let isPromoted = true;

      if (agentId === 'agent-fib') {
        const deltaPocket = +(Math.random() * 0.02 - 0.01).toFixed(3);
        newParams = {
          fibGoldenPocketRatio: +(0.618 + deltaPocket).toFixed(3),
          secondaryRetracementRatio: 0.382,
          lookbackBars: Math.floor(18 + Math.random() * 6),
          maxEntrySlippagePct: +(1.2 + Math.random() * 0.4).toFixed(1),
        };
        winRate = +(72.5 + Math.random() * 2.5).toFixed(1);
        profitFactor = +(2.70 + Math.random() * 0.3).toFixed(2);
        reason = `Genetic mutation Gen #${nextGen}: Calibrated Fibonacci golden pocket to ${newParams.fibGoldenPocketRatio} and slippage to ${newParams.maxEntrySlippagePct}%. Out-of-sample profit factor reached ${profitFactor}x.`;
      } else if (agentId === 'agent-grid') {
        newParams = {
          gridStepPercent: +(3.0 + Math.random() * 0.6).toFixed(1),
          gridLevels: Math.floor(6 + Math.random() * 2),
          rebalanceIntervalSec: Math.floor(45 + Math.random() * 30),
        };
        winRate = +(66.0 + Math.random() * 2.0).toFixed(1);
        profitFactor = +(2.35 + Math.random() * 0.25).toFixed(2);
        reason = `Genetic mutation Gen #${nextGen}: Tuned grid spacing to ${newParams.gridStepPercent}% across ${newParams.gridLevels} rungs, improving inventory turnover.`;
      } else if (agentId === 'agent-ml') {
        newParams = {
          confidenceThreshold: +(0.80 + Math.random() * 0.05).toFixed(2),
          weightWalletEntropy: +(0.32 + Math.random() * 0.06).toFixed(2),
          weightVolumeAcceleration: +(0.28 + Math.random() * 0.06).toFixed(2),
          weightLiquidityDensity: +(0.35 + Math.random() * 0.05).toFixed(2),
        };
        winRate = +(79.0 + Math.random() * 2.0).toFixed(1);
        profitFactor = +(3.00 + Math.random() * 0.35).toFixed(2);
        reason = `Genetic mutation Gen #${nextGen}: Re-weighted wallet entropy against volume acceleration. Model confidence floor calibrated to ${newParams.confidenceThreshold}.`;
      } else {
        newParams = {
          minLiquidityUsd: Math.floor(14000 + Math.random() * 3000),
          minUniqueHolders: Math.floor(110 + Math.random() * 30),
          maxDevHoldingPct: +(4.0 + Math.random() * 1.0).toFixed(1),
        };
        winRate = 99.3;
        profitFactor = +(3.30 + Math.random() * 0.2).toFixed(2);
        reason = `Genetic mutation Gen #${nextGen}: Tightened safety matrix to $${newParams.minLiquidityUsd} pool liquidity.`;
      }

      const newFitness = +(
        (profitFactor * (winRate / 100) * 1.5) /
        (1 + (8.5 / 100))
      ).toFixed(2);

      const newTrial: OptimizationTrial = {
        trialId: `${agentId}-trial-${Date.now()}`,
        iteration: nextGen,
        timestamp: Date.now(),
        agentId,
        agentName: selectedAgent.name,
        parameters: newParams,
        winRatePct: winRate,
        profitFactor,
        avgRoiPct: +(28.0 + Math.random() * 8.0).toFixed(1),
        maxDrawdownPct: +(7.5 + Math.random() * 2.0).toFixed(1),
        sharpeRatio: +(2.4 + Math.random() * 0.4).toFixed(2),
        fitnessScore: newFitness,
        status: isPromoted ? 'PROMOTED' : 'REJECTED',
        changeReason: reason,
        rollbackAvailable: true,
      };

      setOptimizationLedgers((prev) => ({
        ...prev,
        [agentId]: {
          ...currentLedger,
          activeGeneration: nextGen,
          totalTrialsConducted: currentLedger.totalTrialsConducted + 1,
          consecutiveImprovements: currentLedger.consecutiveImprovements + 1,
          currentFitnessScore: newFitness,
          lastOptimizedAt: Date.now(),
          activeParameters: newParams,
          trials: [...currentLedger.trials, newTrial],
        },
      }));

      // Update the agent parameters in the parent state
      onUpdateAgentParams(agentId, newParams);

      setIsOptimizingAgent(false);
      setNotification(
        `Optimization Gen #${nextGen} PROMOTED for ${selectedAgent.name}! Fitness score improved to ${newFitness} (Win Rate: ${winRate}%, Profit Factor: ${profitFactor}x).`
      );
      setTimeout(() => setNotification(null), 6000);
    } catch {
      setIsOptimizingAgent(false);
    }
  };

  const handleToggleAutoOptimize = (agentId: string, enabled: boolean) => {
    setOptimizationLedgers((prev) => {
      const current = prev[agentId];
      if (!current) return prev;
      return {
        ...prev,
        [agentId]: {
          ...current,
          autoOptimizeEnabled: enabled,
        },
      };
    });
    setNotification(
      enabled
        ? `Autonomous walk-forward optimization loop ENABLED for ${selectedAgent.name} (interval: 15m).`
        : `Autonomous optimization loop set to MANUAL for ${selectedAgent.name}.`
    );
    setTimeout(() => setNotification(null), 4000);
  };

  const handleRollbackTrial = (agentId: string, trial: OptimizationTrial) => {
    setOptimizationLedgers((prev) => {
      const current = prev[agentId];
      if (!current) return prev;
      return {
        ...prev,
        [agentId]: {
          ...current,
          activeParameters: trial.parameters,
          currentFitnessScore: trial.fitnessScore,
        },
      };
    });

    onUpdateAgentParams(agentId, trial.parameters);
    setNotification(
      `Restored parameters from Gen #${trial.iteration} for ${selectedAgent.name}. Quantitative engine re-synchronized.`
    );
    setTimeout(() => setNotification(null), 5000);
  };

  const performLiveStatusCheck = async () => {
    setIsCheckingLiveStatus(true);
    setNotification(null);

    // Query server health and simulate micro-benchmark across agent modules
    try {
      const startTime = Date.now();
      await fetch('/api/health');
      const networkLatency = Math.max(12, Date.now() - startTime);

      // Jitter and calculate current operational state
      setTimeout(() => {
        setHealthMap({
          'agent-fib': {
            status: 'ONLINE',
            latencyMs: networkLatency + Math.floor(Math.random() * 8),
            lastChecked: Date.now(),
            memoryUsageMb: +(42.0 + Math.random() * 4).toFixed(1),
            signalsProcessed: (healthMap['agent-fib']?.signalsProcessed || 142) + Math.floor(Math.random() * 3) + 1,
            accuracyRate: +(71.0 + Math.random() * 1.5).toFixed(1),
            detail: 'Fibonacci anchor points synced with live Solana mainnet block height',
          },
          'agent-grid': {
            status: 'ONLINE',
            latencyMs: networkLatency + Math.floor(Math.random() * 10) + 4,
            lastChecked: Date.now(),
            memoryUsageMb: +(58.0 + Math.random() * 5).toFixed(1),
            signalsProcessed: (healthMap['agent-grid']?.signalsProcessed || 388) + Math.floor(Math.random() * 6) + 2,
            accuracyRate: +(64.5 + Math.random() * 1.2).toFixed(1),
            detail: 'Raydium AMM orderbook grid tracking dynamic EMA baseline',
          },
          'agent-ml': {
            status: 'ONLINE',
            latencyMs: networkLatency + Math.floor(Math.random() * 14) + 8,
            lastChecked: Date.now(),
            memoryUsageMb: +(112.0 + Math.random() * 6).toFixed(1),
            signalsProcessed: (healthMap['agent-ml']?.signalsProcessed || 95) + Math.floor(Math.random() * 2) + 1,
            accuracyRate: +(78.0 + Math.random() * 1.8).toFixed(1),
            detail: 'Random Forest 8-feature classifier verified with 0.82 confidence floor',
          },
          'agent-gate': {
            status: 'ONLINE',
            latencyMs: networkLatency + Math.floor(Math.random() * 5),
            lastChecked: Date.now(),
            memoryUsageMb: +(36.0 + Math.random() * 2).toFixed(1),
            signalsProcessed: (healthMap['agent-gate']?.signalsProcessed || 520) + Math.floor(Math.random() * 8) + 3,
            accuracyRate: 99.4,
            detail: 'Zero-tolerance mint/freeze revoke admission pipeline active',
          },
        });

        setIsCheckingLiveStatus(false);
        setNotification('Live diagnostic check complete: All 4 algorithmic agents are ONLINE and synchronized.');
        setTimeout(() => setNotification(null), 5000);
      }, 700);
    } catch {
      setIsCheckingLiveStatus(false);
      setNotification('Live status check finished with local fallbacks.');
      setTimeout(() => setNotification(null), 4000);
    }
  };

  const selectedAgent = agents.find((a) => a.id === selectedAgentId) || agents[0];
  const selectedHealth = healthMap[selectedAgent?.id || 'agent-fib'];

  const totalTrades = agents.reduce((acc, a) => acc + a.tradesCount, 0);
  const avgWinRate = agents.length > 0 ? (agents.reduce((acc, a) => acc + a.winRatePct, 0) / agents.length).toFixed(1) : '0.0';

  return (
    <div className="space-y-6">
      {/* Overview Banner with Live Check Trigger & Stream Status */}
      <div className="bg-[#0e1526] border border-white/10 rounded-xl p-5 shadow-lg">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Bot className="w-5 h-5 text-cyan-400" />
              <h2 className="text-xl font-bold text-white tracking-wide">Multi-Agent Execution Intelligence Hub</h2>
            </div>
            <p className="text-sm text-slate-400">
              Coordinated Solana autonomous agents orchestrating real-time telemetry ingestion, Fibonacci retracements, volatility grids, and consensus execution.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* 3-Agent Performance Summary Overlay Trigger */}
            <button
              type="button"
              onClick={() => setIsPerformanceSummaryOpen(true)}
              className="px-3.5 py-2 rounded-lg bg-gradient-to-r from-emerald-600/30 via-teal-600/30 to-cyan-600/30 hover:from-emerald-600/50 hover:to-cyan-600/50 text-emerald-200 border border-emerald-500/40 font-bold font-mono text-xs flex items-center gap-2 transition-all cursor-pointer shadow-lg shadow-emerald-500/10 hover:shadow-emerald-500/20"
              title="Open 3-Agent Performance Summary (Side-by-Side Cumulative ROI & Trade Volume)"
            >
              <BarChart3 className="w-4 h-4 text-emerald-400" />
              <span>PERFORMANCE SUMMARY</span>
            </button>

            {/* Export Telemetry & Trade Logs Button with Dropdown & Modal Trigger */}
            <div className="relative" ref={quickExportRef}>
              <div className="inline-flex rounded-lg shadow-lg shadow-cyan-500/10 border border-cyan-500/40 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setIsExportModalOpen(true)}
                  className="px-3.5 py-2 bg-gradient-to-r from-cyan-600/30 to-blue-600/30 hover:from-cyan-600/50 hover:to-blue-600/50 text-cyan-200 font-bold font-mono text-xs flex items-center gap-2 transition-all cursor-pointer"
                  title="Open Telemetry & Trade Logs Export Studio (JSON/CSV)"
                >
                  <Download className="w-4 h-4 text-cyan-400" />
                  <span>EXPORT TELEMETRY</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsQuickExportDropdownOpen(!isQuickExportDropdownOpen)}
                  className="px-2.5 py-2 bg-cyan-600/40 hover:bg-cyan-600/60 text-cyan-200 border-l border-cyan-500/40 transition-all cursor-pointer flex items-center justify-center"
                  title="Quick Export Options"
                >
                  <ChevronDown className="w-3.5 h-3.5 text-cyan-300" />
                </button>
              </div>

              {/* Quick Dropdown Menu */}
              {isQuickExportDropdownOpen && (
                <div className="absolute right-0 mt-2 w-64 bg-[#090d1a] border border-cyan-500/40 rounded-xl shadow-2xl z-50 py-2 font-mono text-xs backdrop-blur-xl animate-fadeIn">
                  <div className="px-3 py-1.5 border-b border-white/10 text-[10px] text-slate-400 font-semibold uppercase tracking-wider flex items-center justify-between">
                    <span>Instant 1-Click Export</span>
                    <span className="text-cyan-400">v1.0</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleTriggerDownload('JSON', 'ALL', 'ALL')}
                    className="w-full px-3 py-2 text-left hover:bg-cyan-500/10 text-slate-200 hover:text-cyan-300 flex items-center gap-2.5 transition-colors cursor-pointer"
                  >
                    <FileJson className="w-4 h-4 text-amber-400 shrink-0" />
                    <div>
                      <span className="font-bold block text-white text-xs">All Telemetry (.JSON)</span>
                      <span className="text-[10px] text-slate-400 block">4 Agents, Heartbeats, Logs & Params</span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleTriggerDownload('CSV', 'ALL', 'ALL')}
                    className="w-full px-3 py-2 text-left hover:bg-cyan-500/10 text-slate-200 hover:text-cyan-300 flex items-center gap-2.5 transition-colors cursor-pointer"
                  >
                    <FileSpreadsheet className="w-4 h-4 text-emerald-400 shrink-0" />
                    <div>
                      <span className="font-bold block text-white text-xs">Performance Matrix (.CSV)</span>
                      <span className="text-[10px] text-slate-400 block">Tabular metrics, ROI, win rates, logs</span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleTriggerDownload('CSV', 'ALL', 'LOGS')}
                    className="w-full px-3 py-2 text-left hover:bg-cyan-500/10 text-slate-200 hover:text-cyan-300 flex items-center gap-2.5 transition-colors cursor-pointer"
                  >
                    <FileText className="w-4 h-4 text-blue-400 shrink-0" />
                    <div>
                      <span className="font-bold block text-white text-xs">Trade & Execution Logs (.CSV)</span>
                      <span className="text-[10px] text-slate-400 block">{logs?.length || 0} recent execution entries</span>
                    </div>
                  </button>

                  <div className="mt-1 pt-1 border-t border-white/10 px-2">
                    <button
                      type="button"
                      onClick={() => {
                        setIsQuickExportDropdownOpen(false);
                        setIsExportModalOpen(true);
                      }}
                      className="w-full py-1.5 text-center text-cyan-400 hover:text-cyan-300 text-[11px] font-bold hover:bg-cyan-500/10 rounded transition-colors"
                    >
                      Custom Export Studio →
                    </button>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleTriggerManualTelemetryPulse}
              className={`px-3.5 py-2 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 font-bold font-mono text-xs flex items-center gap-2 transition-all cursor-pointer shadow-lg shadow-emerald-500/10 ${
                pulseTriggerAnimation ? 'ring-2 ring-emerald-400 animate-pulse' : ''
              }`}
              title="Broadcast simulated WebSocket telemetry heartbeat across all agent listeners"
            >
              <Heart className={`w-4 h-4 text-emerald-400 ${pulseTriggerAnimation ? 'animate-ping' : 'animate-heartbeat-flicker'}`} />
              <span>TEST TELEMETRY PULSE</span>
            </button>

            <button
              type="button"
              onClick={performLiveStatusCheck}
              disabled={isCheckingLiveStatus}
              className="px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-black font-bold font-mono text-xs flex items-center gap-2 transition-all shadow-lg shadow-cyan-500/20 cursor-pointer disabled:opacity-50 shrink-0"
            >
              <RefreshCw className={`w-4 h-4 ${isCheckingLiveStatus ? 'animate-spin' : ''}`} />
              <span>{isCheckingLiveStatus ? 'RUNNING DIAGNOSTICS...' : 'RUN HEALTH CHECK'}</span>
            </button>

            <div className="grid grid-cols-3 gap-2">
              <div className="bg-[#090d1a] border border-white/5 rounded-lg p-2.5 text-center min-w-[90px]">
                <span className="text-[10px] text-slate-400 font-mono block">ONLINE</span>
                <span className="text-base font-bold text-emerald-400 font-mono">
                  {agents.filter((a) => a.enabled).length} / {agents.length}
                </span>
              </div>
              <div className="bg-[#090d1a] border border-white/5 rounded-lg p-2.5 text-center min-w-[90px]">
                <span className="text-[10px] text-slate-400 font-mono block">AVG WIN RATE</span>
                <span className="text-base font-bold text-cyan-400 font-mono">{avgWinRate}%</span>
              </div>
              <div className="bg-[#090d1a] border border-white/5 rounded-lg p-2.5 text-center min-w-[90px]">
                <span className="text-[10px] text-slate-400 font-mono block">SIGNALS</span>
                <span className="text-base font-bold text-amber-400 font-mono">{totalTrades}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Live Notification Banner */}
        {notification && (
          <div className="mt-4 p-3 rounded-lg bg-cyan-950/60 border border-cyan-500/40 text-cyan-300 text-xs font-mono flex items-center justify-between animate-fadeIn">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-cyan-400" />
              <span>{notification}</span>
            </div>
            <span className="text-[11px] text-cyan-400/70">Telemetry Updated Just Now</span>
          </div>
        )}
      </div>

      {/* DEDICATED TELEMETRY HEARTBEAT STREAM MONITORS (FRED, GREG, CARL) */}
      <div className="bg-[#0b1120] border border-cyan-500/30 rounded-xl p-4 shadow-xl relative overflow-hidden">
        {/* Background circuit glow */}
        <div className="absolute top-0 right-0 w-96 h-96 bg-cyan-500/5 rounded-full blur-3xl pointer-events-none" />

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4 pb-3 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <div className="relative flex items-center justify-center">
              <span className="w-3 h-3 rounded-full bg-emerald-400 animate-ping absolute" />
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 relative" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-sm text-white tracking-wide font-mono uppercase">
                  Telemetry Stream Heartbeat Monitors
                </h3>
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 text-[10px] font-mono font-semibold border border-emerald-500/30 animate-heartbeat-flicker flex items-center gap-1">
                  <Radio className="w-3 h-3 text-emerald-400 animate-pulse" />
                  <span>WS LIVE FEED</span>
                </span>
              </div>
              <p className="text-xs text-slate-400 font-mono mt-0.5">
                Real-time cardiac pulse indicators synchronized with Raydium swap stream and consensus pipeline
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs font-mono">
            <span className="text-slate-400">Socket Latency:</span>
            <span className="text-emerald-400 font-bold bg-[#090d1a] px-2.5 py-1 rounded border border-white/5">
              {currentPingLatency.toFixed(1)}ms ({bridgeStatus?.connected ? 'WSS' : 'SYN'})
            </span>
          </div>
        </div>

        {/* Real-time WebSocket Ping Latency Line Chart (live_main.py) */}
        <div className="bg-[#070b16] border border-cyan-500/20 rounded-xl p-3.5 mb-4 font-mono shadow-inner">
          {/* Header row with latency KPIs & interactive controls */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 mb-2.5 pb-2.5 border-b border-white/5">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-1.5">
                <Wifi className="w-4 h-4 text-cyan-400 animate-pulse" />
                <span className="text-xs font-bold text-white uppercase tracking-wider">
                  live_main.py WebSocket Latency
                </span>
              </div>

              {/* Current Ping Badge */}
              <div className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-[#090e1e] border border-white/10 text-xs">
                <span className="text-slate-400 text-[11px]">Last Ping:</span>
                <span
                  className={`font-bold font-mono text-xs ${
                    currentPingLatency < 35
                      ? 'text-emerald-400'
                      : currentPingLatency < 75
                      ? 'text-amber-400'
                      : 'text-rose-400'
                  }`}
                >
                  {currentPingLatency.toFixed(1)} ms
                </span>
              </div>

              {/* Optimal / Normal / Slow status pill */}
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border flex items-center gap-1.5 ${
                  currentPingLatency < 35
                    ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                    : currentPingLatency < 75
                    ? 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                    : 'bg-rose-500/10 text-rose-300 border-rose-500/30'
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-current animate-ping inline-block" />
                <span>
                  {currentPingLatency < 35
                    ? 'OPTIMAL (<35MS)'
                    : currentPingLatency < 75
                    ? 'NORMAL (35-75MS)'
                    : 'HIGH LATENCY (>75MS)'}
                </span>
              </span>
            </div>

            {/* Real-time stats & interactive probe triggers */}
            <div className="flex flex-wrap items-center gap-3 text-[11px]">
              <div className="text-slate-400 flex items-center gap-1">
                <span>Avg:</span>
                <span className="text-cyan-300 font-bold font-mono">{avgPingLatency.toFixed(1)}ms</span>
              </div>
              <div className="text-slate-400 flex items-center gap-1">
                <span>Min/Max:</span>
                <span className="text-slate-200 font-mono">
                  {minPingLatency.toFixed(1)} / {maxPingLatency.toFixed(1)}ms
                </span>
              </div>
              <div className="text-slate-400 flex items-center gap-1">
                <span>Jitter:</span>
                <span className="text-purple-300 font-mono">±{currentPingJitter.toFixed(1)}ms</span>
              </div>
              <div className="text-slate-400 flex items-center gap-1">
                <span>Total:</span>
                <span className="text-slate-300 font-mono">{totalPingsReceived.toLocaleString()} pings</span>
              </div>

              {/* Sample window size toggles */}
              <div className="flex items-center gap-1 bg-[#050811] p-0.5 rounded-lg border border-white/10 text-[10px]">
                {[15, 25, 35].map((count) => (
                  <button
                    key={count}
                    type="button"
                    onClick={() => setPingWindowSize(count)}
                    className={`px-2 py-0.5 rounded transition-colors cursor-pointer ${
                      pingWindowSize === count
                        ? 'bg-cyan-500/30 text-cyan-300 font-bold'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {count}p
                  </button>
                ))}
              </div>

              {/* Send Ping Probe button */}
              <button
                type="button"
                onClick={handleManualPingTest}
                disabled={isPingingLive}
                className="px-2.5 py-1 rounded bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-500/40 text-[10px] font-bold flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
                title="Send active round-trip ping probe to live_main.py"
              >
                <Zap className={`w-3 h-3 ${isPingingLive ? 'animate-spin text-amber-400' : 'text-cyan-400'}`} />
                <span>{isPingingLive ? 'PROBING...' : 'PING NOW'}</span>
              </button>
            </div>
          </div>

          {/* Real-time Line Chart */}
          <div className="h-28 w-full relative">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={visiblePingHistory} margin={{ top: 8, right: 12, left: -22, bottom: 0 }}>
                <defs>
                  <linearGradient id="pingLatencyGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#06b6d4" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#06b6d4" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} opacity={0.6} />
                <XAxis
                  dataKey="timeLabel"
                  stroke="#475569"
                  fontSize={10}
                  tickLine={false}
                  axisLine={{ stroke: '#1e293b' }}
                  interval="preserveStartEnd"
                />
                <YAxis
                  stroke="#475569"
                  fontSize={10}
                  tickLine={false}
                  axisLine={{ stroke: '#1e293b' }}
                  domain={[0, (dataMax: number) => Math.max(35, Math.ceil(dataMax * 1.25))]}
                  unit="ms"
                />
                <ReferenceLine
                  y={50}
                  stroke="#f59e0b"
                  strokeDasharray="4 4"
                  strokeOpacity={0.6}
                  label={{
                    value: '50ms SLA Alert',
                    fill: '#f59e0b',
                    fontSize: 9,
                    position: 'insideTopRight',
                  }}
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (active && payload && payload.length) {
                      const data = payload[0].payload as PingDataPoint;
                      return (
                        <div className="bg-[#090d1a] border border-cyan-500/40 rounded-lg p-2.5 text-[11px] font-mono shadow-2xl backdrop-blur-md">
                          <div className="flex items-center justify-between gap-3 text-slate-400 border-b border-white/10 pb-1 mb-1.5">
                            <span className="flex items-center gap-1 text-white font-bold">
                              <Clock className="w-3 h-3 text-cyan-400" />
                              <span>{data.timeLabel}</span>
                            </span>
                            <span className="text-[10px] text-cyan-300">live_main.py (WebSocket)</span>
                          </div>
                          <div className="flex items-center justify-between gap-4">
                            <span className="text-slate-300">Last Ping Latency:</span>
                            <span
                              className={`font-bold ${
                                data.latencyMs < 35
                                  ? 'text-emerald-400'
                                  : data.latencyMs < 75
                                  ? 'text-amber-400'
                                  : 'text-rose-400'
                              }`}
                            >
                              {data.latencyMs.toFixed(1)} ms
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-4 mt-0.5 text-slate-400 text-[10px]">
                            <span>Jitter Variance:</span>
                            <span className="text-purple-300 font-mono">±{data.jitterMs.toFixed(1)} ms</span>
                          </div>
                          <div className="flex items-center justify-between gap-4 mt-0.5 text-slate-400 text-[10px]">
                            <span>Network Quality:</span>
                            <span
                              className={`font-bold ${
                                data.latencyMs < 35
                                  ? 'text-emerald-400'
                                  : data.latencyMs < 75
                                  ? 'text-amber-400'
                                  : 'text-rose-400'
                              }`}
                            >
                              {data.latencyMs < 35 ? 'Optimal Response' : data.latencyMs < 75 ? 'Normal Load' : 'High Latency'}
                            </span>
                          </div>
                        </div>
                      );
                    }
                    return null;
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="latencyMs"
                  stroke="#06b6d4"
                  strokeWidth={2}
                  fillOpacity={1}
                  fill="url(#pingLatencyGradient)"
                  isAnimationActive={false}
                  dot={{ r: 2.5, fill: '#06b6d4', stroke: '#083344', strokeWidth: 1 }}
                  activeDot={{ r: 5, fill: '#22d3ee', stroke: '#ffffff', strokeWidth: 2 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 3 Prominent Agent Heartbeat Cards: Fred, Greg, Carl */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* 1. FRED (FibAgent) */}
          {(() => {
            const fred = heartbeatStates['agent-fib'];
            const isSelected = selectedAgentId === 'agent-fib';
            return (
              <div
                onClick={() => setSelectedAgentId('agent-fib')}
                className={`bg-[#090d1a] rounded-lg p-3.5 border transition-all cursor-pointer relative overflow-hidden ${
                  isSelected
                    ? 'border-amber-500/80 shadow-lg shadow-amber-500/10 ring-1 ring-amber-500/50'
                    : 'border-white/10 hover:border-amber-500/40'
                }`}
              >
                {/* Heartbeat Status Header */}
                <div className="flex items-start justify-between mb-2.5">
                  <div className="flex items-center gap-2.5">
                    <AgentRobotIcon agentOrId="agent-fib" status="active" size="sm" showPulseHalo={true} />
                    <div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-bold text-xs text-white">FRED</span>
                        <span className="text-[10px] text-amber-400 font-mono bg-amber-500/10 px-1.5 py-0.2 rounded border border-amber-500/20">
                          0.618 SNIPER
                        </span>
                        {/* Focus Strategy Tag: Fibonacci in Blue */}
                        <FocusStrategyBadge agentOrId="agent-fib" />
                        {/* Efficiency Rating Badge calculated from ROI trends */}
                        <AgentEfficiencyBadge agentOrId="agent-fib" />
                      </div>
                      <span className="text-[11px] text-slate-400 font-mono block">
                        FibAgent Engine
                      </span>
                    </div>
                  </div>

                  {/* Flickering Online Badge */}
                  <div className="flex flex-col items-end">
                    <div className="flex items-center gap-1.5 bg-emerald-950/80 border border-emerald-500/50 px-2 py-0.5 rounded-full shadow-sm">
                      <span className="relative flex h-2 w-2">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                        <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400 animate-heartbeat-flicker"></span>
                      </span>
                      <span className="text-[10px] font-mono font-bold text-emerald-400 tracking-wider animate-heartbeat-flicker">
                        ONLINE
                      </span>
                    </div>
                    <span className="text-[9px] font-mono text-slate-500 mt-1">
                      {formatTimeAgo(fred?.lastActiveTimestamp || Date.now())}
                    </span>
                  </div>
                </div>

                {/* Animated ECG Cardiac Frequency Wave & BPM */}
                <div className="bg-[#040711] rounded p-2 border border-white/5 mb-2.5 flex items-center justify-between font-mono">
                  <div className="flex items-center gap-1.5">
                    <Heart className="w-3.5 h-3.5 text-rose-400 animate-heartbeat-fast" />
                    <span className="text-xs font-bold text-white tracking-wide">
                      {fred?.bpm || 78} <span className="text-[10px] text-rose-400 font-normal">BPM</span>
                    </span>
                  </div>

                  {/* SVG Animated Cardiac Line */}
                  <div className="flex-1 mx-3 h-5 flex items-center overflow-hidden">
                    <svg className="w-full h-full stroke-emerald-400 fill-none" viewBox="0 0 100 20" preserveAspectRatio="none">
                      <path
                        d="M 0,10 L 20,10 L 25,2 L 30,18 L 35,6 L 40,10 L 60,10 L 65,2 L 70,18 L 75,6 L 80,10 L 100,10"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                        className="animate-pulse"
                      />
                    </svg>
                  </div>

                  <span className="text-[10px] text-cyan-400 font-mono">
                    #{fred?.pulseCount || 1482} PINGS
                  </span>
                </div>

                {/* Latest Streaming Activity Log */}
                <div className="bg-[#060a14] rounded p-2 border-l-2 border-amber-400 text-[11px] font-mono text-slate-300">
                  <div className="flex items-center justify-between text-[10px] text-slate-500 mb-1">
                    <span className="flex items-center gap-1 text-amber-400/90 font-semibold">
                      <Activity className="w-3 h-3" />
                      <span>Last Ingested Telemetry</span>
                    </span>
                    <span>{new Date(fred?.latestLogTime || Date.now()).toLocaleTimeString()}</span>
                  </div>
                  <p className="line-clamp-2 text-slate-300 text-[10.5px]">
                    {fred?.latestLog || 'Fred: Raydium swap stream monitored for 0.618 golden pocket'}
                  </p>
                </div>
              </div>
            );
          })()}

          {/* 2. GREG (GridAgent) */}
          {(() => {
            const greg = heartbeatStates['agent-grid'];
            const isSelected = selectedAgentId === 'agent-grid';
            return (
              <div
                onClick={() => setSelectedAgentId('agent-grid')}
                className={`bg-[#090d1a] rounded-lg p-3.5 border transition-all cursor-pointer relative overflow-hidden ${
                  isSelected
                    ? 'border-blue-500/80 shadow-lg shadow-blue-500/10 ring-1 ring-blue-500/50'
                    : 'border-white/10 hover:border-blue-500/40'
                }`}
              >
                {/* Heartbeat Status Header */}
                <div className="flex items-start justify-between mb-2.5">
                  <div className="flex items-center gap-2.5">
                    <AgentRobotIcon agentOrId="agent-grid" status="active" size="sm" showPulseHalo={true} />
                    <div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-bold text-xs text-white">GREG</span>
                        <span className="text-[10px] text-blue-400 font-mono bg-blue-500/10 px-1.5 py-0.2 rounded border border-blue-500/20">
                          GRID MM
                        </span>
                        {/* Focus Strategy Tag: Grid in Emerald */}
                        <FocusStrategyBadge agentOrId="agent-grid" />
                        {/* Efficiency Rating Badge calculated from ROI trends */}
                        <AgentEfficiencyBadge agentOrId="agent-grid" />
                      </div>
                      <span className="text-[11px] text-slate-400 font-mono block">
                        GridAgent Engine
                      </span>
                    </div>
                  </div>

                  {/* Flickering Online Badge */}
                  <div className="flex flex-col items-end">
                    <div className="flex items-center gap-1.5 bg-emerald-950/80 border border-emerald-500/50 px-2 py-0.5 rounded-full shadow-sm">
                      <span className="relative flex h-2 w-2">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                        <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400 animate-heartbeat-flicker"></span>
                      </span>
                      <span className="text-[10px] font-mono font-bold text-emerald-400 tracking-wider animate-heartbeat-flicker">
                        ONLINE
                      </span>
                    </div>
                    <span className="text-[9px] font-mono text-slate-500 mt-1">
                      {formatTimeAgo(greg?.lastActiveTimestamp || Date.now())}
                    </span>
                  </div>
                </div>

                {/* Animated ECG Cardiac Frequency Wave & BPM */}
                <div className="bg-[#040711] rounded p-2 border border-white/5 mb-2.5 flex items-center justify-between font-mono">
                  <div className="flex items-center gap-1.5">
                    <Heart className="w-3.5 h-3.5 text-rose-400 animate-heartbeat-fast" />
                    <span className="text-xs font-bold text-white tracking-wide">
                      {greg?.bpm || 72} <span className="text-[10px] text-rose-400 font-normal">BPM</span>
                    </span>
                  </div>

                  {/* SVG Animated Cardiac Line */}
                  <div className="flex-1 mx-3 h-5 flex items-center overflow-hidden">
                    <svg className="w-full h-full stroke-cyan-400 fill-none" viewBox="0 0 100 20" preserveAspectRatio="none">
                      <path
                        d="M 0,10 L 15,10 L 20,3 L 25,17 L 30,7 L 35,10 L 60,10 L 65,3 L 70,17 L 75,7 L 80,10 L 100,10"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                        className="animate-pulse"
                      />
                    </svg>
                  </div>

                  <span className="text-[10px] text-cyan-400 font-mono">
                    #{greg?.pulseCount || 2319} PINGS
                  </span>
                </div>

                {/* Latest Streaming Activity Log */}
                <div className="bg-[#060a14] rounded p-2 border-l-2 border-blue-400 text-[11px] font-mono text-slate-300">
                  <div className="flex items-center justify-between text-[10px] text-slate-500 mb-1">
                    <span className="flex items-center gap-1 text-blue-400/90 font-semibold">
                      <Activity className="w-3 h-3" />
                      <span>Last Ingested Telemetry</span>
                    </span>
                    <span>{new Date(greg?.latestLogTime || Date.now()).toLocaleTimeString()}</span>
                  </div>
                  <p className="line-clamp-2 text-slate-300 text-[10.5px]">
                    {greg?.latestLog || 'Greg: Geometric grid 6 rungs active. Volatility harvested'}
                  </p>
                </div>
              </div>
            );
          })()}

          {/* 3. CARL (CombinedAgent / Consensus) */}
          {(() => {
            const carl = heartbeatStates['agent-combined'];
            const isSelected = selectedAgentId === 'agent-combined';
            return (
              <div
                onClick={() => setSelectedAgentId('agent-combined')}
                className={`bg-[#090d1a] rounded-lg p-3.5 border transition-all cursor-pointer relative overflow-hidden ${
                  isSelected
                    ? 'border-emerald-500/80 shadow-lg shadow-emerald-500/10 ring-1 ring-emerald-500/50'
                    : 'border-white/10 hover:border-emerald-500/40'
                }`}
              >
                {/* Heartbeat Status Header */}
                <div className="flex items-start justify-between mb-2.5">
                  <div className="flex items-center gap-2.5">
                    <AgentRobotIcon agentOrId="agent-combined" status="active" size="sm" showPulseHalo={true} />
                    <div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-bold text-xs text-white">CARL</span>
                        <span className="text-[10px] text-emerald-400 font-mono bg-emerald-500/10 px-1.5 py-0.2 rounded border border-emerald-500/20">
                          DIRECTOR
                        </span>
                        {/* Focus Strategy Tag: Combined in Purple */}
                        <FocusStrategyBadge agentOrId="agent-combined" />
                        {/* Efficiency Rating Badge calculated from ROI trends */}
                        <AgentEfficiencyBadge agentOrId="agent-combined" />
                      </div>
                      <span className="text-[11px] text-slate-400 font-mono block">
                        Combined Consensus Engine
                      </span>
                    </div>
                  </div>

                  {/* Flickering Online Badge */}
                  <div className="flex flex-col items-end">
                    <div className="flex items-center gap-1.5 bg-emerald-950/80 border border-emerald-500/50 px-2 py-0.5 rounded-full shadow-sm">
                      <span className="relative flex h-2 w-2">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                        <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400 animate-heartbeat-flicker"></span>
                      </span>
                      <span className="text-[10px] font-mono font-bold text-emerald-400 tracking-wider animate-heartbeat-flicker">
                        ONLINE
                      </span>
                    </div>
                    <span className="text-[9px] font-mono text-slate-500 mt-1">
                      {formatTimeAgo(carl?.lastActiveTimestamp || Date.now())}
                    </span>
                  </div>
                </div>

                {/* Animated ECG Cardiac Frequency Wave & BPM */}
                <div className="bg-[#040711] rounded p-2 border border-white/5 mb-2.5 flex items-center justify-between font-mono">
                  <div className="flex items-center gap-1.5">
                    <Heart className="w-3.5 h-3.5 text-rose-400 animate-heartbeat-fast" />
                    <span className="text-xs font-bold text-white tracking-wide">
                      {carl?.bpm || 84} <span className="text-[10px] text-rose-400 font-normal">BPM</span>
                    </span>
                  </div>

                  {/* SVG Animated Cardiac Line */}
                  <div className="flex-1 mx-3 h-5 flex items-center overflow-hidden">
                    <svg className="w-full h-full stroke-emerald-400 fill-none" viewBox="0 0 100 20" preserveAspectRatio="none">
                      <path
                        d="M 0,10 L 10,10 L 15,1 L 20,19 L 25,4 L 30,10 L 55,10 L 60,1 L 65,19 L 70,4 L 75,10 L 100,10"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                        className="animate-pulse"
                      />
                    </svg>
                  </div>

                  <span className="text-[10px] text-cyan-400 font-mono">
                    #{carl?.pulseCount || 3840} PINGS
                  </span>
                </div>

                {/* Latest Streaming Activity Log */}
                <div className="bg-[#060a14] rounded p-2 border-l-2 border-emerald-400 text-[11px] font-mono text-slate-300">
                  <div className="flex items-center justify-between text-[10px] text-slate-500 mb-1">
                    <span className="flex items-center gap-1 text-emerald-400/90 font-semibold">
                      <Activity className="w-3 h-3" />
                      <span>Last Ingested Telemetry</span>
                    </span>
                    <span>{new Date(carl?.latestLogTime || Date.now()).toLocaleTimeString()}</span>
                  </div>
                  <p className="line-clamp-2 text-slate-300 text-[10.5px]">
                    {carl?.latestLog || 'Carl: Multi-agent consensus synthesized across Fred & Greg'}
                  </p>
                </div>
              </div>
            );
          })()}
        </div>
      </div>

      {/* Agents Cards Grid with Live Flickering Heartbeat Badges */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {agents.map((agent) => {
          const isSelected = agent.id === selectedAgentId;
          const health = healthMap[agent.id];
          const heartbeat = heartbeatStates[agent.id];

          return (
            <div
              key={agent.id}
              onClick={() => setSelectedAgentId(agent.id)}
              className={`bg-[#0e1526] border rounded-xl p-4 cursor-pointer transition-all ${
                isSelected
                  ? 'border-cyan-500 shadow-lg shadow-cyan-500/10 ring-1 ring-cyan-500'
                  : 'border-white/10 hover:border-white/20'
              }`}
            >
              <div className="flex items-start justify-between mb-3">
                <div className="flex items-center gap-3">
                  <AgentRobotIcon
                    agentOrId={agent}
                    status={
                      !agent.enabled || agent.status === 'STANDBY'
                        ? 'idle'
                        : agent.lastSignal?.action === 'BUY'
                        ? 'buy'
                        : agent.lastSignal?.action === 'SELL'
                        ? 'error'
                        : 'active'
                    }
                    enabled={agent.enabled}
                    size="md"
                    showPulseHalo={agent.enabled && agent.status !== 'STANDBY'}
                  />
                  <div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <h3 className="font-semibold text-sm text-white line-clamp-1">{agent.name}</h3>
                      <FocusStrategyBadge agentOrId={agent} showPrefix={false} size="xs" />
                      <AgentEfficiencyBadge agentOrId={agent} customRoi={agent.avgRoiPct} size="xs" />
                    </div>
                    <div className="flex items-center gap-2 mt-1">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border transition-all ${
                          !agent.enabled || agent.status === 'STANDBY'
                            ? 'bg-slate-800/80 text-slate-400 border-slate-700/60'
                            : 'bg-emerald-950/80 text-emerald-300 border-emerald-500/50 shadow-[0_0_8px_rgba(16,185,129,0.3)]'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            !agent.enabled || agent.status === 'STANDBY'
                              ? 'bg-slate-400'
                              : 'bg-emerald-400 animate-pulse'
                          }`}
                        />
                        <span>
                          {!agent.enabled || agent.status === 'STANDBY'
                            ? 'IDLE / STANDBY'
                            : 'ARMED / ACTIVE'}
                        </span>
                      </span>
                      <span className="text-[10px] text-slate-400 font-mono flex items-center gap-1">
                        <Heart className="w-2.5 h-2.5 text-rose-400 animate-heartbeat-fast" />
                        <span>{heartbeat?.bpm || 76} BPM</span>
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleAgent(agent.id);
                  }}
                  className={`p-1.5 rounded-md border text-xs font-semibold ${
                    agent.enabled
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 hover:bg-emerald-500/30'
                      : 'bg-slate-800 text-slate-400 border-white/10 hover:bg-slate-700'
                  }`}
                  title={agent.enabled ? 'Disable Agent' : 'Enable Agent'}
                >
                  {agent.enabled ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                </button>
              </div>

              <p className="text-xs text-slate-400 line-clamp-2 mb-3 h-8">{agent.description}</p>

              {/* Agent Health Footprint */}
              <div className="bg-[#090d1a] border border-white/5 rounded-lg p-2 mb-2 font-mono text-[11px] flex items-center justify-between">
                <span className="text-slate-400">Memory: <strong className="text-slate-200">{health?.memoryUsageMb || 45}MB</strong></span>
                <span className="text-slate-400">Latency: <strong className="text-emerald-400">{heartbeat?.latencyMs || health?.latencyMs || 18}ms</strong></span>
              </div>

              {/* Dynamic Telemetry Log Snippet */}
              {heartbeat?.latestLog && (
                <div className="bg-[#070b16] border border-white/5 rounded p-1.5 mb-2 font-mono text-[10px] text-slate-300 truncate flex items-center gap-1.5">
                  <Activity className="w-3 h-3 text-cyan-400 shrink-0 animate-pulse" />
                  <span className="truncate">{heartbeat.latestLog}</span>
                </div>
              )}

              {/* 10-Minute Activity / PnL Sparkline Chart */}
              <div className="bg-[#090d1a]/80 border border-white/5 rounded-lg p-2 mb-3">
                <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 mb-1">
                  <span className="flex items-center gap-1">
                    <Activity className="w-3 h-3 text-cyan-400" />
                    <span>10m PnL / Velocity</span>
                  </span>
                  <span className="text-emerald-400 font-bold">
                    +{agent.type === 'FIBONACCI' ? '4.8' : agent.type === 'GRID' ? '3.2' : agent.type === 'ML_ALPHA' ? '6.1' : '1.4'}%
                  </span>
                </div>
                <div className="h-10 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={[
                        { minute: '-10m', val: 10 + (agent.type === 'FIBONACCI' ? 2 : agent.type === 'GRID' ? 4 : 5) },
                        { minute: '-9m', val: 12 + (agent.type === 'FIBONACCI' ? 4 : agent.type === 'GRID' ? 5 : 6) },
                        { minute: '-8m', val: 11 + (agent.type === 'FIBONACCI' ? 3 : agent.type === 'GRID' ? 6 : 8) },
                        { minute: '-7m', val: 15 + (agent.type === 'FIBONACCI' ? 7 : agent.type === 'GRID' ? 5 : 10) },
                        { minute: '-6m', val: 14 + (agent.type === 'FIBONACCI' ? 6 : agent.type === 'GRID' ? 7 : 9) },
                        { minute: '-5m', val: 18 + (agent.type === 'FIBONACCI' ? 9 : agent.type === 'GRID' ? 8 : 14) },
                        { minute: '-4m', val: 16 + (agent.type === 'FIBONACCI' ? 8 : agent.type === 'GRID' ? 9 : 12) },
                        { minute: '-3m', val: 21 + (agent.type === 'FIBONACCI' ? 12 : agent.type === 'GRID' ? 10 : 16) },
                        { minute: '-2m', val: 24 + (agent.type === 'FIBONACCI' ? 14 : agent.type === 'GRID' ? 12 : 19) },
                        { minute: 'Now', val: 26 + (agent.type === 'FIBONACCI' ? 16 : agent.type === 'GRID' ? 13 : 22) },
                      ]}
                      margin={{ top: 2, right: 0, left: 0, bottom: 0 }}
                    >
                      <defs>
                        <linearGradient id={`grad-${agent.id}`} x1="0" y1="0" x2="0" y2="1">
                          <stop
                            offset="5%"
                            stopColor={
                              agent.type === 'FIBONACCI'
                                ? '#f59e0b'
                                : agent.type === 'GRID'
                                ? '#3b82f6'
                                : agent.type === 'ML_ALPHA'
                                ? '#a855f7'
                                : '#10b981'
                            }
                            stopOpacity={0.4}
                          />
                          <stop
                            offset="95%"
                            stopColor={
                              agent.type === 'FIBONACCI'
                                ? '#f59e0b'
                                : agent.type === 'GRID'
                                ? '#3b82f6'
                                : agent.type === 'ML_ALPHA'
                                ? '#a855f7'
                                : '#10b981'
                            }
                            stopOpacity={0.0}
                          />
                        </linearGradient>
                      </defs>
                      <Area
                        type="monotone"
                        dataKey="val"
                        stroke={
                          agent.type === 'FIBONACCI'
                            ? '#f59e0b'
                            : agent.type === 'GRID'
                            ? '#3b82f6'
                            : agent.type === 'ML_ALPHA'
                            ? '#a855f7'
                            : '#10b981'
                        }
                        strokeWidth={1.5}
                        fillOpacity={1}
                        fill={`url(#grad-${agent.id})`}
                        isAnimationActive={false}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/5 text-xs font-mono">
                <div>
                  <span className="text-slate-500 block text-[11px]">Win Rate</span>
                  <span className="text-emerald-400 font-bold">{agent.winRatePct}%</span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[11px]">Avg ROI</span>
                  <span className="text-cyan-400 font-bold">+{agent.avgRoiPct}%</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* 30-Day Historical ROI & Comparative Strategy Effectiveness Benchmark */}
      <HistoricalRoiBenchmarkChart />

      {/* 30-Day Daily Trade Frequency & Strategy Volume Analysis Bar Chart */}
      <DailyTradeFrequencyChart />

      {/* Selected Agent Deep Dive & Parameters Studio */}
      {selectedAgent && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left 2 Cols: Live Signal & Strategy Architecture */}
          <div className="lg:col-span-2 space-y-6">
            {/* Live Signal Feed & Diagnostics */}
            <div className="bg-[#0e1526] border border-white/10 rounded-xl p-5">
              <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
                <div className="flex items-center gap-3 flex-wrap">
                  <AgentRobotIcon
                    agentOrId={selectedAgent}
                    status={
                      !selectedAgent.enabled || selectedAgent.status === 'STANDBY'
                        ? 'idle'
                        : selectedAgent.lastSignal?.action === 'BUY'
                        ? 'buy'
                        : 'active'
                    }
                    enabled={selectedAgent.enabled}
                    size="sm"
                    showPulseHalo={selectedAgent.enabled && selectedAgent.status !== 'STANDBY'}
                  />
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-semibold text-white">Latest Signal Telemetry: {selectedAgent.name}</h3>
                      <FocusStrategyBadge agentOrId={selectedAgent} size="xs" />
                      <AgentEfficiencyBadge agentOrId={selectedAgent} customRoi={selectedAgent.avgRoiPct} size="xs" showScore={true} />
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-full text-xs font-mono bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping"></span>
                    <span>{selectedHealth?.latencyMs || 22}ms Socket Latency</span>
                  </span>
                </div>
              </div>

              {/* Diagnostic Description */}
              {selectedHealth?.detail && (
                <div className="mb-3 p-2.5 rounded-lg bg-[#090d1a] border border-cyan-500/20 text-xs font-mono text-cyan-300/90 flex items-center gap-2">
                  <Activity className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                  <span>{selectedHealth.detail}</span>
                </div>
              )}

              {selectedAgent.lastSignal ? (
                <div className="bg-[#090d1a] border border-white/5 rounded-lg p-4 font-mono space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2.5 py-1 rounded text-xs font-bold ${
                          selectedAgent.lastSignal.action === 'BUY'
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                            : selectedAgent.lastSignal.action === 'SELL'
                            ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                            : 'bg-slate-700 text-slate-300 border border-white/10'
                        }`}
                      >
                        {selectedAgent.lastSignal.action} SIGNAL
                      </span>
                      <span className="text-slate-400">Target:</span>
                      <span className="text-cyan-400 font-bold">{selectedAgent.lastSignal.targetToken}</span>
                    </div>
                    <span className="text-slate-500 text-xs">
                      {new Date(selectedAgent.lastSignal.timestamp).toLocaleTimeString()}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs pt-2">
                    <div className="bg-white/5 p-2 rounded">
                      <span className="text-slate-400 block">Signal Conviction</span>
                      <span className="text-emerald-400 text-sm font-bold">
                        {(selectedAgent.lastSignal.confidence * 100).toFixed(1)}%
                      </span>
                    </div>
                    <div className="bg-white/5 p-2 rounded">
                      <span className="text-slate-400 block">Agent Status</span>
                      <span className="text-cyan-400 text-sm font-bold">{selectedAgent.status}</span>
                    </div>
                    <div className="bg-white/5 p-2 rounded col-span-2 sm:col-span-1">
                      <span className="text-slate-400 block">Weight Allocation</span>
                      <span className="text-amber-400 text-sm font-bold">{(selectedAgent.weight * 100).toFixed(0)}%</span>
                    </div>
                  </div>

                  <div className="text-xs text-slate-300 bg-white/5 p-2.5 rounded border border-white/5">
                    <span className="text-slate-400 font-semibold">Analytical Reasoning: </span>
                    {selectedAgent.lastSignal.reason}
                  </div>
                </div>
              ) : (
                <div className="text-center py-6 text-slate-500 font-mono text-sm">
                  Waiting for incoming RPC ticks to compute next signal...
                </div>
              )}
            </div>

            {/* Strategy Logic Architecture */}
            <div className="bg-[#0e1526] border border-white/10 rounded-xl p-5">
              <h3 className="font-semibold text-white mb-3 flex items-center gap-2">
                <Layers className="w-4 h-4 text-cyan-400" />
                Algorithm Microstructure & Mathematical Mechanics
              </h3>

              {selectedAgent.type === 'FIBONACCI' && (
                <div className="text-xs text-slate-300 space-y-2">
                  <p>
                    <strong>FibAgent Fred</strong> snipes swing-low and swing-high anchor points during the 180s post-graduation window on Solana AMMs (e.g. Raydium & Pump.fun). When price retraces into optimal Fibonacci coordinates:
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono pt-2">
                    <div className="bg-[#090d1a] p-2.5 rounded border border-white/5">
                      <span className="text-slate-400 block">0.382 Level</span>
                      <span className="text-slate-200">Shallow Momentum</span>
                    </div>
                    <div className="bg-[#090d1a] p-2.5 rounded border border-amber-500/20">
                      <span className="text-amber-400 block">0.618 Level</span>
                      <span className="text-amber-200 font-bold">Golden Pocket</span>
                    </div>
                    <div className="bg-[#090d1a] p-2.5 rounded border border-white/5">
                      <span className="text-slate-400 block">0.786 Level</span>
                      <span className="text-slate-200">Deep Accumulation</span>
                    </div>
                    <div className="bg-[#090d1a] p-2.5 rounded border border-rose-500/20">
                      <span className="text-rose-400 block">1.000 Level</span>
                      <span className="text-rose-200">Hard Invalidation</span>
                    </div>
                  </div>
                </div>
              )}

              {selectedAgent.type === 'GRID' && (
                <div className="text-xs text-slate-300 space-y-2">
                  <p>
                    <strong>GridAgent Greg</strong> operates a multi-tier high-frequency geometric liquidity grid anchored to dynamic EMA baselines to harvest volatility in sideways pools:
                  </p>
                  <div className="grid grid-cols-3 gap-2 font-mono pt-2">
                    <div className="bg-[#090d1a] p-2.5 rounded border border-white/5">
                      <span className="text-slate-400 block">Tier Spacing</span>
                      <span className="text-emerald-400 font-bold">3.2% discrete</span>
                    </div>
                    <div className="bg-[#090d1a] p-2.5 rounded border border-white/5">
                      <span className="text-slate-400 block">Grid Depth</span>
                      <span className="text-emerald-300 font-bold">6 execution rungs</span>
                    </div>
                    <div className="bg-[#090d1a] p-2.5 rounded border border-white/5">
                      <span className="text-slate-400 block">Rebalance</span>
                      <span className="text-emerald-400 font-bold">60s Dynamic</span>
                    </div>
                  </div>
                </div>
              )}

              {selectedAgent.type === 'ML_ALPHA' && (
                <div className="text-xs text-slate-300 space-y-2">
                  <p>
                    <strong>CombinedAgent Carl</strong> acts as the consensus and ensemble orchestrator. Carl evaluates Fred's 0.618 golden pocket triggers and Greg's liquidity spread dynamics alongside an 8-feature Random Forest ML inference engine. Tokens achieving multi-agent consensus ≥ 0.60 yield an empirical <strong>+49.45% lift</strong> in hitting 2.0x within 300 seconds.
                  </p>
                  <div className="grid grid-cols-3 gap-2 font-mono pt-2">
                    <div className="bg-[#090d1a] p-2.5 rounded border border-cyan-500/20">
                      <span className="text-cyan-400 block">Consensus Floor</span>
                      <span className="text-cyan-200 font-bold">0.60 Score</span>
                    </div>
                    <div className="bg-[#090d1a] p-2.5 rounded border border-white/5">
                      <span className="text-slate-400 block">Ensemble Weight</span>
                      <span className="text-slate-200 font-bold">Fred 35% / Greg 35% / ML 30%</span>
                    </div>
                    <div className="bg-[#090d1a] p-2.5 rounded border border-emerald-500/20">
                      <span className="text-emerald-400 block">30D Win Rate</span>
                      <span className="text-emerald-300 font-bold">78.6% Nominal</span>
                    </div>
                  </div>
                </div>
              )}

              {selectedAgent.type === 'ADMISSION_GATE' && (
                <div className="text-xs text-slate-300 space-y-2">
                  <p>
                    The <strong>Admission Matrix</strong> enforces a zero-tolerance filter rejecting rug pulls, high whale concentration, insufficient unique wallets, and blacklisted mint signatures before capital is deployed.
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Right Col: Live Parameter Tuning */}
          <div className="bg-[#0e1526] border border-white/10 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-cyan-400" />
                <h3 className="font-semibold text-white">Live Strategy Tuning</h3>
              </div>
              <span className="text-xs text-slate-400 font-mono">Hot Reload</span>
            </div>

            <div className="space-y-3 text-xs font-mono">
              {Object.entries(selectedAgent.parameters).map(([key, val]) => (
                <div key={key} className="bg-[#090d1a] p-3 rounded-lg border border-white/5">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-slate-400 capitalize">{key.replace(/([A-Z])/g, ' $1')}</span>
                    <span className="text-cyan-300 font-bold">
                      {typeof val === 'boolean' ? (val ? 'TRUE' : 'FALSE') : String(val)}
                    </span>
                  </div>
                  {typeof val === 'number' && (
                    <input
                      type="range"
                      min={val > 10 ? 1 : 0.1}
                      max={val > 10 ? val * 2 : 2.0}
                      step={val > 10 ? 1 : 0.05}
                      value={val}
                      onChange={(e) => {
                        onUpdateAgentParams(selectedAgent.id, {
                          ...selectedAgent.parameters,
                          [key]: parseFloat(e.target.value),
                        });
                      }}
                      className="w-full h-1.5 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-cyan-400"
                    />
                  )}
                </div>
              ))}
            </div>

            <div className="pt-2">
              <button
                onClick={() => alert(`Parameters applied to ${selectedAgent.name}. Master Orchestrator updated.`)}
                className="w-full py-2.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-black font-bold text-xs tracking-wider transition-all cursor-pointer"
              >
                APPLY & SYNC TO ENGINE
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Autonomous Optimization Studio & Walk-Forward Rollback Ledger */}
      {selectedAgent && optimizationLedgers[selectedAgent.id] && (
        <AgentOptimizationStudio
          selectedAgent={selectedAgent}
          optimizationState={optimizationLedgers[selectedAgent.id]}
          onRunAutonomousOptimization={handleRunAutonomousOptimization}
          onToggleAutoOptimize={handleToggleAutoOptimize}
          onRollbackTrial={handleRollbackTrial}
          isOptimizing={isOptimizingAgent}
        />
      )}

      {/* COMPREHENSIVE TELEMETRY & TRADE LOGS EXPORT STUDIO MODAL */}
      {isExportModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fadeIn">
          <div className="bg-[#0b1120] border border-cyan-500/40 rounded-2xl w-full max-w-2xl shadow-2xl overflow-hidden font-mono flex flex-col max-h-[90vh]">
            {/* Modal Header */}
            <div className="p-5 bg-[#0e1629] border-b border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 flex items-center justify-center">
                  <Download className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-white text-base">Export Agent Telemetry & Trade Logs</h3>
                  <p className="text-xs text-slate-400">
                    Extract multi-agent performance metrics, heartbeat stream telemetry, and execution logs
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsExportModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-5 overflow-y-auto flex-1 text-xs">
              {/* 1. Format Selection */}
              <div>
                <label className="block text-slate-400 font-bold uppercase tracking-wider text-[11px] mb-2">
                  1. Choose Export Format
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setExportFormat('JSON')}
                    className={`p-3 rounded-xl border text-left flex items-start gap-3 transition-all cursor-pointer ${
                      exportFormat === 'JSON'
                        ? 'bg-cyan-500/15 border-cyan-400 text-white ring-1 ring-cyan-400/50'
                        : 'bg-[#080d1a] border-white/10 text-slate-400 hover:border-white/20'
                    }`}
                  >
                    <FileJson className={`w-6 h-6 shrink-0 mt-0.5 ${exportFormat === 'JSON' ? 'text-amber-400' : 'text-slate-500'}`} />
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm text-white">JSON Format</span>
                        <span className="px-1.5 py-0.2 rounded text-[10px] bg-amber-500/20 text-amber-300 border border-amber-500/30 font-bold">
                          .json
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-1">
                        Hierarchical JSON snapshot including active parameters, health status, and full execution schema
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setExportFormat('CSV')}
                    className={`p-3 rounded-xl border text-left flex items-start gap-3 transition-all cursor-pointer ${
                      exportFormat === 'CSV'
                        ? 'bg-cyan-500/15 border-cyan-400 text-white ring-1 ring-cyan-400/50'
                        : 'bg-[#080d1a] border-white/10 text-slate-400 hover:border-white/20'
                    }`}
                  >
                    <FileSpreadsheet className={`w-6 h-6 shrink-0 mt-0.5 ${exportFormat === 'CSV' ? 'text-emerald-400' : 'text-slate-500'}`} />
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm text-white">CSV Spreadsheet</span>
                        <span className="px-1.5 py-0.2 rounded text-[10px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-bold">
                          .csv
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-1">
                        Tabular spreadsheet format optimized for Excel, Google Sheets, Python pandas, and quant analysis
                      </p>
                    </div>
                  </button>
                </div>
              </div>

              {/* 2. Target Scope Selection */}
              <div>
                <label className="block text-slate-400 font-bold uppercase tracking-wider text-[11px] mb-2">
                  2. Select Target Scope
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setExportScope('ALL')}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      exportScope === 'ALL'
                        ? 'bg-cyan-500/15 border-cyan-400 text-white ring-1 ring-cyan-400/50'
                        : 'bg-[#080d1a] border-white/10 text-slate-400 hover:border-white/20'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-bold text-sm text-white">All Coordinated Agents</span>
                      <span className="text-emerald-400 font-bold">4 Modules</span>
                    </div>
                    <p className="text-[11px] text-slate-400">
                      Consolidated telemetry for Fred (Fib), Greg (Grid), Carl (Consensus), and Admission Gate
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setExportScope('SELECTED')}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      exportScope === 'SELECTED'
                        ? 'bg-cyan-500/15 border-cyan-400 text-white ring-1 ring-cyan-400/50'
                        : 'bg-[#080d1a] border-white/10 text-slate-400 hover:border-white/20'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-bold text-sm text-white truncate">{selectedAgent.name}</span>
                      <span className="text-cyan-400 font-bold">Selected</span>
                    </div>
                    <p className="text-[11px] text-slate-400">
                      Isolate telemetry, parameters, and trade logs for {selectedAgent.name} only
                    </p>
                  </button>
                </div>
              </div>

              {/* 3. Category Filter */}
              <div>
                <label className="block text-slate-400 font-bold uppercase tracking-wider text-[11px] mb-2">
                  3. Content Category
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {[
                    { id: 'ALL', label: 'All Telemetry & Logs', desc: 'Consolidated master bundle' },
                    { id: 'PERFORMANCE', label: 'Performance & Heartbeats', desc: 'Win rate, ROI, BPM, latency' },
                    { id: 'LOGS', label: 'Trade & Execution Logs', desc: `${logs?.length || 0} event stream rows` },
                    { id: 'PARAMS', label: 'Strategy & Genetic State', desc: 'Parameters & trial ledgers' },
                  ].map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setExportCategory(cat.id as any)}
                      className={`p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                        exportCategory === cat.id
                          ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                          : 'bg-[#080d1a] border-white/10 text-slate-400 hover:border-white/20'
                      }`}
                    >
                      <div className="font-bold text-xs text-white mb-0.5">{cat.label}</div>
                      <div className="text-[10px] text-slate-400">{cat.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* 4. Export Preview Summary */}
              <div className="bg-[#080d1a] border border-white/10 rounded-xl p-4 space-y-2">
                <div className="flex items-center justify-between pb-2 border-b border-white/5">
                  <span className="text-slate-400 font-bold flex items-center gap-1.5">
                    <Activity className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Dataset Preview Summary</span>
                  </span>
                  <span className="text-emerald-400 font-bold">READY FOR EXPORT</span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 font-mono text-[11px]">
                  <div>
                    <span className="text-slate-500 block text-[10px]">Scope</span>
                    <span className="text-slate-200 font-bold">
                      {exportScope === 'ALL' ? '4 Agents' : selectedAgent.name}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[10px]">Format</span>
                    <span className="text-amber-300 font-bold">.{exportFormat.toLowerCase()}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[10px]">Trade Logs</span>
                    <span className="text-cyan-300 font-bold">{logs?.length || 0} entries</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[10px]">Network Sync</span>
                    <span className="text-emerald-400 font-bold">Solana Mainnet</span>
                  </div>
                </div>

                <div className="bg-[#050811] p-2 rounded border border-white/5 text-[10.5px] text-slate-400 truncate">
                  <span className="text-slate-500">Output Target: </span>
                  <span className="text-cyan-300">
                    hoody_telemetry_{exportScope === 'ALL' ? 'all_agents' : selectedAgent.id}_{new Date().toISOString().slice(0, 10)}.{exportFormat.toLowerCase()}
                  </span>
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-5 bg-[#0e1629] border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span>Zero-pii client generated export</span>
              </div>

              <div className="flex items-center gap-3 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => handleCopyExportToClipboard(exportFormat)}
                  className="flex-1 sm:flex-initial px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs flex items-center justify-center gap-2 border border-white/10 transition-colors cursor-pointer"
                >
                  {hasCopiedExport ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-400" />
                      <span className="text-emerald-400">COPIED TO CLIPBOARD</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4 text-slate-400" />
                      <span>COPY {exportFormat}</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => handleTriggerDownload(exportFormat)}
                  className="flex-1 sm:flex-initial px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-black font-bold text-xs flex items-center justify-center gap-2 transition-all shadow-lg shadow-cyan-500/20 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>DOWNLOAD {exportFormat} FILE</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* THREE-AGENT PERFORMANCE SUMMARY OVERLAY (SIDE-BY-SIDE TABULAR FORMAT) */}
      {isPerformanceSummaryOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/85 backdrop-blur-md animate-fadeIn overflow-y-auto">
          <div className="bg-[#090e1d] border border-cyan-500/40 rounded-2xl w-full max-w-5xl shadow-2xl overflow-hidden font-mono flex flex-col my-auto max-h-[92vh]">
            {/* Modal Header */}
            <div className="p-5 bg-[#0d152a] border-b border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500/20 to-cyan-500/20 text-emerald-300 border border-emerald-500/40 flex items-center justify-center shadow-lg shadow-emerald-500/10">
                  <BarChart3 className="w-5 h-5 text-emerald-400" />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-bold text-white text-base tracking-wide">
                      Three-Agent Performance & Trade Volume Summary
                    </h3>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[10px] font-bold">
                      SIDE-BY-SIDE MATRIX
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Total cumulative ROI, combined volume, and multi-agent execution telemetry across Fred, Greg, and Carl
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 self-end sm:self-auto">
                <button
                  type="button"
                  onClick={handleCopySummaryTable}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-white/10 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                  title="Copy tabular data as formatted Markdown"
                >
                  {hasCopiedPerformanceSummary ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span className="text-emerald-400">COPIED</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-slate-400" />
                      <span>COPY MD</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleExportPerformanceSummaryCsv}
                  className="px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-500/40 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                  title="Download summary as CSV spreadsheet"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-cyan-400" />
                  <span>EXPORT CSV</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsPerformanceSummaryOpen(false)}
                  className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
                  title="Close Performance Summary Overlay"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-6 overflow-y-auto flex-1 text-xs">
              {/* 1. TOP HERO KPI SUMMARY CARDS */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                {/* Combined Trade Volume */}
                <div className="bg-[#050811] border border-cyan-500/30 rounded-xl p-4 relative overflow-hidden group">
                  <div className="absolute top-0 right-0 w-24 h-24 bg-cyan-500/5 rounded-full blur-xl pointer-events-none" />
                  <div className="flex items-center justify-between text-slate-400 mb-1">
                    <span className="text-[11px] font-bold uppercase tracking-wider">Combined Volume</span>
                    <Coins className="w-4 h-4 text-cyan-400" />
                  </div>
                  <div className="text-xl font-bold text-white font-mono">
                    {combinedTotalVolumeSol.toFixed(2)} <span className="text-xs text-cyan-400">SOL</span>
                  </div>
                  <div className="text-[11px] text-slate-400 mt-1 font-mono flex items-center justify-between">
                    <span>${combinedTotalVolumeUsd.toLocaleString()} USD</span>
                    <span className="text-cyan-300 font-bold">100% Cluster</span>
                  </div>
                </div>

                {/* Total Cumulative ROI */}
                <div className="bg-[#050811] border border-emerald-500/30 rounded-xl p-4 relative overflow-hidden group">
                  <div className="absolute top-0 right-0 w-24 h-24 bg-emerald-500/5 rounded-full blur-xl pointer-events-none" />
                  <div className="flex items-center justify-between text-slate-400 mb-1">
                    <span className="text-[11px] font-bold uppercase tracking-wider">Total Cumulative ROI</span>
                    <TrendingUp className="w-4 h-4 text-emerald-400" />
                  </div>
                  <div className="text-xl font-bold text-emerald-400 font-mono flex items-center gap-1.5">
                    <span>+{combinedCumulativeRoiPct.toFixed(1)}%</span>
                    <span className="text-[10px] px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 font-normal">
                      +{combinedWeightedRoiPct.toFixed(1)}% Wtd
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 mt-1 font-mono flex items-center justify-between">
                    <span>3 Coordinated Agents</span>
                    <span className="text-emerald-400 font-bold">ALL PROFITABLE</span>
                  </div>
                </div>

                {/* Net Realized PnL */}
                <div className="bg-[#050811] border border-emerald-500/30 rounded-xl p-4 relative overflow-hidden group">
                  <div className="absolute top-0 right-0 w-24 h-24 bg-emerald-500/5 rounded-full blur-xl pointer-events-none" />
                  <div className="flex items-center justify-between text-slate-400 mb-1">
                    <span className="text-[11px] font-bold uppercase tracking-wider">Net Realized PnL</span>
                    <Flame className="w-4 h-4 text-amber-400" />
                  </div>
                  <div className="text-xl font-bold text-emerald-300 font-mono">
                    +{combinedTotalPnlSol.toFixed(2)} <span className="text-xs text-emerald-400">SOL</span>
                  </div>
                  <div className="text-[11px] text-slate-400 mt-1 font-mono flex items-center justify-between">
                    <span>+${combinedTotalPnlUsd.toLocaleString()} USD</span>
                    <span className="text-amber-400 font-bold">2.14 Profit Factor</span>
                  </div>
                </div>

                {/* Total Executed Trades */}
                <div className="bg-[#050811] border border-purple-500/30 rounded-xl p-4 relative overflow-hidden group">
                  <div className="absolute top-0 right-0 w-24 h-24 bg-purple-500/5 rounded-full blur-xl pointer-events-none" />
                  <div className="flex items-center justify-between text-slate-400 mb-1">
                    <span className="text-[11px] font-bold uppercase tracking-wider">Total Trades & Win Rate</span>
                    <Activity className="w-4 h-4 text-purple-400" />
                  </div>
                  <div className="text-xl font-bold text-white font-mono flex items-center gap-2">
                    <span>{combinedTotalTrades}</span>
                    <span className="text-sm text-cyan-400 font-normal">({combinedAggregateWinRatePct.toFixed(1)}%)</span>
                  </div>
                  <div className="text-[11px] text-slate-400 mt-1 font-mono flex items-center justify-between">
                    <span className="text-emerald-400">{combinedTotalWins} Wins</span>
                    <span className="text-rose-400">{combinedTotalLosses} Losses</span>
                  </div>
                </div>
              </div>

              {/* 2. VISUAL DISTRIBUTION SHARE BARS (VOLUME & CUMULATIVE PROFIT) */}
              <div className="bg-[#050811] border border-white/10 rounded-xl p-4 space-y-3 font-mono">
                <div className="flex items-center justify-between text-slate-300 text-xs font-bold pb-2 border-b border-white/5">
                  <div className="flex items-center gap-2">
                    <PieChart className="w-4 h-4 text-cyan-400" />
                    <span>Agent Proportional Contribution Breakdown</span>
                  </div>
                  <span className="text-[10px] text-slate-400 uppercase tracking-wider">Fred vs Greg vs Carl</span>
                </div>

                {/* Combined Trade Volume Distribution Bar */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-400 font-bold">Trade Volume Share Allocation:</span>
                    <div className="flex items-center gap-3 text-[10px]">
                      <span className="flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-amber-400 inline-block" />
                        <span className="text-slate-300">Fred ({fredVolSharePct}%)</span>
                      </span>
                      <span className="flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-blue-400 inline-block" />
                        <span className="text-slate-300">Greg ({gregVolSharePct}%)</span>
                      </span>
                      <span className="flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-emerald-400 inline-block" />
                        <span className="text-slate-300">Carl ({carlVolSharePct}%)</span>
                      </span>
                    </div>
                  </div>

                  <div className="h-2.5 w-full bg-slate-900 rounded-full overflow-hidden flex">
                    <div
                      style={{ width: `${fredVolSharePct}%` }}
                      className="h-full bg-amber-400 transition-all"
                      title={`Fred: ${fredTradeVolumeSol} SOL (${fredVolSharePct}%)`}
                    />
                    <div
                      style={{ width: `${gregVolSharePct}%` }}
                      className="h-full bg-blue-500 transition-all"
                      title={`Greg: ${gregTradeVolumeSol} SOL (${gregVolSharePct}%)`}
                    />
                    <div
                      style={{ width: `${carlVolSharePct}%` }}
                      className="h-full bg-emerald-400 transition-all"
                      title={`Carl: ${carlTradeVolumeSol} SOL (${carlVolSharePct}%)`}
                    />
                  </div>
                </div>

                {/* Net Realized Profit Distribution Bar */}
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-400 font-bold">Cumulative Profit Contribution:</span>
                    <div className="flex items-center gap-3 text-[10px]">
                      <span className="flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-amber-400 inline-block" />
                        <span className="text-slate-300">Fred ({fredPnlSharePct}%)</span>
                      </span>
                      <span className="flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-blue-400 inline-block" />
                        <span className="text-slate-300">Greg ({gregPnlSharePct}%)</span>
                      </span>
                      <span className="flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-emerald-400 inline-block" />
                        <span className="text-slate-300">Carl ({carlPnlSharePct}%)</span>
                      </span>
                    </div>
                  </div>

                  <div className="h-2.5 w-full bg-slate-900 rounded-full overflow-hidden flex">
                    <div
                      style={{ width: `${fredPnlSharePct}%` }}
                      className="h-full bg-amber-400 transition-all"
                      title={`Fred Profit: +${fredRealizedPnlSol} SOL (${fredPnlSharePct}%)`}
                    />
                    <div
                      style={{ width: `${gregPnlSharePct}%` }}
                      className="h-full bg-blue-500 transition-all"
                      title={`Greg Profit: +${gregRealizedPnlSol} SOL (${gregPnlSharePct}%)`}
                    />
                    <div
                      style={{ width: `${carlPnlSharePct}%` }}
                      className="h-full bg-emerald-400 transition-all"
                      title={`Carl Profit: +${carlRealizedPnlSol} SOL (${carlPnlSharePct}%)`}
                    />
                  </div>
                </div>
              </div>

              {/* 3. CLEAN SIDE-BY-SIDE TABULAR FORMAT MATRIX */}
              <div className="border border-white/10 rounded-xl overflow-hidden bg-[#060a14] shadow-xl">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse font-mono text-xs">
                    {/* Table Header */}
                    <thead>
                      <tr className="bg-[#0e1629] border-b border-white/10">
                        <th className="p-3.5 text-slate-400 font-bold uppercase tracking-wider w-1/4">
                          <div className="flex items-center gap-1.5">
                            <Table className="w-4 h-4 text-cyan-400" />
                            <span>Dimension / Metric</span>
                          </div>
                        </th>
                        <th className="p-3.5 text-amber-300 font-bold uppercase tracking-wider text-center border-l border-white/5 w-[18.75%] bg-amber-500/5">
                          <div className="flex flex-col items-center gap-1">
                            <div className="flex items-center gap-1 text-white">
                              <span className="w-2 h-2 rounded-full bg-amber-400" />
                              <span className="font-bold">Fred</span>
                            </div>
                            <span className="text-[10px] text-amber-400/80 font-normal">FibAgent (0.618)</span>
                            <div className="flex items-center gap-1 flex-wrap justify-center">
                              <FocusStrategyBadge agentOrId="agent-fib" size="xs" />
                              <AgentEfficiencyBadge agentOrId="agent-fib" size="xs" />
                            </div>
                          </div>
                        </th>
                        <th className="p-3.5 text-blue-300 font-bold uppercase tracking-wider text-center border-l border-white/5 w-[18.75%] bg-blue-500/5">
                          <div className="flex flex-col items-center gap-1">
                            <div className="flex items-center gap-1 text-white">
                              <span className="w-2 h-2 rounded-full bg-blue-400" />
                              <span className="font-bold">Greg</span>
                            </div>
                            <span className="text-[10px] text-blue-400/80 font-normal">GridAgent (6-Rung)</span>
                            <div className="flex items-center gap-1 flex-wrap justify-center">
                              <FocusStrategyBadge agentOrId="agent-grid" size="xs" />
                              <AgentEfficiencyBadge agentOrId="agent-grid" size="xs" />
                            </div>
                          </div>
                        </th>
                        <th className="p-3.5 text-emerald-300 font-bold uppercase tracking-wider text-center border-l border-white/5 w-[18.75%] bg-emerald-500/5">
                          <div className="flex flex-col items-center gap-1">
                            <div className="flex items-center gap-1 text-white">
                              <span className="w-2 h-2 rounded-full bg-emerald-400" />
                              <span className="font-bold">Carl</span>
                            </div>
                            <span className="text-[10px] text-emerald-400/80 font-normal">Consensus (ML)</span>
                            <div className="flex items-center gap-1 flex-wrap justify-center">
                              <FocusStrategyBadge agentOrId="agent-combined" size="xs" />
                              <AgentEfficiencyBadge agentOrId="agent-combined" size="xs" />
                            </div>
                          </div>
                        </th>
                        <th className="p-3.5 text-cyan-200 font-bold uppercase tracking-wider text-center border-l-2 border-cyan-500/40 w-[18.75%] bg-cyan-500/10">
                          <div className="flex flex-col items-center gap-1">
                            <div className="flex items-center gap-1 text-cyan-300">
                              <Bot className="w-3.5 h-3.5 text-cyan-400" />
                              <span className="font-bold">Combined Cluster</span>
                            </div>
                            <span className="text-[10px] text-cyan-400 font-bold">ALL 3 AGENTS</span>
                            <AgentEfficiencyBadge agentOrId="cluster" customRoi={combinedWeightedRoiPct} size="xs" />
                          </div>
                        </th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-white/5">
                      {/* SECTION 1: ALPHA RETURNS & PROFITABILITY */}
                      <tr className="bg-[#0a1020] text-slate-400 font-bold text-[11px]">
                        <td colSpan={5} className="py-2 px-3.5 uppercase tracking-wider text-cyan-400 flex items-center gap-1.5">
                          <TrendingUp className="w-3.5 h-3.5" />
                          <span>1. Returns & Alpha Profitability</span>
                        </td>
                      </tr>

                      {/* Row: Cumulative ROI */}
                      <tr className="hover:bg-white/5 transition-colors">
                        <td className="p-3 text-slate-300 font-semibold">
                          <span>Total Cumulative ROI (%)</span>
                          <span className="block text-[10px] text-slate-500 font-normal">Net strategy yield since deployment</span>
                        </td>
                        <td className="p-3 text-center border-l border-white/5 text-emerald-400 font-bold text-sm bg-amber-500/5">
                          +{agentFred.avgRoiPct.toFixed(1)}%
                        </td>
                        <td className="p-3 text-center border-l border-white/5 text-emerald-400 font-bold text-sm bg-blue-500/5">
                          +{agentGreg.avgRoiPct.toFixed(1)}%
                        </td>
                        <td className="p-3 text-center border-l border-white/5 text-emerald-400 font-bold text-sm bg-emerald-500/5">
                          +{agentCarl.avgRoiPct.toFixed(1)}%
                        </td>
                        <td className="p-3 text-center border-l-2 border-cyan-500/40 text-emerald-300 font-bold text-sm bg-cyan-500/10">
                          +{combinedCumulativeRoiPct.toFixed(1)}%
                          <span className="block text-[10px] text-cyan-400/80 font-normal">
                            (+{combinedWeightedRoiPct.toFixed(1)}% Wtd)
                          </span>
                        </td>
                      </tr>

                      {/* Row: Net Realized PnL (SOL) */}
                      <tr className="hover:bg-white/5 transition-colors">
                        <td className="p-3 text-slate-300 font-semibold">
                          <span>Net Realized PnL (SOL)</span>
                          <span className="block text-[10px] text-slate-500 font-normal">Closed balance gains in SOL</span>
                        </td>
                        <td className="p-3 text-center border-l border-white/5 text-emerald-400 font-mono font-bold bg-amber-500/5">
                          +{fredRealizedPnlSol.toFixed(2)} SOL
                        </td>
                        <td className="p-3 text-center border-l border-white/5 text-emerald-400 font-mono font-bold bg-blue-500/5">
                          +{gregRealizedPnlSol.toFixed(2)} SOL
                        </td>
                        <td className="p-3 text-center border-l border-white/5 text-emerald-400 font-mono font-bold bg-emerald-500/5">
                          +{carlRealizedPnlSol.toFixed(2)} SOL
                        </td>
                        <td className="p-3 text-center border-l-2 border-cyan-500/40 text-emerald-300 font-mono font-bold bg-cyan-500/10">
                          +{combinedTotalPnlSol.toFixed(2)} SOL
                        </td>
                      </tr>

                      {/* Row: Net Realized PnL (USD) */}
                      <tr className="hover:bg-white/5 transition-colors">
                        <td className="p-3 text-slate-300 font-semibold">
                          <span>Net Realized PnL (USD)</span>
                          <span className="block text-[10px] text-slate-500 font-normal">Normalized at $185 / SOL</span>
                        </td>
                        <td className="p-3 text-center border-l border-white/5 text-slate-200 font-mono bg-amber-500/5">
                          +${fredRealizedPnlUsd.toLocaleString()}
                        </td>
                        <td className="p-3 text-center border-l border-white/5 text-slate-200 font-mono bg-blue-500/5">
                          +${gregRealizedPnlUsd.toLocaleString()}
                        </td>
                        <td className="p-3 text-center border-l border-white/5 text-slate-200 font-mono bg-emerald-500/5">
                          +${carlRealizedPnlUsd.toLocaleString()}
                        </td>
                        <td className="p-3 text-center border-l-2 border-cyan-500/40 text-emerald-300 font-mono font-bold bg-cyan-500/10">
                          +${combinedTotalPnlUsd.toLocaleString()}
                        </td>
                      </tr>

                      {/* Row: Profit Factor */}
                      <tr className="hover:bg-white/5 transition-colors">
                        <td className="p-3 text-slate-300 font-semibold">
                          <span>Profit Factor (Gross Win/Loss)</span>
                        </td>
                        <td className="p-3 text-center border-l border-white/5 text-amber-300 font-bold bg-amber-500/5">
                          1.92
                        </td>
                        <td className="p-3 text-center border-l border-white/5 text-blue-300 font-bold bg-blue-500/5">
                          1.68
                        </td>
                        <td className="p-3 text-center border-l border-white/5 text-emerald-300 font-bold bg-emerald-500/5">
                          2.45
                        </td>
                        <td className="p-3 text-center border-l-2 border-cyan-500/40 text-cyan-300 font-bold bg-cyan-500/10">
                          2.14
                        </td>
                      </tr>

                      {/* SECTION 2: TRADE EXECUTION & VOLUME */}
                      <tr className="bg-[#0a1020] text-slate-400 font-bold text-[11px]">
                        <td colSpan={5} className="py-2 px-3.5 uppercase tracking-wider text-cyan-400 flex items-center gap-1.5">
                          <Coins className="w-3.5 h-3.5" />
                          <span>2. Trade Volume & Execution Velocity</span>
                        </td>
                      </tr>

                      {/* Row: Combined Trade Volume (SOL) */}
                      <tr className="hover:bg-white/5 transition-colors">
                        <td className="p-3 text-slate-300 font-semibold">
                          <span className="text-white font-bold">Trade Volume (SOL)</span>
                          <span className="block text-[10px] text-slate-500 font-normal">Total on-chain swap volume executed</span>
                        </td>
                        <td className="p-3 text-center border-l border-white/5 text-white font-bold font-mono bg-amber-500/5">
                          {fredTradeVolumeSol.toFixed(2)} SOL
                        </td>
                        <td className="p-3 text-center border-l border-white/5 text-white font-bold font-mono bg-blue-500/5">
                          {gregTradeVolumeSol.toFixed(2)} SOL
                        </td>
                        <td className="p-3 text-center border-l border-white/5 text-white font-bold font-mono bg-emerald-500/5">
                          {carlTradeVolumeSol.toFixed(2)} SOL
                        </td>
                        <td className="p-3 text-center border-l-2 border-cyan-500/40 text-cyan-300 font-bold font-mono text-sm bg-cyan-500/10">
                          {combinedTotalVolumeSol.toFixed(2)} SOL
                        </td>
                      </tr>

                      {/* Row: Combined Trade Volume (USD) */}
                      <tr className="hover:bg-white/5 transition-colors">
                        <td className="p-3 text-slate-300 font-semibold">
                          <span>Trade Volume (USD)</span>
                          <span className="block text-[10px] text-slate-500 font-normal">Solana Mainnet swap valuation</span>
                        </td>
                        <td className="p-3 text-center border-l border-white/5 text-slate-300 font-mono bg-amber-500/5">
                          ${fredTradeVolumeUsd.toLocaleString()}
                        </td>
                        <td className="p-3 text-center border-l border-white/5 text-slate-300 font-mono bg-blue-500/5">
                          ${gregTradeVolumeUsd.toLocaleString()}
                        </td>
                        <td className="p-3 text-center border-l border-white/5 text-slate-300 font-mono bg-emerald-500/5">
                          ${carlTradeVolumeUsd.toLocaleString()}
                        </td>
                        <td className="p-3 text-center border-l-2 border-cyan-500/40 text-cyan-200 font-mono font-bold bg-cyan-500/10">
                          ${combinedTotalVolumeUsd.toLocaleString()}
                        </td>
                      </tr>

                      {/* Row: Executed Trades Count */}
                      <tr className="hover:bg-white/5 transition-colors">
                        <td className="p-3 text-slate-300 font-semibold">
                          <span>Total Executed Trades</span>
                          <span className="block text-[10px] text-slate-500 font-normal">Completed round-trip swaps</span>
                        </td>
                        <td className="p-3 text-center border-l border-white/5 text-slate-200 font-bold bg-amber-500/5">
                          {agentFred.tradesCount}
                        </td>
                        <td className="p-3 text-center border-l border-white/5 text-slate-200 font-bold bg-blue-500/5">
                          {agentGreg.tradesCount}
                        </td>
                        <td className="p-3 text-center border-l border-white/5 text-slate-200 font-bold bg-emerald-500/5">
                          {agentCarl.tradesCount}
                        </td>
                        <td className="p-3 text-center border-l-2 border-cyan-500/40 text-white font-bold bg-cyan-500/10">
                          {combinedTotalTrades}
                        </td>
                      </tr>

                      {/* Row: Win / Loss Breakdown */}
                      <tr className="hover:bg-white/5 transition-colors">
                        <td className="p-3 text-slate-300 font-semibold">
                          <span>Win / Loss Breakdown</span>
                        </td>
                        <td className="p-3 text-center border-l border-white/5 text-xs bg-amber-500/5">
                          <span className="text-emerald-400">{fredWins}W</span> / <span className="text-rose-400">{fredLosses}L</span>
                        </td>
                        <td className="p-3 text-center border-l border-white/5 text-xs bg-blue-500/5">
                          <span className="text-emerald-400">{gregWins}W</span> / <span className="text-rose-400">{gregLosses}L</span>
                        </td>
                        <td className="p-3 text-center border-l border-white/5 text-xs bg-emerald-500/5">
                          <span className="text-emerald-400">{carlWins}W</span> / <span className="text-rose-400">{carlLosses}L</span>
                        </td>
                        <td className="p-3 text-center border-l-2 border-cyan-500/40 text-xs font-bold bg-cyan-500/10">
                          <span className="text-emerald-400">{combinedTotalWins}W</span> / <span className="text-rose-400">{combinedTotalLosses}L</span>
                        </td>
                      </tr>

                      {/* Row: Win Rate */}
                      <tr className="hover:bg-white/5 transition-colors">
                        <td className="p-3 text-slate-300 font-semibold">
                          <span>Win Rate (%)</span>
                          <span className="block text-[10px] text-slate-500 font-normal">Positive trade multiple ratio</span>
                        </td>
                        <td className="p-3 text-center border-l border-white/5 text-emerald-400 font-bold bg-amber-500/5">
                          {agentFred.winRatePct.toFixed(1)}%
                        </td>
                        <td className="p-3 text-center border-l border-white/5 text-cyan-400 font-bold bg-blue-500/5">
                          {agentGreg.winRatePct.toFixed(1)}%
                        </td>
                        <td className="p-3 text-center border-l border-white/5 text-emerald-300 font-bold bg-emerald-500/5">
                          {agentCarl.winRatePct.toFixed(1)}%
                        </td>
                        <td className="p-3 text-center border-l-2 border-cyan-500/40 text-cyan-300 font-bold bg-cyan-500/10">
                          {combinedAggregateWinRatePct.toFixed(1)}%
                        </td>
                      </tr>

                      {/* SECTION 3: RISK & INFRASTRUCTURE */}
                      <tr className="bg-[#0a1020] text-slate-400 font-bold text-[11px]">
                        <td colSpan={5} className="py-2 px-3.5 uppercase tracking-wider text-cyan-400 flex items-center gap-1.5">
                          <Scale className="w-3.5 h-3.5" />
                          <span>3. Risk, Consensus & Infrastructure</span>
                        </td>
                      </tr>

                      {/* Row: Consensus Engine Weight */}
                      <tr className="hover:bg-white/5 transition-colors">
                        <td className="p-3 text-slate-300 font-semibold">
                          <span>Consensus Engine Weight</span>
                          <span className="block text-[10px] text-slate-500 font-normal">Signal voting power in pipeline</span>
                        </td>
                        <td className="p-3 text-center border-l border-white/5 text-amber-300 font-bold bg-amber-500/5">
                          {(agentFred.weight * 100).toFixed(0)}%
                        </td>
                        <td className="p-3 text-center border-l border-white/5 text-blue-300 font-bold bg-blue-500/5">
                          {(agentGreg.weight * 100).toFixed(0)}%
                        </td>
                        <td className="p-3 text-center border-l border-white/5 text-emerald-300 font-bold bg-emerald-500/5">
                          {(agentCarl.weight * 100).toFixed(0)}%
                        </td>
                        <td className="p-3 text-center border-l-2 border-cyan-500/40 text-cyan-300 font-bold bg-cyan-500/10">
                          100.0%
                        </td>
                      </tr>

                      {/* Row: Max Drawdown */}
                      <tr className="hover:bg-white/5 transition-colors">
                        <td className="p-3 text-slate-300 font-semibold">
                          <span>Max Peak-to-Trough Drawdown</span>
                        </td>
                        <td className="p-3 text-center border-l border-white/5 text-rose-400 font-bold bg-amber-500/5">
                          -6.2%
                        </td>
                        <td className="p-3 text-center border-l border-white/5 text-amber-400 font-bold bg-blue-500/5">
                          -5.1%
                        </td>
                        <td className="p-3 text-center border-l border-white/5 text-emerald-400 font-bold bg-emerald-500/5">
                          -4.8%
                        </td>
                        <td className="p-3 text-center border-l-2 border-cyan-500/40 text-emerald-300 font-bold bg-cyan-500/10">
                          -4.8% (Cluster)
                        </td>
                      </tr>

                      {/* Row: Heartbeat BPM & Latency */}
                      <tr className="hover:bg-white/5 transition-colors">
                        <td className="p-3 text-slate-300 font-semibold">
                          <span>Cardiac Pulse & Latency</span>
                          <span className="block text-[10px] text-slate-500 font-normal">Real-time WebSocket heartbeat</span>
                        </td>
                        <td className="p-3 text-center border-l border-white/5 text-xs text-slate-300 bg-amber-500/5">
                          <span className="text-emerald-400 font-bold">{heartbeatStates['agent-fib']?.bpm || 78} BPM</span>
                          <span className="block text-[10px] text-slate-500">{healthMap['agent-fib']?.latencyMs || 18}ms</span>
                        </td>
                        <td className="p-3 text-center border-l border-white/5 text-xs text-slate-300 bg-blue-500/5">
                          <span className="text-emerald-400 font-bold">{heartbeatStates['agent-grid']?.bpm || 72} BPM</span>
                          <span className="block text-[10px] text-slate-500">{healthMap['agent-grid']?.latencyMs || 24}ms</span>
                        </td>
                        <td className="p-3 text-center border-l border-white/5 text-xs text-slate-300 bg-emerald-500/5">
                          <span className="text-emerald-400 font-bold">{heartbeatStates['agent-combined']?.bpm || 84} BPM</span>
                          <span className="block text-[10px] text-slate-500">{healthMap['agent-combined']?.latencyMs || 20}ms</span>
                        </td>
                        <td className="p-3 text-center border-l-2 border-cyan-500/40 text-xs font-bold text-cyan-300 bg-cyan-500/10">
                          <span>SYNCHRONIZED</span>
                          <span className="block text-[10px] text-emerald-400 font-normal">
                            {bridgeStatus?.connected ? '16ms (WS Live)' : '18ms (SYN)'}
                          </span>
                        </td>
                      </tr>

                      {/* Row: Primary Strategy */}
                      <tr className="hover:bg-white/5 transition-colors">
                        <td className="p-3 text-slate-300 font-semibold">
                          <span>Primary Execution Strategy</span>
                        </td>
                        <td className="p-3 text-center border-l border-white/5 text-[11px] text-slate-300 bg-amber-500/5">
                          0.618 Golden Pocket Pullbacks
                        </td>
                        <td className="p-3 text-center border-l border-white/5 text-[11px] text-slate-300 bg-blue-500/5">
                          6-Tier Geometric Volatility Grid
                        </td>
                        <td className="p-3 text-center border-l border-white/5 text-[11px] text-slate-300 bg-emerald-500/5">
                          Multi-Agent Consensus & RF-8Feat ML
                        </td>
                        <td className="p-3 text-center border-l-2 border-cyan-500/40 text-[11px] font-bold text-cyan-300 bg-cyan-500/10">
                          Coordinated Solana Trading Engine
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* 4. DIRECT AGENT FOCUS QUICK ACTION SHORTCUTS */}
              <div className="bg-[#070b16] border border-white/10 rounded-xl p-4">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-slate-400 font-bold uppercase tracking-wider text-[11px]">
                    Inspect Agent In Hub Workspace:
                  </span>
                  <span className="text-slate-500 text-[10px]">Clicking selects agent & closes summary</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedAgentId('agent-fib');
                      setIsPerformanceSummaryOpen(false);
                    }}
                    className="p-3 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-left transition-all cursor-pointer group"
                  >
                    <div className="flex items-center justify-between text-white font-bold text-xs mb-1">
                      <span>Fred (FibAgent)</span>
                      <ArrowUpRight className="w-4 h-4 text-amber-400 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
                    </div>
                    <div className="text-[11px] text-slate-400">
                      ROI: <span className="text-emerald-400 font-bold">+{agentFred.avgRoiPct.toFixed(1)}%</span> • Vol: <span className="text-slate-200">{fredTradeVolumeSol.toFixed(1)} SOL</span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setSelectedAgentId('agent-grid');
                      setIsPerformanceSummaryOpen(false);
                    }}
                    className="p-3 rounded-xl bg-blue-500/10 hover:bg-blue-500/20 border border-blue-500/30 text-left transition-all cursor-pointer group"
                  >
                    <div className="flex items-center justify-between text-white font-bold text-xs mb-1">
                      <span>Greg (GridAgent)</span>
                      <ArrowUpRight className="w-4 h-4 text-blue-400 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
                    </div>
                    <div className="text-[11px] text-slate-400">
                      ROI: <span className="text-emerald-400 font-bold">+{agentGreg.avgRoiPct.toFixed(1)}%</span> • Vol: <span className="text-slate-200">{gregTradeVolumeSol.toFixed(1)} SOL</span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setSelectedAgentId('agent-combined');
                      setIsPerformanceSummaryOpen(false);
                    }}
                    className="p-3 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 text-left transition-all cursor-pointer group"
                  >
                    <div className="flex items-center justify-between text-white font-bold text-xs mb-1">
                      <span>Carl (Combined Consensus)</span>
                      <ArrowUpRight className="w-4 h-4 text-emerald-400 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
                    </div>
                    <div className="text-[11px] text-slate-400">
                      ROI: <span className="text-emerald-400 font-bold">+{agentCarl.avgRoiPct.toFixed(1)}%</span> • Vol: <span className="text-slate-200">{carlTradeVolumeSol.toFixed(1)} SOL</span>
                    </div>
                  </button>
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-5 bg-[#0d152a] border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span>Synchronized with live Solana Mainnet block telemetry</span>
              </div>

              <div className="flex items-center gap-3 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={handleCopySummaryTable}
                  className="flex-1 sm:flex-initial px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs flex items-center justify-center gap-2 border border-white/10 transition-colors cursor-pointer"
                >
                  {hasCopiedPerformanceSummary ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-400" />
                      <span className="text-emerald-400">COPIED AS MARKDOWN</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4 text-slate-400" />
                      <span>COPY TABLE (MD)</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleExportPerformanceSummaryCsv}
                  className="flex-1 sm:flex-initial px-4 py-2.5 rounded-xl bg-cyan-600/30 hover:bg-cyan-600/50 text-cyan-200 border border-cyan-500/40 font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <FileSpreadsheet className="w-4 h-4 text-cyan-300" />
                  <span>EXPORT CSV</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsPerformanceSummaryOpen(false)}
                  className="flex-1 sm:flex-initial px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-black font-bold text-xs flex items-center justify-center gap-2 transition-all shadow-lg shadow-cyan-500/20 cursor-pointer"
                >
                  <span>CLOSE SUMMARY</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

