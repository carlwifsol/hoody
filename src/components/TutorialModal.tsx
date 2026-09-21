import React, { useState, useEffect } from 'react';

interface TutorialStep {
  title: string;
  tabKey: string;
  badge: string;
  icon: string;
  description: string;
  keyFeatures: string[];
  howToUse: string;
  proTip: string;
}

const ALL_TABS_TUTORIAL_STEPS: TutorialStep[] = [
  {
    title: "1. Live Cockpit (Command Center)",
    tabKey: "cockpit",
    badge: "Tab 1 of 9",
    icon: "⚡",
    description: "Your primary operational dashboard for real-time market telemetry, active positions, and high-momentum token alerts.",
    keyFeatures: [
      "Real-time Stream Telemetry: Ingests live Solana transactions from Pump.fun and Raydium with sub-20ms latency.",
      "Multi-Agent Conviction Dials: Displays real-time decision states for FibAgent Fred, GridAgent Greg, and CombinedAgent Carl.",
      "Active Watchlist & Model Signals: Live breakout charts showing ML Alpha probability scores (0.0 - 1.0) and expected lift.",
      "Risk & Drawdown Guard: Live metrics monitoring portfolio exposure (e.g. 4/5 positions) and peak-to-trough drawdowns."
    ],
    howToUse: "Keep this tab open while trading to watch the AI evaluate incoming tokens and trigger automated entries.",
    proTip: "A green 'SELECTED (REAL)' badge on a candidate indicates all 4 gates passed and ML conviction exceeded the threshold."
  },
  {
    title: "2. Agents Hub (Multi-Agent Intelligence)",
    tabKey: "agents",
    badge: "Tab 2 of 9",
    icon: "🤖",
    description: "Inspect the individual performance, win rates, historical ROI, and strategy configurations for all 5 trading agents.",
    keyFeatures: [
      "FibAgent Fred (0.618 Dip Buyer): 68.4% win rate targeting golden pocket retracements after impulse waves.",
      "GridAgent Greg (Volatility Harvester): 61.2% win rate accumulating tokens oscillating along fast EMA grid bands.",
      "ML Alpha Model (Velocity Hunter): 8-feature machine learning model predicting 2x probability within 300 seconds.",
      "WalletTracker Wally (Smart Money): Monitors alpha wallet clusters and triggers insider copy-trade entries.",
      "MicroScaler Max (Micro-Cap Scalper): Sub-$15k bonding curve specialist with a strict 90-second rapid exit ladder."
    ],
    howToUse: "Use this tab to toggle individual agents on/off and compare their 30-day cumulative ROI benchmarks.",
    proTip: "CombinedAgent Carl yields the highest win rate (78.6%) by requiring consensus across Fred, Greg, and ML Alpha."
  },
  {
    title: "3. Positions & Take-Profit Ladder",
    tabKey: "positions",
    badge: "Tab 3 of 9",
    icon: "🎯",
    description: "Manage and monitor your active token positions, Take-Profit rungs, and trailing stop floors.",
    keyFeatures: [
      "-25% Hard Stop-Loss: Automatically liquidates the position if market structure breaks down.",
      "TP Rung 1 (+100% / 2.0x): Automatically sells 50% of the token to return 100% of your initial SOL capital.",
      "TP Rung 2 (+400% / 5.0x): Automatically sells an additional 30% of original tokens to lock in massive profit.",
      "20% Outlier Moonbag: The remaining 20% stays open with an adaptive trailing stop (15-20%) to capture 10x-50x+ runs.",
      "One-Tap Emergency Actions: Manually market close, trim 50%, or tighten trailing stops with a single click."
    ],
    howToUse: "Check this tab to verify which positions have breached TP1 and are currently running on 100% house profit.",
    proTip: "Once TP1 triggers, your downside risk is literally 0.00 SOL—the remaining position cannot lose initial capital."
  },
  {
    title: "4. Admission Gates Matrix",
    tabKey: "gates",
    badge: "Tab 4 of 9",
    icon: "🛡️",
    description: "The deterministic gatekeeper filtering out low-volume traps, wash trading, and developer honeypots.",
    keyFeatures: [
      "Min 22 Buys in 30 Seconds: Confirms authentic transaction velocity.",
      "Min 8 Unique Wallets: Ensures decentralization and filters out single-wallet wash trading.",
      "Min 1.2 SOL Capital Density: Ensures substantial capital inflow per participant.",
      "Market Cap Bounds ($1k - $50k): Focuses strictly on early expansion phases before bonding curve graduation.",
      "Anti-Mayhem Filter: Rejects tokens with disabled mint authority, active freeze authority, or top-holder concentration >25%."
    ],
    howToUse: "Review this tab to see why rejected tokens failed and adjust gate parameters to tighten or loosen intake.",
    proTip: "Strict admission gates are your first line of defense; over 85% of risky tokens are rejected right here."
  },
  {
    title: "5. ML Alpha Model (RF-8Feat)",
    tabKey: "ml_ranker",
    badge: "Tab 5 of 9",
    icon: "🧠",
    description: "Deep dive into the 8-feature Random Forest machine learning classifier that predicts 2x breakout probability.",
    keyFeatures: [
      "8 Key Features: Analyzes market cap, buy counts, wallet dispersion, capital density, SOL volume, and acceleration.",
      "Calibrated Threshold (0.65): Lifts baseline population win rate from 14.19% to 66.67% in validation.",
      "Feature Importance Weights: View which metrics drive the AI's highest-conviction signals.",
      "Out-of-Fold Validation Curves: Real statistical proof verifying precision across probability thresholds."
    ],
    howToUse: "Examine how the AI calculates conviction scores before authorizing Carl to open a position.",
    proTip: "Higher threshold settings (>=0.65) trade less frequently but maintain significantly higher win rates."
  },
  {
    title: "6. Strategy Backtest Suite",
    tabKey: "backtest",
    badge: "Tab 6 of 9",
    icon: "📊",
    description: "Backtest trading algorithms against thousands of historical Solana token launches and market cycles.",
    keyFeatures: [
      "Historical Candidate Replay: Replays 4,600+ labeled candidate windows with realistic latency and slippage.",
      "Parameter Optimization: Test different Stop-Loss floors (-15% vs -25%) and Take-Profit rungs (2x vs 3x).",
      "Monte Carlo Drawdown Analysis: Simulates 1,000 randomized execution runs to stress-test worst-case drawdowns."
    ],
    howToUse: "Run a backtest before adjusting live trading parameters to verify mathematical profitability.",
    proTip: "Always ensure your backtest includes realistic latency (250ms) and priority fees (0.002 SOL)."
  },
  {
    title: "7. AI Quant Copilot",
    tabKey: "ai_copilot",
    badge: "Tab 7 of 9",
    icon: "💬",
    description: "Your natural-language AI assistant built directly into the trading cockpit for live analysis and strategy tuning.",
    keyFeatures: [
      "Strategy Auditing: Ask the Copilot to evaluate recent win rates, identify losing patterns, or optimize parameters.",
      "Live Telemetry Queries: Inquire about current wallet balances, open positions, or specific token metrics.",
      "Code Refactoring: Request code adjustments for any agent module directly through conversational prompts."
    ],
    howToUse: "Type questions like 'Why did my last trade exit?' or 'What is my current win rate across Fred's pullbacks?'",
    proTip: "The Copilot is directly grounded in your live portfolio ledger and Python engine state."
  },
  {
    title: "8. Search Intel & On-Chain Grounding",
    tabKey: "search_grounding",
    badge: "Tab 8 of 9",
    icon: "🔍",
    description: "Investigate developer history, on-chain transaction trees, social links, and DEX aggregator trends.",
    keyFeatures: [
      "Deployer Wallet Profiler: Checks if the token creator has a history of successful projects or previous rugs.",
      "Raydium Migration Tracker: Monitors bonding curve completion percentage in real-time.",
      "DexScreener & Birdeye Integration: Verifies paid banner boosts, community ads, and Telegram/Twitter links."
    ],
    howToUse: "Paste any Solana mint address into the search bar to run an instant 360-degree forensic check.",
    proTip: "Tokens with active DexScreener paid boosts and Raydium graduation are prime Outlier Moonbag candidates."
  },
  {
    title: "9. Milestone Roadmap & Autonomous Progress",
    tabKey: "milestones",
    badge: "Tab 9 of 9",
    icon: "🗺️",
    description: "Track your bot's system-level development milestones, state persistence, and calibration progress.",
    keyFeatures: [
      "Phase 1: Persistent Portfolio State (Completed - State restored across restarts).",
      "Phase 2: Candidate Universe Collection (Completed - 4,600+ labeled samples collected).",
      "Phase 3: Alpha Entry Model Calibration (Completed - RF-8Feat model trained).",
      "Phase 4: Selection Quality Validation (Active - Live shadow trading and out-of-fold verification)."
    ],
    howToUse: "Review this tab to ensure all backend subsystems are operating at production readiness.",
    proTip: "Each milestone represents a verified engineering prerequisite before enabling full-scale live execution."
  }
];

export interface TutorialModalProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigateTab?: (tabKey: string) => void;
}

export const TutorialModal: React.FC<TutorialModalProps> = ({ isOpen, onClose, onNavigateTab }) => {
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const [showPrompt, setShowPrompt] = useState(true);

  useEffect(() => {
    const completed = localStorage.getItem('hoody_tutorial_completed');
    if (completed === 'true') {
      setShowPrompt(false);
    }
  }, []);

  if (!isOpen) return null;

  const handleStartTour = () => {
    localStorage.setItem('hoody_tutorial_choice', 'started');
    setShowPrompt(false);
    setCurrentStepIndex(0);
    if (onNavigateTab) {
      onNavigateTab(ALL_TABS_TUTORIAL_STEPS[0].tabKey);
    }
  };

  const handleSkip = () => {
    localStorage.setItem('hoody_tutorial_choice', 'skipped');
    localStorage.setItem('hoody_tutorial_completed', 'true');
    onClose();
  };

  const handleNext = () => {
    if (currentStepIndex < ALL_TABS_TUTORIAL_STEPS.length - 1) {
      const nextIdx = currentStepIndex + 1;
      setCurrentStepIndex(nextIdx);
      if (onNavigateTab) {
        onNavigateTab(ALL_TABS_TUTORIAL_STEPS[nextIdx].tabKey);
      }
    } else {
      localStorage.setItem('hoody_tutorial_choice', 'completed');
      localStorage.setItem('hoody_tutorial_completed', 'true');
      onClose();
    }
  };

  const handlePrev = () => {
    if (currentStepIndex > 0) {
      const prevIdx = currentStepIndex - 1;
      setCurrentStepIndex(prevIdx);
      if (onNavigateTab) {
        onNavigateTab(ALL_TABS_TUTORIAL_STEPS[prevIdx].tabKey);
      }
    }
  };

  const currentStep = ALL_TABS_TUTORIAL_STEPS[currentStepIndex];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fade-in font-mono">
      <div className="relative w-full max-w-2xl bg-[#0a0f1d] border border-cyan-500/30 rounded-2xl shadow-[0_0_50px_rgba(0,240,255,0.15)] overflow-hidden text-slate-100">
        
        {/* Top Glowing Header Accent */}
        <div className="h-1.5 w-full bg-gradient-to-r from-cyan-500 via-emerald-400 to-indigo-500" />

        {/* Initial Choice Screen */}
        {showPrompt ? (
          <div className="p-6 md:p-8 space-y-6 text-center">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-3xl shadow-[0_0_20px_rgba(0,240,255,0.2)]">
              ⚡
            </div>

            <div className="space-y-2">
              <span className="px-3 py-1 text-xs font-semibold uppercase tracking-wider text-cyan-400 bg-cyan-950/60 border border-cyan-800/60 rounded-full">
                Interactive Cockpit Guide
              </span>
              <h2 className="text-2xl md:text-3xl font-bold text-white font-sans tracking-tight">
                Master the HOODY Cockpit
              </h2>
              <p className="text-sm md:text-base text-slate-300 max-w-md mx-auto">
                Explore all 9 tabs of your trading engine—from live multi-agent decision dials to automated Take-Profit ladders and risk guards.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-4 max-w-md mx-auto">
              <button
                onClick={handleStartTour}
                className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 hover:from-cyan-400 hover:to-emerald-400 text-black font-bold text-sm transition-all shadow-[0_0_20px_rgba(0,240,255,0.3)] active:scale-[0.98]"
              >
                Start 9-Tab Tour ➔
              </button>
              <button
                onClick={handleSkip}
                className="w-full py-3 px-4 rounded-xl bg-slate-900/80 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white font-medium text-sm transition-all active:scale-[0.98]"
              >
                Skip / Explore on My Own
              </button>
            </div>
          </div>
        ) : (
          /* Step-by-Step Guided Tour Screen */
          <div className="p-6 md:p-8 space-y-6">
            
            {/* Header: Badge + Step Indicator + Close */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="px-3 py-0.5 text-xs font-semibold uppercase tracking-wider text-cyan-400 bg-cyan-950/60 border border-cyan-800/60 rounded-full">
                  {currentStep.badge}
                </span>
                <span className="text-xs text-slate-400">
                  {currentStepIndex + 1} of {ALL_TABS_TUTORIAL_STEPS.length}
                </span>
              </div>
              <button
                onClick={handleSkip}
                className="text-xs text-slate-400 hover:text-white transition-colors"
              >
                Exit Tour ✕
              </button>
            </div>

            {/* Step Title & Icon */}
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-2xl shrink-0">
                {currentStep.icon}
              </div>
              <div>
                <h3 className="text-xl md:text-2xl font-bold text-white font-sans">
                  {currentStep.title}
                </h3>
                <p className="text-sm text-slate-300 mt-1">
                  {currentStep.description}
                </p>
              </div>
            </div>

            {/* Key Features List */}
            <div className="p-4 rounded-xl bg-[#070b16] border border-slate-800 space-y-2.5 max-h-56 overflow-y-auto custom-scrollbar">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">Core Capabilities:</div>
              {currentStep.keyFeatures.map((feat, idx) => (
                <div key={idx} className="flex items-start gap-2 text-xs md:text-sm text-slate-300">
                  <span className="text-cyan-400 font-bold mt-0.5">▸</span>
                  <span>{feat}</span>
                </div>
              ))}
            </div>

            {/* How to Use & Pro Tip */}
            <div className="space-y-2">
              <div className="p-3 rounded-lg bg-cyan-950/30 border border-cyan-800/40 text-xs text-cyan-200">
                <strong>How to Use:</strong> {currentStep.howToUse}
              </div>
              <div className="p-3 rounded-lg bg-emerald-950/30 border border-emerald-800/40 flex items-center gap-2 text-xs text-emerald-300">
                <span>💡</span>
                <span><strong>Pro Tip:</strong> {currentStep.proTip}</span>
              </div>
            </div>

            {/* Footer Navigation Bar */}
            <div className="flex items-center justify-between pt-2 border-t border-slate-800/80">
              
              {/* Progress Indicator Dots */}
              <div className="flex items-center gap-1">
                {ALL_TABS_TUTORIAL_STEPS.map((_, idx) => (
                  <div
                    key={idx}
                    className={`h-1.5 rounded-full transition-all duration-300 ${
                      idx === currentStepIndex
                        ? 'w-5 bg-cyan-400'
                        : idx < currentStepIndex
                        ? 'w-1.5 bg-emerald-500/60'
                        : 'w-1.5 bg-slate-700'
                    }`}
                  />
                ))}
              </div>

              {/* Navigation Buttons */}
              <div className="flex items-center gap-2">
                {currentStepIndex > 0 && (
                  <button
                    onClick={handlePrev}
                    className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-300 transition-all active:scale-[0.98]"
                  >
                    ← Back
                  </button>
                )}
                <button
                  onClick={handleNext}
                  className="px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-black text-xs font-bold transition-all shadow-[0_0_15px_rgba(0,240,255,0.3)] active:scale-[0.98]"
                >
                  {currentStepIndex === ALL_TABS_TUTORIAL_STEPS.length - 1 ? "Finish Tour ✓" : "Next Tab →"}
                </button>
              </div>
            </div>

          </div>
        )}

      </div>
    </div>
  );
};

export default TutorialModal;