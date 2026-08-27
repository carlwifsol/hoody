import React from 'react';
import {
  Layers,
  CheckCircle2,
  Clock,
  Lock,
  ChevronRight,
  Sparkles,
  Database,
  Cpu,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { MilestoneRoadmap } from '../types';

interface MilestoneRoadmapViewProps {
  roadmap: MilestoneRoadmap;
}

export const MilestoneRoadmapView: React.FC<MilestoneRoadmapViewProps> = ({ roadmap }) => {
  const getPhaseIcon = (index: number) => {
    switch (index) {
      case 0:
        return Database;
      case 1:
        return Layers;
      case 2:
        return Cpu;
      case 3:
        return TrendingUp;
      default:
        return Sparkles;
    }
  };

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <div className="bg-[#0b1021] border border-white/10 rounded-xl p-4 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-blue-950 border border-blue-500/40 flex items-center justify-center text-cyan-400">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold font-mono text-white">{roadmap.roadmap_name}</h2>
              <p className="text-xs text-slate-400">{roadmap.description}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-400 font-mono">Active Phase:</span>
            <span className="px-2.5 py-1 rounded-full text-xs font-bold font-mono bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 animate-pulse">
              Phase 3: Alpha Calibration
            </span>
          </div>
        </div>
      </div>

      {/* Phases Accordion / Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {roadmap.phases.map((phase, idx) => {
          const Icon = getPhaseIcon(idx);
          const completedCount = phase.goals.filter((g) => g.status === 'COMPLETED').length;
          const isAllCompleted = completedCount === phase.goals.length;
          const isActivePhase = phase.id === roadmap.active_phase_id;

          return (
            <div
              key={phase.id}
              className={`bg-[#0b1021] border rounded-xl p-4 transition-all space-y-3 ${
                isActivePhase
                  ? 'border-cyan-400/60 shadow-[0_0_15px_rgba(0,240,255,0.15)] ring-1 ring-cyan-500/30'
                  : isAllCompleted
                  ? 'border-emerald-500/30'
                  : 'border-white/10'
              }`}
            >
              {/* Phase Title Bar */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                      isAllCompleted
                        ? 'bg-emerald-950 text-emerald-400 border border-emerald-500/30'
                        : isActivePhase
                        ? 'bg-cyan-950 text-cyan-400 border border-cyan-500/40'
                        : 'bg-slate-900 text-slate-500 border border-white/5'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-mono font-bold text-sm text-white">{phase.name}</h3>
                    <p className="text-[11px] text-slate-400 line-clamp-1">{phase.description}</p>
                  </div>
                </div>

                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded font-mono ${
                    isAllCompleted
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                      : isActivePhase
                      ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                      : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {completedCount} / {phase.goals.length} DONE
                </span>
              </div>

              {/* Progress Line */}
              <div className="w-full bg-slate-800 h-1.5 rounded-full overflow-hidden">
                <div
                  className={`h-full ${
                    isAllCompleted
                      ? 'bg-emerald-400'
                      : isActivePhase
                      ? 'bg-gradient-to-r from-cyan-500 to-blue-500'
                      : 'bg-slate-600'
                  }`}
                  style={{ width: `${(completedCount / phase.goals.length) * 100}%` }}
                />
              </div>

              {/* Goals List */}
              <div className="space-y-2 pt-1">
                {phase.goals.map((goal) => {
                  const isDone = goal.status === 'COMPLETED';
                  const isActive = goal.status === 'ACTIVE';

                  return (
                    <div
                      key={goal.id}
                      className={`p-2.5 rounded-lg border text-xs font-mono flex items-start justify-between gap-3 ${
                        isDone
                          ? 'bg-slate-900/60 border-emerald-500/20 text-slate-300'
                          : isActive
                          ? 'bg-cyan-950/30 border-cyan-500/30 text-cyan-200'
                          : 'bg-slate-950/40 border-white/5 text-slate-500'
                      }`}
                    >
                      <div className="flex items-start gap-2">
                        {isDone ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                        ) : isActive ? (
                          <Clock className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5 animate-spin" />
                        ) : (
                          <Lock className="w-4 h-4 text-slate-600 shrink-0 mt-0.5" />
                        )}
                        <div>
                          <div className="font-bold text-white text-[11px]">{goal.name}</div>
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            Path: <code className="text-slate-300">{goal.metric_path}</code>
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div
                          className={`text-[10px] font-bold ${
                            isDone ? 'text-emerald-400' : 'text-cyan-300'
                          }`}
                        >
                          {goal.observed_value !== undefined
                            ? String(goal.observed_value)
                            : `Target: ${String(goal.target)}`}
                        </div>
                        <div className="text-[9px] uppercase tracking-wider text-slate-500">
                          {goal.status}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
