import React, { useState } from 'react';
import {
  Cpu,
  TrendingUp,
  BarChart3,
  Sliders,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  Database,
  Sparkles,
  Zap,
  Flame,
  LineChart as LineChartIcon,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Cell,
  LineChart,
  Line,
} from 'recharts';
import { CandidateOutcomeModelMeta } from '../types';
import { calculateAlphaProbability } from '../utils/mlPredictor';
import { D3PnlForecastChart } from './D3PnlForecastChart';

interface MlRankerViewProps {
  modelMeta: CandidateOutcomeModelMeta;
}

export const MlRankerView: React.FC<MlRankerViewProps> = ({ modelMeta }) => {
  const [threshold, setThreshold] = useState<number>(modelMeta.chosen_threshold);

  // Interactive sandbox state
  const [sandboxFeatures, setSandboxFeatures] = useState({
    entry_market_cap_usd: 120000,
    n_buys_30s: 25,
    n_distinct_wallets_30s: 20,
    capital_density_sol: 2.2,
    buy_sol_total_30s: 45.0,
    buy_sol_median_30s: 0.08,
    wallet_to_buy_ratio_30s: 0.9,
    acceleration_ratio: 0.5,
  });

  const prediction = calculateAlphaProbability(sandboxFeatures);
  const isSelectedAtCustomThreshold = prediction.probability >= threshold;

  const handleApplyPreset = (preset: 'MICRO_GEM' | 'MID_RUNNER' | 'WHALE_FLOW' | 'STALLED') => {
    switch (preset) {
      case 'MICRO_GEM':
        setSandboxFeatures({
          entry_market_cap_usd: 48000,
          n_buys_30s: 38,
          n_distinct_wallets_30s: 32,
          capital_density_sol: 3.4,
          buy_sol_total_30s: 85.0,
          buy_sol_median_30s: 0.12,
          wallet_to_buy_ratio_30s: 0.95,
          acceleration_ratio: 1.8,
        });
        break;
      case 'MID_RUNNER':
        setSandboxFeatures({
          entry_market_cap_usd: 240000,
          n_buys_30s: 45,
          n_distinct_wallets_30s: 36,
          capital_density_sol: 2.8,
          buy_sol_total_30s: 140.0,
          buy_sol_median_30s: 0.15,
          wallet_to_buy_ratio_30s: 0.88,
          acceleration_ratio: 1.2,
        });
        break;
      case 'WHALE_FLOW':
        setSandboxFeatures({
          entry_market_cap_usd: 95000,
          n_buys_30s: 14,
          n_distinct_wallets_30s: 8,
          capital_density_sol: 5.6,
          buy_sol_total_30s: 92.0,
          buy_sol_median_30s: 0.65,
          wallet_to_buy_ratio_30s: 0.62,
          acceleration_ratio: 0.9,
        });
        break;
      case 'STALLED':
        setSandboxFeatures({
          entry_market_cap_usd: 480000,
          n_buys_30s: 6,
          n_distinct_wallets_30s: 4,
          capital_density_sol: 0.6,
          buy_sol_total_30s: 12.0,
          buy_sol_median_30s: 0.04,
          wallet_to_buy_ratio_30s: 0.55,
          acceleration_ratio: 0.1,
        });
        break;
    }
  };

  const featureChartData = modelMeta.feature_importances_from_training_model.map((f) => ({
    name: f.feature.replace('_30s', '').replace('_usd', ''),
    fullName: f.feature,
    importance: Math.round(f.importance * 1000) / 10,
  }));

  const thresholdChartData = modelMeta.validation_threshold_table.map((t) => ({
    threshold: t.threshold,
    label: `${t.threshold}`,
    selected2xRate: t.selected_2x_rate_pct || 0,
    baseRate: t.base_2x_rate_pct,
    lift: t.lift_percentage_points || 0,
    count: t.selected_count,
  }));

  return (
    <div id="ml-ranker-container" className="ml-ranker-container space-y-4">
      {/* Top Model Hero Banner */}
      <div className="bg-[#0b1021] border border-cyan-500/30 rounded-xl p-4 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-lg bg-cyan-950 border border-cyan-500/40 flex items-center justify-center text-cyan-400 shadow-[0_0_15px_rgba(0,240,255,0.2)]">
              <Cpu className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold font-mono text-white">
                  Candidate Outcomes Ranker &bull; Random Forest Alpha Model
                </h2>
                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-500/40">
                  Target: 2.0x in 300s
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Trained on 2,448 labeled candidates with 1,000 estimators, max depth 6, and out-of-fold temporal validation.
              </p>
            </div>
          </div>

          {/* Quick Metrics */}
          <div className="flex items-center gap-4 text-xs font-mono">
            <div className="bg-slate-900 px-3 py-1.5 rounded border border-white/5">
              <span className="text-slate-400">Val ROC-AUC:</span>{' '}
              <strong className="text-cyan-300">{modelMeta.validation_metrics.roc_auc}</strong>
            </div>
            <div className="bg-slate-900 px-3 py-1.5 rounded border border-white/5">
              <span className="text-slate-400">Chosen Threshold:</span>{' '}
              <strong className="text-emerald-400">{modelMeta.chosen_threshold}</strong>
            </div>
            <div className="bg-slate-900 px-3 py-1.5 rounded border border-white/5">
              <span className="text-slate-400">Selected 2x Rate:</span>{' '}
              <strong className="text-emerald-400">63.64% (+49.45% pp lift)</strong>
            </div>
          </div>
        </div>
      </div>

      {/* D3 Visual PnL Forecast Area */}
      <D3PnlForecastChart
        entryMarketCapUsd={sandboxFeatures.entry_market_cap_usd}
        alphaProbability={prediction.probability}
        isSelectedAtThreshold={isSelectedAtCustomThreshold}
        convictionTier={prediction.convictionTier}
        features={sandboxFeatures}
      />

      {/* Main Grid: Interactive Sandbox + Validation Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left Column (5 Cols): Live Feature Simulator Sandbox */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-[#0b1021] border border-white/10 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-white/5 pb-2">
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-cyan-400" />
                <h3 className="font-mono font-bold text-sm text-white">Live Prediction Simulator</h3>
              </div>
              <button
                onClick={() =>
                  setSandboxFeatures({
                    entry_market_cap_usd: 120000,
                    n_buys_30s: 25,
                    n_distinct_wallets_30s: 20,
                    capital_density_sol: 2.2,
                    buy_sol_total_30s: 45.0,
                    buy_sol_median_30s: 0.08,
                    wallet_to_buy_ratio_30s: 0.9,
                    acceleration_ratio: 0.5,
                  })
                }
                className="text-[11px] text-cyan-400 hover:underline cursor-pointer"
              >
                Reset Default
              </button>
            </div>

            {/* Quick Market Presets */}
            <div className="space-y-1">
              <span className="text-[10px] text-slate-400 uppercase font-mono tracking-wider">Quick Token Scenarios:</span>
              <div className="grid grid-cols-2 gap-1.5 text-xs font-mono">
                <button
                  onClick={() => handleApplyPreset('MICRO_GEM')}
                  className="px-2 py-1 rounded bg-slate-900 border border-cyan-500/30 hover:border-cyan-400 text-cyan-300 text-left text-[11px] flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Flame className="w-3 h-3 text-amber-400 shrink-0" />
                  <span className="truncate">$48k Micro Gem</span>
                </button>
                <button
                  onClick={() => handleApplyPreset('MID_RUNNER')}
                  className="px-2 py-1 rounded bg-slate-900 border border-emerald-500/30 hover:border-emerald-400 text-emerald-300 text-left text-[11px] flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <TrendingUp className="w-3 h-3 text-emerald-400 shrink-0" />
                  <span className="truncate">$240k Organic</span>
                </button>
                <button
                  onClick={() => handleApplyPreset('WHALE_FLOW')}
                  className="px-2 py-1 rounded bg-slate-900 border border-purple-500/30 hover:border-purple-400 text-purple-300 text-left text-[11px] flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Zap className="w-3 h-3 text-purple-400 shrink-0" />
                  <span className="truncate">$95k Whale Flow</span>
                </button>
                <button
                  onClick={() => handleApplyPreset('STALLED')}
                  className="px-2 py-1 rounded bg-slate-900 border border-rose-500/30 hover:border-rose-400 text-rose-300 text-left text-[11px] flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <AlertCircle className="w-3 h-3 text-rose-400 shrink-0" />
                  <span className="truncate">$480k Exhaustion</span>
                </button>
              </div>
            </div>

            {/* Probability Output Meter */}
            <div className="bg-slate-900/90 border border-white/5 rounded-lg p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400 font-semibold">Predicted 2x Probability:</span>
                <span className="font-mono text-xl font-extrabold text-cyan-300">
                  {(prediction.probability * 100).toFixed(1)}%
                </span>
              </div>

              <div className="w-full bg-slate-800 h-3 rounded-full overflow-hidden relative">
                <div
                  className={`h-full transition-all duration-300 ${
                    isSelectedAtCustomThreshold
                      ? 'bg-gradient-to-r from-cyan-500 to-emerald-400'
                      : 'bg-slate-600'
                  }`}
                  style={{ width: `${prediction.probability * 100}%` }}
                />
                <div
                  className="absolute top-0 bottom-0 w-[2px] bg-yellow-400"
                  style={{ left: `${threshold * 100}%` }}
                  title={`Selection Threshold: ${threshold}`}
                />
              </div>

              <div className="flex items-center justify-between text-xs pt-1">
                <span className="text-slate-400">Selection State (Threshold {threshold}):</span>
                <span
                  className={`font-bold px-2 py-0.5 rounded text-[11px] ${
                    isSelectedAtCustomThreshold
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                      : 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                  }`}
                >
                  {isSelectedAtCustomThreshold ? 'PASS &bull; ADMITTED' : 'REJECT &bull; BELOW THRESHOLD'}
                </span>
              </div>
            </div>

            {/* Sliders for the 8 features */}
            <div className="space-y-2.5 text-xs">
              <div>
                <div className="flex justify-between text-slate-300 mb-0.5">
                  <span>Entry Market Cap:</span>
                  <span className="font-mono text-cyan-300">
                    ${sandboxFeatures.entry_market_cap_usd.toLocaleString()}
                  </span>
                </div>
                <input
                  type="range"
                  min="5000"
                  max="1500000"
                  step="5000"
                  value={sandboxFeatures.entry_market_cap_usd}
                  onChange={(e) =>
                    setSandboxFeatures({
                      ...sandboxFeatures,
                      entry_market_cap_usd: Number(e.target.value),
                    })
                  }
                  className="w-full accent-cyan-400"
                />
              </div>

              <div>
                <div className="flex justify-between text-slate-300 mb-0.5">
                  <span>30s Buys Count:</span>
                  <span className="font-mono text-cyan-300">{sandboxFeatures.n_buys_30s}</span>
                </div>
                <input
                  type="range"
                  min="1"
                  max="80"
                  value={sandboxFeatures.n_buys_30s}
                  onChange={(e) =>
                    setSandboxFeatures({
                      ...sandboxFeatures,
                      n_buys_30s: Number(e.target.value),
                    })
                  }
                  className="w-full accent-cyan-400"
                />
              </div>

              <div>
                <div className="flex justify-between text-slate-300 mb-0.5">
                  <span>Distinct Wallets (30s):</span>
                  <span className="font-mono text-cyan-300">
                    {sandboxFeatures.n_distinct_wallets_30s}
                  </span>
                </div>
                <input
                  type="range"
                  min="1"
                  max="70"
                  value={sandboxFeatures.n_distinct_wallets_30s}
                  onChange={(e) =>
                    setSandboxFeatures({
                      ...sandboxFeatures,
                      n_distinct_wallets_30s: Number(e.target.value),
                    })
                  }
                  className="w-full accent-cyan-400"
                />
              </div>

              <div>
                <div className="flex justify-between text-slate-300 mb-0.5">
                  <span>Capital Density (SOL):</span>
                  <span className="font-mono text-cyan-300">
                    {sandboxFeatures.capital_density_sol.toFixed(2)} SOL
                  </span>
                </div>
                <input
                  type="range"
                  min="0.1"
                  max="15.0"
                  step="0.1"
                  value={sandboxFeatures.capital_density_sol}
                  onChange={(e) =>
                    setSandboxFeatures({
                      ...sandboxFeatures,
                      capital_density_sol: Number(e.target.value),
                    })
                  }
                  className="w-full accent-cyan-400"
                />
              </div>

              <div>
                <div className="flex justify-between text-slate-300 mb-0.5">
                  <span>Buy SOL Total (30s):</span>
                  <span className="font-mono text-cyan-300">
                    {sandboxFeatures.buy_sol_total_30s.toFixed(1)} SOL
                  </span>
                </div>
                <input
                  type="range"
                  min="1.0"
                  max="350.0"
                  step="1.0"
                  value={sandboxFeatures.buy_sol_total_30s}
                  onChange={(e) =>
                    setSandboxFeatures({
                      ...sandboxFeatures,
                      buy_sol_total_30s: Number(e.target.value),
                    })
                  }
                  className="w-full accent-cyan-400"
                />
              </div>

              <div>
                <div className="flex justify-between text-slate-300 mb-0.5">
                  <span>Acceleration Ratio:</span>
                  <span className="font-mono text-cyan-300">
                    {sandboxFeatures.acceleration_ratio.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min="0.0"
                  max="5.0"
                  step="0.05"
                  value={sandboxFeatures.acceleration_ratio}
                  onChange={(e) =>
                    setSandboxFeatures({
                      ...sandboxFeatures,
                      acceleration_ratio: Number(e.target.value),
                    })
                  }
                  className="w-full accent-cyan-400"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Right Column (7 Cols): Feature Importance & Threshold Lift Table */}
        <div className="lg:col-span-7 space-y-4">
          {/* Feature Importances Chart */}
          <div className="bg-[#0b1021] border border-white/10 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-cyan-400" />
                <h3 className="font-mono font-bold text-sm text-white">
                  Empirical Feature Importances (Gini Impurity)
                </h3>
              </div>
              <span className="text-xs text-slate-400">8 Features</span>
            </div>

            <div className="h-[220px] w-full pt-1">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={featureChartData} layout="vertical" margin={{ top: 5, right: 30, left: 60, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
                  <XAxis type="number" stroke="#475569" tick={{ fill: '#94a3b8', fontSize: 10 }} unit="%" />
                  <YAxis type="category" dataKey="name" stroke="#475569" tick={{ fill: '#cbd5e1', fontSize: 10 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#070a13',
                      borderColor: 'rgba(0,240,255,0.3)',
                      borderRadius: '8px',
                      color: '#fff',
                      fontSize: '11px',
                      fontFamily: 'monospace',
                    }}
                    formatter={(val: any) => [`${val}%`, 'Importance Weight']}
                  />
                  <Bar dataKey="importance" fill="#00f0ff" radius={[0, 4, 4, 0]} isAnimationActive={false}>
                    {featureChartData.map((_, index) => (
                      <Cell
                        key={`cell-${index}`}
                        fill={index === 0 ? '#00f0ff' : index < 3 ? '#38bdf8' : '#64748b'}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Validation Threshold Table */}
          <div className="bg-[#0b1021] border border-white/10 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-mono font-bold text-sm text-white">
                  Out-of-Fold Validation Threshold Calibration
                </h3>
                <p className="text-[11px] text-slate-400">
                  Target selection rule: maximize validation 2x rate with &ge; 10 selected candidates
                </p>
              </div>

              {/* Threshold Selector Control */}
              <div className="flex items-center gap-2 text-xs font-mono">
                <span className="text-slate-400">Active Thr:</span>
                <select
                  value={threshold}
                  onChange={(e) => setThreshold(Number(e.target.value))}
                  className="bg-slate-900 border border-slate-700 text-cyan-300 font-bold rounded px-2 py-1 focus:border-cyan-400 focus:outline-none"
                >
                  {modelMeta.validation_threshold_table.map((t) => (
                    <option key={t.threshold} value={t.threshold}>
                      {t.threshold} {t.threshold === 0.6 ? '(Optimal)' : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs font-mono text-left">
                <thead className="bg-slate-900/80 text-slate-400 uppercase text-[10px] border-b border-white/10">
                  <tr>
                    <th className="py-2 px-3">Threshold</th>
                    <th className="py-2 px-3">Candidates</th>
                    <th className="py-2 px-3">Base 2x Rate</th>
                    <th className="py-2 px-3">Selected 2x Rate</th>
                    <th className="py-2 px-3">Alpha Lift</th>
                    <th className="py-2 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {modelMeta.validation_threshold_table.map((row) => {
                    const isRowOptimal = row.threshold === modelMeta.chosen_threshold;
                    const isSelected = row.threshold === threshold;

                    return (
                      <tr
                        key={row.threshold}
                        onClick={() => setThreshold(row.threshold)}
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-cyan-950/60 text-cyan-200'
                            : isRowOptimal
                            ? 'bg-slate-900/40 text-slate-200'
                            : 'hover:bg-slate-900/30 text-slate-400'
                        }`}
                      >
                        <td className="py-2 px-3 font-bold flex items-center gap-1.5">
                          {isRowOptimal && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />}
                          <span>{row.threshold.toFixed(2)}</span>
                        </td>
                        <td className="py-2 px-3">{row.selected_count}</td>
                        <td className="py-2 px-3">{row.base_2x_rate_pct.toFixed(1)}%</td>
                        <td className="py-2 px-3 font-bold text-white">
                          {row.selected_2x_rate_pct !== null ? `${row.selected_2x_rate_pct.toFixed(2)}%` : '—'}
                        </td>
                        <td
                          className={`py-2 px-3 font-bold ${
                            row.lift_percentage_points && row.lift_percentage_points > 0
                              ? 'text-emerald-400'
                              : 'text-slate-500'
                          }`}
                        >
                          {row.lift_percentage_points !== null
                            ? `+${row.lift_percentage_points.toFixed(2)}% pp`
                            : '—'}
                        </td>
                        <td className="py-2 px-3">
                          {isRowOptimal ? (
                            <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                              OPTIMAL CHOICE
                            </span>
                          ) : (
                            <span className="text-[10px] text-slate-500">Candidate</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
