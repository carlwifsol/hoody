import React, { useState } from 'react';
import {
  Brain,
  RotateCcw,
  Sparkles,
  TrendingUp,
  CheckCircle2,
  XCircle,
  Clock,
  ArrowUpRight,
  ShieldCheck,
  Target,
  Sliders,
  History,
  Info,
  ChevronRight,
  Zap,
} from 'lucide-react';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { OptimizationTrial, AgentOptimizationState, TradingAgentInfo } from '../types';

interface AgentOptimizationStudioProps {
  selectedAgent: TradingAgentInfo;
  optimizationState: AgentOptimizationState;
  onRunAutonomousOptimization: (agentId: string) => Promise<void>;
  onToggleAutoOptimize: (agentId: string, enabled: boolean) => void;
  onRollbackTrial: (agentId: string, trial: OptimizationTrial) => void;
  isOptimizing: boolean;
}

export const AgentOptimizationStudio: React.FC<AgentOptimizationStudioProps> = ({
  selectedAgent,
  optimizationState,
  onRunAutonomousOptimization,
  onToggleAutoOptimize,
  onRollbackTrial,
  isOptimizing,
}) => {
  const [selectedTrialId, setSelectedTrialId] = useState<string | null>(
    optimizationState.trials[optimizationState.trials.length - 1]?.trialId || null
  );

  const selectedTrial =
    optimizationState.trials.find((t) => t.trialId === selectedTrialId) ||
    optimizationState.trials[optimizationState.trials.length - 1];

  const fitnessData = optimizationState.trials.map((t) => ({
    trial: `Gen ${t.iteration}`,
    fitness: t.fitnessScore,
    winRate: t.winRatePct,
    profitFactor: t.profitFactor,
    status: t.status,
  }));

  const fitnessDelta = +(
    optimizationState.currentFitnessScore - optimizationState.baselineFitnessScore
  ).toFixed(2);

  return (
    <div className="bg-[#0e1526] border border-cyan-500/20 rounded-xl p-5 shadow-xl space-y-6">
      {/* Header & Autonomous Mode Toggle */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/10 pb-5">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-cyan-400">
            <Brain className="w-6 h-6 animate-pulse" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-bold text-white text-base">
                Autonomous Strategy Optimizer & Telemetry Ledger
              </h3>
              <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-purple-500/20 text-purple-300 border border-purple-500/30">
                GEN {optimizationState.activeGeneration}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Tracks parameter trials, conducts out-of-sample backtests, evaluates fitness functions, and provides 1-click quantitative rollback.
            </p>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 bg-[#090d1a] border border-white/10 rounded-lg px-3 py-1.5 font-mono text-xs">
            <span className="text-slate-400">Auto-Loop:</span>
            <button
              type="button"
              onClick={() =>
                onToggleAutoOptimize(selectedAgent.id, !optimizationState.autoOptimizeEnabled)
              }
              className={`px-2 py-0.5 rounded text-[10px] font-bold transition-all ${
                optimizationState.autoOptimizeEnabled
                  ? 'bg-emerald-500 text-black shadow-lg shadow-emerald-500/20'
                  : 'bg-slate-700 text-slate-300 hover:bg-slate-600'
              }`}
            >
              {optimizationState.autoOptimizeEnabled ? 'ACTIVE (EVERY 15M)' : 'MANUAL'}
            </button>
          </div>

          <button
            type="button"
            onClick={() => onRunAutonomousOptimization(selectedAgent.id)}
            disabled={isOptimizing}
            className="px-4 py-2 rounded-lg bg-gradient-to-r from-cyan-500 to-blue-500 hover:from-cyan-400 hover:to-blue-400 text-black font-bold font-mono text-xs flex items-center gap-2 transition-all shadow-lg shadow-cyan-500/20 cursor-pointer disabled:opacity-50"
          >
            <Sparkles className={`w-4 h-4 ${isOptimizing ? 'animate-spin' : ''}`} />
            <span>{isOptimizing ? 'EXPLORING PARAMETER SPACE...' : 'RUN GENERATION TRIAL'}</span>
          </button>
        </div>
      </div>

      {/* Fitness Function Metrics Overview */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-[#090d1a] border border-white/5 rounded-lg p-3">
          <div className="flex items-center justify-between text-slate-400 text-xs font-mono mb-1">
            <span>Fitness Score</span>
            <Target className="w-3.5 h-3.5 text-cyan-400" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-lg font-bold text-white font-mono">
              {optimizationState.currentFitnessScore.toFixed(2)}
            </span>
            <span
              className={`text-xs font-mono font-bold ${
                fitnessDelta >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {fitnessDelta >= 0 ? `+${fitnessDelta}` : fitnessDelta} vs base
            </span>
          </div>
        </div>

        <div className="bg-[#090d1a] border border-white/5 rounded-lg p-3">
          <div className="flex items-center justify-between text-slate-400 text-xs font-mono mb-1">
            <span>Exploration Trials</span>
            <History className="w-3.5 h-3.5 text-purple-400" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-lg font-bold text-purple-300 font-mono">
              {optimizationState.totalTrialsConducted}
            </span>
            <span className="text-xs text-slate-500 font-mono">
              ({optimizationState.consecutiveImprovements} improvements)
            </span>
          </div>
        </div>

        <div className="bg-[#090d1a] border border-white/5 rounded-lg p-3">
          <div className="flex items-center justify-between text-slate-400 text-xs font-mono mb-1">
            <span>Profit Factor</span>
            <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
          </div>
          <span className="text-lg font-bold text-emerald-400 font-mono">
            {selectedTrial?.profitFactor ? selectedTrial.profitFactor.toFixed(2) : '2.45'}x
          </span>
        </div>

        <div className="bg-[#090d1a] border border-white/5 rounded-lg p-3">
          <div className="flex items-center justify-between text-slate-400 text-xs font-mono mb-1">
            <span>Max Drawdown</span>
            <ShieldCheck className="w-3.5 h-3.5 text-amber-400" />
          </div>
          <span className="text-lg font-bold text-amber-400 font-mono">
            -{selectedTrial?.maxDrawdownPct ? selectedTrial.maxDrawdownPct.toFixed(1) : '8.5'}%
          </span>
        </div>
      </div>

      {/* Fitness Evolution History Chart */}
      <div className="bg-[#090d1a] border border-white/5 rounded-xl p-4">
        <div className="flex items-center justify-between mb-3 text-xs font-mono">
          <span className="text-slate-300 font-semibold flex items-center gap-1.5">
            <TrendingUp className="w-4 h-4 text-cyan-400" />
            Fitness Function Convergence Curve [ (Profit Factor × Win Rate) / (1 + Max DD) ]
          </span>
          <span className="text-slate-500">Generations 1 → {optimizationState.trials.length}</span>
        </div>

        <div className="h-44 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={fitnessData} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#ffffff10" />
              <XAxis dataKey="trial" stroke="#64748b" tick={{ fontSize: 10, fill: '#64748b' }} />
              <YAxis stroke="#64748b" tick={{ fontSize: 10, fill: '#64748b' }} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#090d1a',
                  borderColor: '#22d3ee40',
                  borderRadius: '8px',
                  fontFamily: 'monospace',
                  fontSize: '11px',
                }}
              />
              <Line
                type="monotone"
                dataKey="fitness"
                name="Fitness Score"
                stroke="#22d3ee"
                strokeWidth={2}
                dot={{ r: 4, fill: '#22d3ee' }}
                activeDot={{ r: 6 }}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Trial Ledger & Rollback Matrix */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-mono font-bold text-slate-300 flex items-center gap-2">
            <History className="w-4 h-4 text-cyan-400" />
            Autonomous Optimization Ledger & Rollback History
          </h4>
          <span className="text-[11px] text-slate-500 font-mono">
            Click any past trial to inspect or restore
          </span>
        </div>

        <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
          {optimizationState.trials.slice().reverse().map((trial) => {
            const isSelected = trial.trialId === selectedTrial?.trialId;
            const isCurrentActive =
              trial.status === 'PROMOTED' &&
              trial.iteration === optimizationState.activeGeneration;

            return (
              <div
                key={trial.trialId}
                onClick={() => setSelectedTrialId(trial.trialId)}
                className={`p-3 rounded-lg border transition-all cursor-pointer font-mono text-xs ${
                  isSelected
                    ? 'bg-cyan-950/40 border-cyan-500/60 shadow-md'
                    : 'bg-[#090d1a] border-white/5 hover:border-white/20'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        trial.status === 'PROMOTED'
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                          : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                      }`}
                    >
                      {trial.status}
                    </span>
                    <span className="text-white font-bold">Gen #{trial.iteration}</span>
                    <span className="text-slate-500 text-[11px]">
                      {new Date(trial.timestamp).toLocaleTimeString()}
                    </span>
                    {isCurrentActive && (
                      <span className="px-2 py-0.2 rounded bg-cyan-500/20 text-cyan-300 text-[10px] border border-cyan-500/30">
                        ACTIVE IN ENGINE
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-4 text-slate-400">
                    <span>
                      Win Rate: <strong className="text-emerald-400">{trial.winRatePct}%</strong>
                    </span>
                    <span>
                      PF: <strong className="text-cyan-400">{trial.profitFactor}x</strong>
                    </span>
                    <span>
                      Fitness: <strong className="text-purple-300">{trial.fitnessScore.toFixed(2)}</strong>
                    </span>
                  </div>
                </div>

                <div className="mt-2 flex items-center justify-between pt-2 border-t border-white/5 text-[11px]">
                  <div className="text-slate-400 text-left">
                    <span className="text-slate-500">Hypothesis & Outcome: </span>
                    <span className="text-slate-300">{trial.changeReason}</span>
                  </div>

                  {trial.rollbackAvailable && !isCurrentActive && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRollbackTrial(selectedAgent.id, trial);
                      }}
                      className="px-2.5 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 text-[10px] font-bold flex items-center gap-1 shrink-0 ml-2 transition-all cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>RESTORE THESE PARAMS</span>
                    </button>
                  )}
                </div>

                {/* Expanded Parameter Differential when Selected */}
                {isSelected && (
                  <div className="mt-3 p-2.5 rounded bg-black/40 border border-cyan-500/20 text-[11px] space-y-1.5">
                    <div className="text-cyan-300 font-bold flex items-center gap-1.5">
                      <Sliders className="w-3.5 h-3.5" />
                      <span>Parameter Configuration for Gen #{trial.iteration}:</span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-slate-300">
                      {Object.entries(trial.parameters).map(([k, v]) => (
                        <div key={k} className="bg-white/5 p-1.5 rounded">
                          <span className="text-slate-400 block text-[10px] capitalize">
                            {k.replace(/([A-Z])/g, ' $1')}
                          </span>
                          <span className="text-cyan-400 font-bold">{String(v)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
