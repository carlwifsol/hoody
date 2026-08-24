import React, { useState } from 'react';
import {
  Shield,
  CheckCircle,
  XCircle,
  AlertTriangle,
  Sliders,
  RotateCcw,
  Zap,
  Terminal,
} from 'lucide-react';
import { AdmissionGatesConfig } from '../types';
import { evaluateAdmissionGates } from '../utils/gateEvaluator';

interface AdmissionGatesViewProps {
  gatesConfig: AdmissionGatesConfig;
  onUpdateGatesConfig: (newConfig: AdmissionGatesConfig) => void;
}

export const AdmissionGatesView: React.FC<AdmissionGatesViewProps> = ({
  gatesConfig,
  onUpdateGatesConfig,
}) => {
  // Test bench candidate payload
  const [testPayload, setTestPayload] = useState({
    mint: 'TestToken1111111111111111111111111111111111pump',
    market_cap_usd: 45000,
    n_buys_30s: 18,
    n_distinct_wallets_30s: 14,
    capital_density_sol: 1.25,
    buy_sol_median_30s: 0.075,
    is_mayhem: false,
  });

  const gateResult = evaluateAdmissionGates(testPayload, gatesConfig);

  const resetToFactoryDefaults = () => {
    onUpdateGatesConfig({
      hard_score_floor: 0,
      min_market_cap_usd: 1000.0,
      max_market_cap_usd: 1000000.0,
      min_buys: 10,
      min_unique_wallets_30s: 5,
      min_avg_buy_size_sol: 0.05,
      min_median_buy_sol: 0.05,
      min_capital_density_sol: 0.2,
      max_whale_concentration: 35.0,
      filter_mayhem_mode: true,
      min_terminal_vol: 0.0,
      require_pump_mint: true,
    });
  };

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <div className="bg-[#0b1021] border border-white/10 rounded-xl p-4 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-emerald-950 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold font-mono text-white">
                Deterministic Admission Gates & Conviction Enforcer
              </h2>
              <p className="text-xs text-slate-400">
                Zero-tolerance hard filters executing prior to ML scoring to reject low-liquidity clones, sybil pumps, and mayhem rugs.
              </p>
            </div>
          </div>

          <button
            onClick={resetToFactoryDefaults}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Defaults</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left Col (6 Cols): Gate Configuration Controls */}
        <div className="lg:col-span-6 space-y-4">
          <div className="bg-[#0b1021] border border-white/10 rounded-xl p-4 space-y-4">
            <div className="flex items-center justify-between border-b border-white/5 pb-2">
              <h3 className="font-mono font-bold text-sm text-white flex items-center gap-2">
                <Sliders className="w-4 h-4 text-cyan-400" />
                <span>Active Hard Gate Thresholds</span>
              </h3>
              <span className="text-xs text-slate-400 font-mono">Module: signal_computer</span>
            </div>

            <div className="space-y-3 text-xs">
              {/* Mayhem Mode Filter */}
              <div className="flex items-center justify-between p-3 rounded-lg bg-slate-900/80 border border-white/5">
                <div>
                  <div className="font-bold text-white">Mayhem Mode Zero-Tolerance</div>
                  <div className="text-[11px] text-slate-400">Immediately reject any Mayhem/Pump.fun clone launch flag</div>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={gatesConfig.filter_mayhem_mode}
                    onChange={(e) =>
                      onUpdateGatesConfig({ ...gatesConfig, filter_mayhem_mode: e.target.checked })
                    }
                    className="sr-only peer"
                  />
                  <div className="w-10 h-5 bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-500"></div>
                </label>
              </div>

              {/* Minimum Buys */}
              <div className="p-3 rounded-lg bg-slate-900/80 border border-white/5 space-y-1.5">
                <div className="flex justify-between font-medium text-slate-300">
                  <span>Minimum Buys (30s Window):</span>
                  <span className="font-mono font-bold text-cyan-300">{gatesConfig.min_buys} Buys</span>
                </div>
                <input
                  type="range"
                  min="1"
                  max="30"
                  value={gatesConfig.min_buys}
                  onChange={(e) =>
                    onUpdateGatesConfig({ ...gatesConfig, min_buys: Number(e.target.value) })
                  }
                  className="w-full accent-cyan-400"
                />
              </div>

              {/* Unique Wallets */}
              <div className="p-3 rounded-lg bg-slate-900/80 border border-white/5 space-y-1.5">
                <div className="flex justify-between font-medium text-slate-300">
                  <span>Minimum Unique Wallets (30s):</span>
                  <span className="font-mono font-bold text-cyan-300">
                    {gatesConfig.min_unique_wallets_30s} Wallets
                  </span>
                </div>
                <input
                  type="range"
                  min="1"
                  max="25"
                  value={gatesConfig.min_unique_wallets_30s}
                  onChange={(e) =>
                    onUpdateGatesConfig({
                      ...gatesConfig,
                      min_unique_wallets_30s: Number(e.target.value),
                    })
                  }
                  className="w-full accent-cyan-400"
                />
              </div>

              {/* Market Cap Floor */}
              <div className="p-3 rounded-lg bg-slate-900/80 border border-white/5 space-y-1.5">
                <div className="flex justify-between font-medium text-slate-300">
                  <span>Min Market Cap Floor:</span>
                  <span className="font-mono font-bold text-cyan-300">
                    ${gatesConfig.min_market_cap_usd.toLocaleString()}
                  </span>
                </div>
                <input
                  type="range"
                  min="500"
                  max="20000"
                  step="500"
                  value={gatesConfig.min_market_cap_usd}
                  onChange={(e) =>
                    onUpdateGatesConfig({
                      ...gatesConfig,
                      min_market_cap_usd: Number(e.target.value),
                    })
                  }
                  className="w-full accent-cyan-400"
                />
              </div>

              {/* Capital Density Floor */}
              <div className="p-3 rounded-lg bg-slate-900/80 border border-white/5 space-y-1.5">
                <div className="flex justify-between font-medium text-slate-300">
                  <span>Min Capital Density (SOL):</span>
                  <span className="font-mono font-bold text-cyan-300">
                    {gatesConfig.min_capital_density_sol.toFixed(2)} SOL
                  </span>
                </div>
                <input
                  type="range"
                  min="0.05"
                  max="2.0"
                  step="0.05"
                  value={gatesConfig.min_capital_density_sol}
                  onChange={(e) =>
                    onUpdateGatesConfig({
                      ...gatesConfig,
                      min_capital_density_sol: Number(e.target.value),
                    })
                  }
                  className="w-full accent-cyan-400"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Right Col (6 Cols): Interactive Telemetry Test Bench */}
        <div className="lg:col-span-6 space-y-4">
          <div className="bg-[#0b1021] border border-white/10 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-white/5 pb-2">
              <h3 className="font-mono font-bold text-sm text-white flex items-center gap-2">
                <Terminal className="w-4 h-4 text-emerald-400" />
                <span>Live Gate Test Bench</span>
              </h3>
              <span className="text-xs text-slate-400">Simulate incoming tokens</span>
            </div>

            {/* Verdict Box */}
            <div
              className={`p-3 rounded-lg border flex items-center justify-between ${
                gateResult.passed
                  ? 'bg-emerald-950/40 border-emerald-500/50 text-emerald-300'
                  : 'bg-rose-950/40 border-rose-500/50 text-rose-300'
              }`}
            >
              <div className="flex items-center gap-2">
                {gateResult.passed ? (
                  <CheckCircle className="w-5 h-5 text-emerald-400 shrink-0" />
                ) : (
                  <XCircle className="w-5 h-5 text-rose-400 shrink-0" />
                )}
                <div>
                  <div className="font-mono font-bold text-sm">
                    {gateResult.passed ? 'GATE VERDICT: PASS' : 'GATE VERDICT: REJECTED'}
                  </div>
                  <div className="text-[11px] opacity-80">
                    {gateResult.passed
                      ? 'Telemetry cleared all deterministic hurdles & ready for ML ranker'
                      : `${gateResult.reasons.length} violation(s) intercepted`}
                  </div>
                </div>
              </div>

              <div className="font-mono font-extrabold text-lg">
                Score {gateResult.score}
              </div>
            </div>

            {/* Test Payload Sliders */}
            <div className="bg-slate-900/60 p-3 rounded-lg border border-white/5 space-y-2 text-xs">
              <div className="font-semibold text-slate-300">Adjust Incoming Token Snapshot:</div>

              <div>
                <div className="flex justify-between text-slate-400">
                  <span>Buys Count:</span>
                  <span className="font-mono text-white">{testPayload.n_buys_30s}</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="40"
                  value={testPayload.n_buys_30s}
                  onChange={(e) =>
                    setTestPayload({ ...testPayload, n_buys_30s: Number(e.target.value) })
                  }
                  className="w-full accent-emerald-400"
                />
              </div>

              <div>
                <div className="flex justify-between text-slate-400">
                  <span>Unique Wallets:</span>
                  <span className="font-mono text-white">{testPayload.n_distinct_wallets_30s}</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="35"
                  value={testPayload.n_distinct_wallets_30s}
                  onChange={(e) =>
                    setTestPayload({
                      ...testPayload,
                      n_distinct_wallets_30s: Number(e.target.value),
                    })
                  }
                  className="w-full accent-emerald-400"
                />
              </div>

              <div>
                <div className="flex justify-between text-slate-400">
                  <span>Market Cap:</span>
                  <span className="font-mono text-white">
                    ${testPayload.market_cap_usd.toLocaleString()}
                  </span>
                </div>
                <input
                  type="range"
                  min="200"
                  max="100000"
                  step="500"
                  value={testPayload.market_cap_usd}
                  onChange={(e) =>
                    setTestPayload({ ...testPayload, market_cap_usd: Number(e.target.value) })
                  }
                  className="w-full accent-emerald-400"
                />
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-slate-400">Simulate Mayhem Mode Flag:</span>
                <button
                  type="button"
                  onClick={() => setTestPayload({ ...testPayload, is_mayhem: !testPayload.is_mayhem })}
                  className={`px-2.5 py-1 rounded font-bold font-mono text-[11px] transition-colors ${
                    testPayload.is_mayhem
                      ? 'bg-rose-600 text-white'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {testPayload.is_mayhem ? 'FLAG DETECTED (TRUE)' : 'CLEAN (FALSE)'}
                </button>
              </div>
            </div>

            {/* Individual Checks Audit List */}
            <div className="space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Gate Inspection Breakdown:
              </div>
              {gateResult.checks.map((chk) => (
                <div
                  key={chk.name}
                  className="flex items-center justify-between p-2 rounded bg-slate-900/80 border border-white/5 text-xs font-mono"
                >
                  <div className="flex items-center gap-2">
                    {chk.passed ? (
                      <CheckCircle className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    ) : (
                      <XCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                    )}
                    <span className="text-slate-200">{chk.name}</span>
                  </div>
                  <span className={chk.passed ? 'text-slate-400' : 'text-rose-400 font-bold'}>
                    {chk.actual}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
