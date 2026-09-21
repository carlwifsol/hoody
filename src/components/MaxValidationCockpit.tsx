import { Activity, ExternalLink, Radio, Target } from 'lucide-react';
import type { PortfolioState, Position, PythonBridgeStatus } from '../types';

interface MaxValidationCockpitProps {
  positions: Position[];
  portfolio: PortfolioState;
  bridgeStatus: PythonBridgeStatus;
  strategyReview: Record<string, any> | null;
}

const formatMint = (mint: string) =>
  mint.length > 12 ? `${mint.slice(0, 6)}...${mint.slice(-4)}` : mint;

export function MaxValidationCockpit({
  positions,
  portfolio,
  bridgeStatus,
  strategyReview,
}: MaxValidationCockpitProps) {
  return (
    <div className="mx-auto w-full max-w-6xl space-y-5">
      <section className="rounded-2xl border border-violet-400/30 bg-gradient-to-br from-violet-950/30 to-slate-950 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.22em] text-violet-300">Shadow validation</p>
            <h2 className="mt-1 text-2xl font-black text-white">MicroScaler Max</h2>
            <p className="mt-2 max-w-2xl text-sm text-slate-400">
              Ranks new Pump.fun launches by completed first-minute SOL buy volume and paper-enters up to three unique mints per cycle.
            </p>
          </div>
          <div className={`rounded-full border px-3 py-1.5 text-xs font-bold ${bridgeStatus.connected ? 'border-emerald-400/40 bg-emerald-400/10 text-emerald-300' : 'border-rose-400/40 bg-rose-400/10 text-rose-300'}`}>
            <Radio className="mr-1.5 inline h-3.5 w-3.5" />
            {bridgeStatus.connected ? 'LIVE TELEMETRY CONNECTED' : 'TELEMETRY RECONNECTING'}
          </div>
        </div>
      </section>

      <section className="grid gap-3 sm:grid-cols-3">
        <Metric label="Open paper positions" value={String(positions.length)} icon={<Target className="h-4 w-4" />} />
        <Metric label="Closed paper trades" value={String(portfolio.closed_trade_count)} icon={<Activity className="h-4 w-4" />} />
        <Metric label="Realized paper PnL" value={`${portfolio.realized_pnl_sol >= 0 ? '+' : ''}${portfolio.realized_pnl_sol.toFixed(4)} SOL`} icon={<Activity className="h-4 w-4" />} />
      </section>

      <section className="rounded-2xl border border-white/10 bg-slate-950/70 p-5">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-violet-300">Max autonomous review</p>
        {strategyReview ? (
          <>
            <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm">
              <span className="text-slate-400">Policy <strong className="text-slate-100">{strategyReview.policy_version}</strong></span>
              <span className="text-slate-400">Allocation <strong className="text-slate-100">{Number(strategyReview.allocation_sol).toFixed(2)} SOL</strong></span>
              <span className="text-slate-400">Post-change closes <strong className="text-slate-100">{strategyReview.post_change_closed_trades}/{strategyReview.post_change_minimum_closed_trades}</strong></span>
            </div>
            <p className="mt-3 text-sm text-slate-300">{strategyReview.comparison_message}</p>
            {strategyReview.latest_review && <p className="mt-2 text-xs text-slate-500">{strategyReview.latest_review.rationale}</p>}
          </>
        ) : (
          <p className="mt-3 text-sm text-slate-500">Waiting for Max’s first evidence-gated review telemetry.</p>
        )}
      </section>

      <section className="rounded-2xl border border-white/10 bg-slate-950/70">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div>
            <h3 className="font-bold text-white">Active paper trades</h3>
            <p className="text-xs text-slate-500">Positions appear here immediately after a completed first-minute ranking cycle.</p>
          </div>
          <span className="text-xs font-mono text-violet-300">{positions.length} ACTIVE</span>
        </div>
        {positions.length === 0 ? (
          <div className="px-5 py-12 text-center text-sm text-slate-500">
            Waiting for Max’s next completed first-minute volume ranking.
          </div>
        ) : (
          <div className="divide-y divide-white/10">
            {positions.map((position) => {
              const entry = Number(position.entry_price) || 0;
              const current = Number(position.current_price) || entry;
              const multiple = entry > 0 ? current / entry : 1;
              const pnl = Number(position.unrealized_pnl) || 0;
              return (
                <article key={position.position_id ?? position.token_mint} className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
                  <div>
                    <a className="inline-flex items-center gap-1.5 font-mono font-bold text-violet-300 hover:text-violet-200" href={`https://dexscreener.com/solana/${position.token_mint}`} target="_blank" rel="noreferrer">
                      {formatMint(position.token_mint)} <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                    <p className="mt-1 text-xs text-slate-500">Entry {entry.toExponential(4)} SOL · {position.position_size_sol.toFixed(3)} SOL paper allocation</p>
                  </div>
                  <div className="flex items-center gap-5 text-right">
                    <div><p className="text-[10px] uppercase text-slate-500">Multiple</p><p className={multiple >= 1 ? 'font-bold text-emerald-300' : 'font-bold text-rose-300'}>{multiple.toFixed(3)}x</p></div>
                    <div><p className="text-[10px] uppercase text-slate-500">Unrealized</p><p className={pnl >= 0 ? 'font-bold text-emerald-300' : 'font-bold text-rose-300'}>{pnl >= 0 ? '+' : ''}{pnl.toFixed(2)}%</p></div>
                    <span className="rounded-full border border-violet-400/30 bg-violet-400/10 px-2.5 py-1 text-xs font-bold text-violet-200">{position.status ?? 'OPEN'}</span>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

function Metric({ label, value, icon }: { label: string; value: string; icon: React.ReactNode }) {
  return <div className="rounded-xl border border-white/10 bg-slate-950/70 p-4"><div className="flex items-center gap-2 text-xs uppercase tracking-wider text-slate-500">{icon}{label}</div><p className="mt-2 font-mono text-xl font-black text-slate-100">{value}</p></div>;
}
