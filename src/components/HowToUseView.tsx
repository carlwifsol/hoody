import React, { useState } from 'react';

export const HowToUseView: React.FC = () => {
  const [activeSection, setActiveSection] = useState<'quickstart' | 'agents' | 'gates' | 'execution' | 'security' | 'troubleshooting'>('quickstart');

  return (
    <div className="space-y-6 font-mono max-w-7xl mx-auto p-4 md:p-6 text-slate-100 animate-fade-in">
      
      {/* Top Banner */}
      <div className="p-6 rounded-2xl bg-gradient-to-r from-[#0d1424] via-[#09101d] to-[#0d1424] border border-cyan-500/30 shadow-[0_0_30px_rgba(0,240,255,0.1)]">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-cyan-400 bg-cyan-950/60 border border-cyan-800/60 rounded-full">
                Documentation & Operations Manual
              </span>
              <span className="text-xs text-slate-400">v1.0 Sentinel</span>
            </div>
            <h1 className="text-2xl md:text-3xl font-extrabold text-white font-sans tracking-tight">
              HOODY Cockpit User Guide
            </h1>
            <p className="text-xs md:text-sm text-slate-300 max-w-2xl">
              A comprehensive operational manual explaining multi-agent consensus, deterministic admission gates, automated Take-Profit ladders, and non-custodial wallet security.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                localStorage.removeItem('hoody_tutorial_completed');
                window.location.reload();
              }}
              className="px-4 py-2 text-xs font-bold rounded-xl bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/40 text-cyan-300 transition-all flex items-center gap-2 active:scale-95"
            >
              <span>⚡</span>
              <span>Replay Interactive Tour</span>
            </button>
          </div>
        </div>
      </div>

      {/* Section Navigation Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2 border-b border-slate-800 text-xs font-semibold custom-scrollbar">
        {[
          { id: 'quickstart', label: '1. Quickstart Guide', icon: '🚀' },
          { id: 'agents', label: '2. The 5 Trading Agents', icon: '🤖' },
          { id: 'gates', label: '3. Admission Gates', icon: '🛡️' },
          { id: 'execution', label: '4. TP Ladder & Moonbags', icon: '🎯' },
          { id: 'security', label: '5. Non-Custodial Security', icon: '🔒' },
          { id: 'troubleshooting', label: '6. Troubleshooting & FAQs', icon: '⚙️' },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveSection(tab.id as any)}
            className={`px-4 py-2.5 rounded-xl transition-all whitespace-nowrap flex items-center gap-2 shrink-0 ${
              activeSection === tab.id
                ? 'bg-cyan-500 text-black font-bold shadow-[0_0_15px_rgba(0,240,255,0.3)]'
                : 'bg-[#0d1424] hover:bg-slate-800/80 text-slate-300 border border-slate-800'
            }`}
          >
            <span>{tab.icon}</span>
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {/* Section 1: Quickstart Guide */}
      {activeSection === 'quickstart' && (
        <div className="space-y-6 animate-fade-in">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            
            <div className="p-5 rounded-xl bg-[#0a0f1d] border border-slate-800 space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-white font-sans">
                <span className="text-cyan-400">01.</span> Shadow Mode (Paper Trading)
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                By default, HOODY operates in <strong>Shadow Mode</strong>. The engine connects to the real-time Solana mainnet stream, ingests live token blocks, and evaluates math against live prices with simulated SOL. This allows you to observe win rates, agent signals, and Take-Profit triggers with zero financial risk.
              </p>
              <div className="p-3 rounded-lg bg-cyan-950/20 border border-cyan-800/40 text-xs text-cyan-200">
                💡 <strong>Best Practice:</strong> Observe the system in Shadow Mode for 24–48 hours to confirm agent synergy before enabling live order execution.
              </div>
            </div>

            <div className="p-5 rounded-xl bg-[#0a0f1d] border border-slate-800 space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-white font-sans">
                <span className="text-cyan-400">02.</span> Live Mode (On-Chain Execution)
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                When enabled, the engine builds and signs real Solana transactions using <code>solders</code> and <code>solana-py</code>, broadcasting orders directly through your high-speed RPC node or Jito MEV bundles with dynamic priority fees.
              </p>
              <div className="p-3 rounded-lg bg-amber-950/20 border border-amber-800/40 text-xs text-amber-200">
                ⚠️ <strong>Risk Control:</strong> Live mode strictly respects the conservative trade sizing rule (e.g. 0.025 - 0.25 SOL per trade) and enforces the hard -25% stop-loss floor.
              </div>
            </div>

          </div>

          <div className="p-5 rounded-xl bg-[#0a0f1d] border border-slate-800 space-y-4">
            <h3 className="text-sm font-bold text-white font-sans uppercase tracking-wider">
              3-Step Daily Trading Workflow
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <div className="p-4 rounded-lg bg-[#070b16] border border-slate-800/80 space-y-1.5">
                <div className="font-bold text-cyan-400">Step 1: Check Stream Health</div>
                <p className="text-slate-300">Ensure the top header shows a green <strong>Bot Bridge: ONLINE</strong> status and socket latency under 50ms.</p>
              </div>
              <div className="p-4 rounded-lg bg-[#070b16] border border-slate-800/80 space-y-1.5">
                <div className="font-bold text-emerald-400">Step 2: Watch Active Dials</div>
                <p className="text-slate-300">Watch the Live Cockpit as tokens qualify through the 30-second window and trigger agent consensus votes.</p>
              </div>
              <div className="p-4 rounded-lg bg-[#070b16] border border-slate-800/80 space-y-1.5">
                <div className="font-bold text-indigo-400">Step 3: Monitor TP Ladders</div>
                <p className="text-slate-300">Track active positions as they hit TP1 (+100%), recoup initial capital, and let the 20% moonbag run.</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Section 2: The 5 Trading Agents */}
      {activeSection === 'agents' && (
        <div className="space-y-4 animate-fade-in">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            
            <div className="p-5 rounded-xl bg-[#0a0f1d] border border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-base font-bold text-white">FibAgent Fred</span>
                <span className="px-2 py-0.5 text-[10px] font-bold text-cyan-400 bg-cyan-950 border border-cyan-800 rounded">PULLBACK</span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                <strong>Strategy:</strong> Golden Pocket Retracement Buyer.<br/>
                Fred waits for high-velocity tokens to complete their initial breakout impulse and pulls back to the mathematical <strong>0.50 – 0.68 Fibonacci zone</strong>.
              </p>
              <div className="text-[11px] text-slate-400 space-y-1 border-t border-slate-800/60 pt-2">
                <div>• Lookback Window: 180 seconds</div>
                <div>• Min Activity: &gt;= 8 buys in 30s</div>
                <div>• Historical Win Rate: 68.4% (+42.8% ROI)</div>
              </div>
            </div>

            <div className="p-5 rounded-xl bg-[#0a0f1d] border border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-base font-bold text-emerald-400 bg-emerald-950 border border-emerald-800 rounded">GRID CHOP</span>
                <span className="text-base font-bold text-white">GridAgent Greg</span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                <strong>Strategy:</strong> Moving Average Volatility Harvester.<br/>
                Greg identifies tokens consolidating above the fast Exponential Moving Average (EMA) with balanced two-sided liquidity chop.
              </p>
              <div className="text-[11px] text-slate-400 space-y-1 border-t border-slate-800/60 pt-2">
                <div>• Grid Tiers: Tier 2-3 (1.00x – 1.25x EMA)</div>
                <div>• Min Activity: &gt;= 12 buys in 30s</div>
                <div>• Historical Win Rate: 61.2% (+28.5% ROI)</div>
              </div>
            </div>

            <div className="p-5 rounded-xl bg-[#0a0f1d] border border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-base font-bold text-indigo-400 bg-indigo-950 border border-indigo-800 rounded">RF-8FEAT AI</span>
                <span className="text-base font-bold text-white">ML Alpha Model</span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                <strong>Strategy:</strong> Non-Linear Machine Learning Classifier.<br/>
                Evaluates 8 simultaneous features (market cap, unique wallets, density, acceleration) to predict 2x breakout probability.
              </p>
              <div className="text-[11px] text-slate-400 space-y-1 border-t border-slate-800/60 pt-2">
                <div>• Threshold Floor: &gt;= 0.65 probability</div>
                <div>• Target: 2x within 300 seconds</div>
                <div>• Validation Accuracy: 66.67% (+52.5 pp lift)</div>
              </div>
            </div>

            <div className="p-5 rounded-xl bg-[#0a0f1d] border border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-base font-bold text-amber-400 bg-amber-950 border border-amber-800 rounded">SMART MONEY</span>
                <span className="text-base font-bold text-white">WalletTracker Wally</span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                <strong>Strategy:</strong> Insider & Alpha Wallet Clustering.<br/>
                Monitors on-chain transactions against an in-memory database of top snipers and alerts when 2+ alpha wallets buy together.
              </p>
              <div className="text-[11px] text-slate-400 space-y-1 border-t border-slate-800/60 pt-2">
                <div>• Cluster Window: 15 seconds</div>
                <div>• Matching Latency: &lt; 1ms hash lookup</div>
                <div>• Action: High-conviction standalone copy</div>
              </div>
            </div>

            <div className="p-5 rounded-xl bg-[#0a0f1d] border border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-base font-bold text-purple-400 bg-purple-950 border border-purple-800 rounded">MICRO SCALPER</span>
                <span className="text-base font-bold text-white">MicroScaler Max</span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                <strong>Strategy:</strong> Sub-$15k Early Bonding Curve Burst.<br/>
                Catches early token creation spikes ($3k–$15k MC) with rapid buy bursts and exits on a strict 90-second mechanical timer.
              </p>
              <div className="text-[11px] text-slate-400 space-y-1 border-t border-slate-800/60 pt-2">
                <div>• Ceiling: &lt;= $15,000 Market Cap</div>
                <div>• Time-To-Live: 90s hard exit cutoff</div>
                <div>• Ladder: 2x (50%), 4x (30%), 20% moonbag</div>
              </div>
            </div>

            <div className="p-5 rounded-xl bg-[#0a0f1d] border border-cyan-500/40 space-y-3 shadow-[0_0_20px_rgba(0,240,255,0.1)]">
              <div className="flex items-center justify-between">
                <span className="text-base font-bold text-cyan-300">CombinedAgent Carl</span>
                <span className="px-2 py-0.5 text-[10px] font-bold text-black bg-cyan-400 rounded">CONSENSUS</span>
              </div>
              <p className="text-xs text-slate-200 leading-relaxed">
                <strong>Strategy:</strong> Multi-Agent Consensus Master.<br/>
                Orchestrates signals from Fred, Greg, ML Alpha, Wally, and Max. Triggers the highest-conviction trades when consensus &gt;= 0.65.
              </p>
              <div className="text-[11px] text-cyan-300 space-y-1 border-t border-cyan-800/60 pt-2">
                <div>• Weighted Ensemble: Fred + Greg + ML Alpha</div>
                <div>• Historical Win Rate: 78.6% (+89.2% ROI)</div>
                <div>• Auto-Allocation: Dynamic sub-portfolio sizing</div>
              </div>
            </div>

          </div>
        </div>
      )}

      {/* Section 3: Admission Gates */}
      {activeSection === 'gates' && (
        <div className="p-6 rounded-xl bg-[#0a0f1d] border border-slate-800 space-y-5 animate-fade-in">
          <div className="space-y-1">
            <h3 className="text-lg font-bold text-white font-sans">
              The 4-Gate Deterministic Admission Matrix
            </h3>
            <p className="text-xs text-slate-300">
              Why do we enforce strict admission gates before agents evaluate a token? Because over 85% of newly created Solana tokens suffer from wash-trading, developer rugs, or immediate liquidity death.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
            <div className="p-4 rounded-xl bg-[#070b16] border border-slate-800 space-y-2">
              <div className="text-cyan-400 font-bold text-sm">Gate 1: Buy Velocity</div>
              <div className="text-slate-200 font-semibold">&gt;= 22 Buys in 30s</div>
              <p className="text-slate-400">Verifies rapid on-chain buyer momentum and active interest from the market.</p>
            </div>

            <div className="p-4 rounded-xl bg-[#070b16] border border-slate-800 space-y-2">
              <div className="text-emerald-400 font-bold text-sm">Gate 2: Dispersion</div>
              <div className="text-slate-200 font-semibold">&gt;= 8 Unique Wallets</div>
              <p className="text-slate-400">Ensures trades come from independent signers, filtering out single-dev wash trading.</p>
            </div>

            <div className="p-4 rounded-xl bg-[#070b16] border border-slate-800 space-y-2">
              <div className="text-indigo-400 font-bold text-sm">Gate 3: Capital Density</div>
              <div className="text-slate-200 font-semibold">&gt;= 1.2 SOL / Wallet</div>
              <p className="text-slate-400">Measures genuine SOL commitment, rejecting micro-dust transactions and spam.</p>
            </div>

            <div className="p-4 rounded-xl bg-[#070b16] border border-slate-800 space-y-2">
              <div className="text-amber-400 font-bold text-sm">Gate 4: MC Bounds</div>
              <div className="text-slate-200 font-semibold">$1k to $50k MC</div>
              <p className="text-slate-400">Targets the sweet spot of the curve where doubling requires minimal net SOL inflow.</p>
            </div>
          </div>
        </div>
      )}

      {/* Section 4: Take-Profit Ladder & Outlier Moonbags */}
      {activeSection === 'execution' && (
        <div className="p-6 rounded-xl bg-[#0a0f1d] border border-slate-800 space-y-5 animate-fade-in">
          <div className="space-y-1">
            <h3 className="text-lg font-bold text-white font-sans">
              The Mechanical Take-Profit Scaling Ladder
            </h3>
            <p className="text-xs text-slate-300">
              The golden rule of quantitative memecoin trading is eliminating downside risk early while retaining upside exposure to massive outlier runs.
            </p>
          </div>

          <div className="space-y-3">
            <div className="p-4 rounded-xl bg-emerald-950/20 border border-emerald-800/40 flex items-start gap-3.5">
              <div className="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold text-sm shrink-0">1</div>
              <div className="space-y-1 text-xs">
                <div className="font-bold text-white text-sm">TP Rung 1: +100% (2.0x Multiple) ➔ Sells 50% Allocation</div>
                <p className="text-slate-300">
                  When the price doubles, selling 50% of your tokens returns 100% of your initial SOL capital. <strong>Your trade is now 100% risk-free.</strong> You cannot lose money on this position even if the token later drops to zero.
                </p>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-cyan-950/20 border border-cyan-800/40 flex items-start gap-3.5">
              <div className="w-8 h-8 rounded-lg bg-cyan-500/20 text-cyan-400 flex items-center justify-center font-bold text-sm shrink-0">2</div>
              <div className="space-y-1 text-xs">
                <div className="font-bold text-white text-sm">TP Rung 2: +400% (5.0x Multiple) ➔ Sells 30% Allocation</div>
                <p className="text-slate-300">
                  Locks in pure net profit (yielding 1.5x your initial trade size in pure gains) while leaving a remaining runner.
                </p>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-purple-950/20 border border-purple-800/40 flex items-start gap-3.5">
              <div className="w-8 h-8 rounded-lg bg-purple-500/20 text-purple-400 flex items-center justify-center font-bold text-sm shrink-0">3</div>
              <div className="space-y-1 text-xs">
                <div className="font-bold text-white text-sm">Outlier Moonbag (Remaining 20%) ➔ Infinite Upside</div>
                <p className="text-slate-300">
                  The remaining 20% has no fixed upper price target. It is protected by an adaptive trailing stop (15% below peak for standard tokens, 20% for tokens that graduate to Raydium) to ride 10x–50x+ breakout runs.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Section 5: Non-Custodial Wallet Security */}
      {activeSection === 'security' && (
        <div className="p-6 rounded-xl bg-[#0a0f1d] border border-slate-800 space-y-5 animate-fade-in">
          <div className="space-y-1">
            <h3 className="text-lg font-bold text-white font-sans flex items-center gap-2">
              <span className="text-emerald-400">🔒</span> 100% Non-Custodial & Private Wallet Architecture
            </h3>
            <p className="text-xs text-slate-300">
              How user security and cryptographic isolation work across the HOODY platform:
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            
            <div className="p-4 rounded-xl bg-[#070b16] border border-slate-800 space-y-2.5">
              <div className="font-bold text-cyan-400 text-sm">Zero Server-Side Key Storage</div>
              <p className="text-slate-300 leading-relaxed">
                Your private keys and sensitive credentials are <strong>never stored on central servers, databases, or frontend JavaScript bundles</strong>. The dashboard operates on zero-knowledge cryptographic principles.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-[#070b16] border border-slate-800 space-y-2.5">
              <div className="font-bold text-emerald-400 text-sm">Unique Isolated Session Wallets</div>
              <p className="text-slate-300 leading-relaxed">
                When a new user connects or creates a session, an isolated cryptographic keypair is generated directly inside their client browser. Private keys are encrypted locally using AES-GCM-256 and never transmitted across the network.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-[#070b16] border border-slate-800 space-y-2.5">
              <div className="font-bold text-indigo-400 text-sm">Standard Wallet Adapters Supported</div>
              <p className="text-slate-300 leading-relaxed">
                Users can connect existing standard Solana wallets (Phantom, Solflare, Backpack) via client-side adapters. All transactions require explicit client-side authorization before broadcast.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-[#070b16] border border-slate-800 space-y-2.5">
              <div className="font-bold text-amber-400 text-sm">Shadow Mode Default</div>
              <p className="text-slate-300 leading-relaxed">
                All strategy exploration, ML Alpha scoring, and simulated trades occur in Shadow Mode by default, allowing users to learn the platform without connecting or risking real SOL.
              </p>
            </div>

          </div>
        </div>
      )}

      {/* Section 6: Troubleshooting & FAQs */}
      {activeSection === 'troubleshooting' && (
        <div className="p-6 rounded-xl bg-[#0a0f1d] border border-slate-800 space-y-4 animate-fade-in text-xs">
          <h3 className="text-base font-bold text-white font-sans">
            Frequently Asked Questions & Diagnostics
          </h3>

          <div className="space-y-3">
            <details className="p-3.5 rounded-lg bg-[#070b16] border border-slate-800 cursor-pointer">
              <summary className="font-bold text-slate-200">Why does the Bot Bridge show 'DISCONNECTED'?</summary>
              <p className="text-slate-400 mt-2 leading-relaxed">
                Ensure <code>python main_bot.py</code> is actively running in your terminal on port 8765. The Web Cockpit automatically reconnects with exponential backoff once the Python process starts.
              </p>
            </details>

            <details className="p-3.5 rounded-lg bg-[#070b16] border border-slate-800 cursor-pointer">
              <summary className="font-bold text-slate-200">Why was a token rejected by the Admission Gates?</summary>
              <p className="text-slate-400 mt-2 leading-relaxed">
                Check the <strong>Admission Gates</strong> tab. The token likely had fewer than 22 buys, fewer than 8 unique wallets, or capital density below 1.2 SOL in the rolling 30-second observation window.
              </p>
            </details>

            <details className="p-3.5 rounded-lg bg-[#070b16] border border-slate-800 cursor-pointer">
              <summary className="font-bold text-slate-200">How is latency and slippage accounted for?</summary>
              <p className="text-slate-400 mt-2 leading-relaxed">
                The execution engine simulates a 250ms confirmation delay, applies 1.5% - 2.5% slippage on fills, and deducts 0.002 SOL priority fees per transaction so net PnL matches real market conditions.
              </p>
            </details>
          </div>
        </div>
      )}

    </div>
  );
};

export default HowToUseView;