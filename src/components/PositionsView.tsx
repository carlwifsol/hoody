import React, { useState } from 'react';
import {
  TrendingUp,
  DollarSign,
  ArrowUpRight,
  ArrowDownRight,
  Shield,
  Clock,
  Layers,
  ExternalLink,
  Plus,
  Trash2,
  CheckCircle,
  AlertTriangle,
  Trophy,
  Rocket,
} from 'lucide-react';
import { Position } from '../types';
import { soundEffects } from '../services/SoundEffectService';

interface PositionsViewProps {
  positions: Position[];
  solPriceUsd: number;
  onExecuteRung: (tokenMint: string, rungIndex: number) => void;
  onClosePosition: (tokenMint: string) => void;
  onAddPosition: (newPos: Position) => void;
}

export const PositionsView: React.FC<PositionsViewProps> = ({
  positions,
  solPriceUsd,
  onExecuteRung,
  onClosePosition,
  onAddPosition,
}) => {
  const [showAddModal, setShowAddModal] = useState(false);
  const [newMint, setNewMint] = useState('');
  const [newSizeSol, setNewSizeSol] = useState(0.025);

  const totalValueSol = positions.reduce(
    (acc, p) => acc + p.position_size_sol * (1 + p.unrealized_pnl / 100),
    0
  );
  const totalCostSol = positions.reduce((acc, p) => acc + p.position_size_sol, 0);
  const totalUnrealizedPnlSol = totalValueSol - totalCostSol;

  const handleCreateMockPosition = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMint) return;

    const dummyPos: Position = {
      token_mint: newMint.endsWith('pump') ? newMint : `${newMint}pump`,
      entry_price: 0.0000012,
      total_tokens: 20833.33,
      remaining_tokens: 20833.33,
      entry_score: 900,
      highest_price_seen: 0.0000012,
      current_price: 0.0000012,
      position_size_sol: Number(newSizeSol),
      entry_timestamp: Date.now(),
      unrealized_pnl: 0.0,
      entry_telemetry: {
        mint: newMint,
        pool: 'MockPoolAddress11111111111111111111111111111',
        n_buys_30s: 24,
        n_sells_30s: 4,
        buy_sol_total_30s: 42.5,
        buy_sol_median_30s: 0.09,
        n_distinct_wallets_30s: 22,
        acceleration_ratio: 0.65,
        wallet_to_buy_ratio_30s: 0.92,
        capital_density_sol: 1.93,
        market_cap_usd: 85000,
        candidate_model_probability: 0.71,
        candidate_setup: 'CONTINUATION',
      },
      rungs: [
        { rung_index: 0, target_multiple: 2.0, size_allocation: 0.5, executed: false, execution_price: null },
        { rung_index: 1, target_multiple: 5.0, size_allocation: 0.3, executed: false, execution_price: null },
      ],
    };

    onAddPosition(dummyPos);
    setNewMint('');
    setShowAddModal(false);
  };

  const handleExecuteRung = (tokenMint: string, rungIndex: number) => {
    soundEffects.playTakeProfit();
    soundEffects.playStreakMultiplier();
    onExecuteRung(tokenMint, rungIndex);
  };

  return (
    <div className="space-y-4">
      {/* Portfolio Summary Header */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-[#0b1021] border border-white/10 rounded-xl p-4">
          <div className="text-xs uppercase font-bold text-slate-400 tracking-wider">Active Open Positions</div>
          <div className="font-mono text-2xl font-bold text-white mt-1 flex items-center justify-between">
            <span>{positions.length} Active</span>
            <button
              onClick={() => setShowAddModal(true)}
              className="px-2.5 py-1 text-xs rounded bg-cyan-600 hover:bg-cyan-500 text-white font-sans font-semibold flex items-center gap-1 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Simulate Entry</span>
            </button>
          </div>
          <div className="text-xs text-slate-500 mt-1">Footprint: {totalCostSol.toFixed(3)} SOL</div>
        </div>

        <div className="bg-[#0b1021] border border-white/10 rounded-xl p-4">
          <div className="text-xs uppercase font-bold text-slate-400 tracking-wider">Current Portfolio Equity</div>
          <div className="font-mono text-2xl font-bold text-cyan-300 mt-1">
            {totalValueSol.toFixed(4)} SOL
          </div>
          <div className="text-xs text-slate-400 mt-1">
            ${(totalValueSol * solPriceUsd).toFixed(2)} USD value
          </div>
        </div>

        <div className="bg-[#0b1021] border border-white/10 rounded-xl p-4">
          <div className="text-xs uppercase font-bold text-slate-400 tracking-wider">Total Unrealized PnL</div>
          <div
            className={`font-mono text-2xl font-bold mt-1 ${
              totalUnrealizedPnlSol >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {totalUnrealizedPnlSol >= 0 ? '+' : ''}
            {totalUnrealizedPnlSol.toFixed(4)} SOL
          </div>
          <div className="text-xs text-slate-400 mt-1">
            {((totalUnrealizedPnlSol / Math.max(0.01, totalCostSol)) * 100).toFixed(1)}% ROI on open capital
          </div>
        </div>
      </div>

      {/* Positions Cards */}
      <div className="space-y-3">
        {positions.map((pos) => {
          const pnlPct = pos.unrealized_pnl;
          const posValSol = pos.position_size_sol * (1 + pnlPct / 100);
          const currentMultiple = 1 + pnlPct / 100;

          return (
            <div
              key={pos.token_mint}
              className="bg-[#0b1021] border border-white/10 hover:border-cyan-500/40 transition-all rounded-xl p-4 shadow-lg space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-slate-900 border border-white/10 flex items-center justify-center font-mono font-extrabold text-cyan-400">
                    {pos.token_mint.slice(0, 3)}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-white text-base">
                        {pos.token_mint.slice(0, 10)}...{pos.token_mint.slice(-6)}
                      </span>
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-cyan-950 text-cyan-300 border border-cyan-800">
                        Score {pos.entry_score}
                      </span>
                      <a
                        href={pos.entry_telemetry.dexscreener_pair_url || `https://dexscreener.com/solana/${pos.token_mint}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-slate-400 hover:text-cyan-400"
                        title="Open in DexScreener"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                    <div className="text-xs text-slate-400 font-mono mt-0.5">
                      Entry: ${(pos.entry_price * 1e6).toFixed(4)} μSOL | Size: {pos.position_size_sol} SOL ({pos.total_tokens.toLocaleString()} tokens)
                    </div>
                  </div>
                </div>

                {/* Unrealized PnL */}
                <div className="flex items-center gap-4">
                  <div className="text-right">
                    <div className="text-[10px] uppercase font-bold text-slate-400">Unrealized PnL</div>
                    <div
                      className={`font-mono font-extrabold text-lg ${
                        pnlPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {pnlPct >= 0 ? '+' : ''}
                      {pnlPct.toFixed(1)}% ({currentMultiple.toFixed(2)}x)
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono">
                      Current Value: {posValSol.toFixed(4)} SOL
                    </div>
                  </div>

                  <button
                    id={`close-pos-${pos.token_mint.slice(0, 6)}`}
                    onClick={() => onClosePosition(pos.token_mint)}
                    className="px-3 py-1.5 rounded-lg bg-rose-600/20 hover:bg-rose-600/30 text-rose-300 border border-rose-500/40 text-xs font-semibold flex items-center gap-1.5 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Close / TP</span>
                  </button>
                </div>
              </div>

              {/* Take Profit Ladder Progress Bar */}
              <div className="bg-slate-900/80 p-3 rounded-lg border border-white/5 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400 font-semibold flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-cyan-400" />
                    Take Profit Ladder Execution:
                  </span>
                  <span className="font-mono text-slate-300">
                    Stop Loss Floor: <strong className="text-rose-400">-25%</strong> | Trailing D: <strong className="text-amber-400">0.4</strong>
                  </span>
                </div>

                <div className="flex flex-wrap gap-2 text-[10px] font-bold uppercase tracking-wider">
                  {currentMultiple >= 2.0 && (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/60 shadow-[0_0_14px_rgba(16,185,129,0.35)] animate-pulse">
                      <Trophy className="w-3.5 h-3.5" />
                      100% Capital Recovered - Risk Free
                    </span>
                  )}
                  {currentMultiple >= 5.0 && (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-violet-500/20 text-violet-200 border border-violet-400/70 shadow-[0_0_16px_rgba(139,92,246,0.45)] animate-pulse">
                      <Rocket className="w-3.5 h-3.5" />
                      Outlier Moonbag Unlocked 🚀
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  {pos.rungs.map((rung, idx) => {
                    const isPassed = currentMultiple >= rung.target_multiple;
                    const progressPercent = rung.executed
                      ? 100
                      : Math.min(100, Math.max(0, ((currentMultiple - 1) / (rung.target_multiple - 1)) * 100));
                    return (
                      <div
                        key={idx}
                        className={`p-3 rounded border text-xs font-mono min-h-[104px] ${
                          rung.executed
                            ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300'
                            : isPassed
                            ? 'bg-cyan-950/50 border-cyan-400 text-cyan-200 animate-pulse'
                            : 'bg-slate-950/40 border-white/5 text-slate-400'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                          {rung.executed ? (
                            <CheckCircle className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          ) : (
                            <div className="w-3.5 h-3.5 rounded-full border border-slate-600 flex items-center justify-center text-[9px]">
                              {idx + 1}
                            </div>
                          )}
                          <span>
                            Rung {idx + 1}: <strong>{rung.target_multiple}x</strong> ({(rung.size_allocation * 100).toFixed(0)}% sell)
                          </span>
                          </div>
                          <span className="text-[10px] font-bold text-slate-300">{progressPercent.toFixed(0)}%</span>
                        </div>

                        <div className="mt-2 h-3 w-full overflow-hidden rounded-full bg-slate-950 border border-white/10" role="progressbar" aria-label={`TP Rung ${idx + 1} progress`} aria-valuenow={Math.round(progressPercent)} aria-valuemin={0} aria-valuemax={100}>
                          <div
                            className={`h-full rounded-full transition-[width] duration-500 ${
                              rung.executed
                                ? 'bg-gradient-to-r from-emerald-500 via-emerald-300 to-cyan-300 shadow-[0_0_14px_rgba(52,211,153,0.8)]'
                                : isPassed
                                ? 'bg-gradient-to-r from-cyan-500 via-blue-400 to-violet-400 shadow-[0_0_14px_rgba(34,211,238,0.8)]'
                                : 'bg-gradient-to-r from-cyan-700 to-cyan-400 shadow-[0_0_10px_rgba(34,211,238,0.45)]'
                            }`}
                            style={{ width: `${progressPercent}%` }}
                          />
                        </div>

                        {!rung.executed && (
                          <button
                            onClick={() => handleExecuteRung(pos.token_mint, idx)}
                            className="mt-2 min-h-9 w-full rounded bg-cyan-600/30 hover:bg-cyan-600/50 text-cyan-300 border border-cyan-500/40 text-[10px] font-bold"
                          >
                            {isPassed ? 'Harvest Rung' : 'Execute Rung'}
                          </button>
                        )}
                        {rung.executed && <span className="text-[10px] font-bold text-emerald-400">EXECUTED</span>}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          );
        })}

        {positions.length === 0 && (
          <div className="p-8 text-center bg-[#0b1021] border border-white/10 rounded-xl space-y-2">
            <p className="text-slate-400 text-sm">No open positions in state memory.</p>
            <p className="text-xs text-slate-500">The orchestrator sniper will open new positions when telemetry passes admission gates and ML threshold &ge; 0.60.</p>
          </div>
        )}
      </div>

      {/* Add Position Simulator Modal */}
      {showAddModal && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-[#0d1428] border border-cyan-500/40 rounded-xl max-w-md w-full p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="font-mono font-bold text-white text-base">Simulate Alpha Position Entry</h3>
              <button
                onClick={() => setShowAddModal(false)}
                className="text-slate-400 hover:text-white"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleCreateMockPosition} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1">Token Mint Address:</label>
                <input
                  type="text"
                  value={newMint}
                  onChange={(e) => setNewMint(e.target.value)}
                  placeholder="e.g. 7EZZQWrFtc5UeYAn87g1oD8iiNch9FgbxwVxcXRwM4TU"
                  required
                  className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-2 text-white font-mono focus:border-cyan-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1">Position Size (SOL):</label>
                <input
                  type="number"
                  step="0.005"
                  min="0.01"
                  max="1.0"
                  value={newSizeSol}
                  onChange={(e) => setNewSizeSol(Number(e.target.value))}
                  required
                  className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-2 text-white font-mono focus:border-cyan-400 focus:outline-none"
                />
              </div>

              <div className="p-3 bg-cyan-950/40 border border-cyan-800/60 rounded text-[11px] text-cyan-300">
                Will register deterministic 900 entry score and 2.0x / 5.0x take-profit ladder into state memory.
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-3 py-1.5 rounded bg-slate-800 text-slate-300 hover:bg-slate-700 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded bg-cyan-600 hover:bg-cyan-500 text-white font-bold"
                >
                  Confirm Entry
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
