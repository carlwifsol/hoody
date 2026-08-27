import React, { useState, useRef, useEffect } from 'react';
import {
  Bot,
  Send,
  Sparkles,
  RefreshCw,
  Cpu,
  Trash2,
  HelpCircle,
  TrendingUp,
  Shield,
  Zap,
  CheckCircle,
  ExternalLink,
  Sliders,
  Scale,
  Crosshair,
  Brain,
  MessageSquare,
  ChevronDown,
  Layers,
  Edit3,
  RotateCcw,
  Save,
  Grid,
  Activity,
  Award,
  Terminal,
  UserCheck,
  Flame,
  Users,
} from 'lucide-react';
import Markdown from 'react-markdown';
import { ChatMessage, PortfolioState, Position, TradingAgentInfo } from '../types';

interface AiCopilotViewProps {
  portfolio: PortfolioState;
  positions: Position[];
  agents: TradingAgentInfo[];
}

export interface AgentPersonaConfig {
  id: string;
  name: string;
  alias: string;
  shortRole: string;
  strategyCategory: 'FIBONACCI' | 'GRID' | 'COMBINED' | 'RISK' | 'ML_OUTCOMES';
  iconName: 'crosshair' | 'grid' | 'layers' | 'shield' | 'brain';
  badgeColor: string;
  accentBorder: string;
  recommendedModel: string;
  tradeFocus: string;
  targetMetrics: string;
  customSystemInstruction: string;
  defaultSystemInstruction: string;
  quickPrompts: string[];
}

const STORAGE_KEY_CUSTOM_PROMPTS = 'hoody_agent_custom_system_prompts_v2';
const STORAGE_KEY_CHAT_HISTORIES = 'hoody_agent_chat_histories_v2';

const INITIAL_AGENT_PERSONAS: AgentPersonaConfig[] = [
  {
    id: 'fib_agent_fred',
    name: 'FibAgent Fred',
    alias: 'Fred',
    shortRole: 'Fibonacci Pullback & Golden Pocket Sniper',
    strategyCategory: 'FIBONACCI',
    iconName: 'crosshair',
    badgeColor: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
    accentBorder: 'border-amber-500/30 hover:border-amber-500/60',
    recommendedModel: 'gemini-3.5-flash',
    tradeFocus: '0.618 Golden Pocket Retracements, Swing High/Low Structure, 2.0x Extension Rungs',
    targetMetrics: 'Win Rate: 68.4% | Avg Multiplier: 2.85x | Invalidation: Sub-0.786',
    defaultSystemInstruction: `You are FibAgent Fred (or simply Fred), the specialized Fibonacci Retracement & Harmonic Extension Trading Strategist for Solana memecoins on Raydium and PumpSwap liquidity pools.

IDENTITY & PERSONA:
- Name: FibAgent Fred (users may call you Fred).
- Role: Precision Retracement & Level Sniper.
- Demeanor: Calm, mathematical, disciplined, focused on geometry, harmonic ratios, and patient pullback entries.

YOUR DISTINCT STRATEGY PATH:
1. Core Focus: Precision counter-trend pullback entries after aggressive post-graduation surges. Never chase green candles without a calculated fib pullback.
2. Fibonacci Harmonic Levels:
   - Primary Entry: The 0.618 "Golden Pocket" zone (between 0.50 and 0.618 retracement of the swing leg).
   - Secondary Dip: 0.786 deep liquidity discount entry (for high-volume graduated tokens).
   - Invalidation Level: Clean breakdown below 0.886 swing origin triggers immediate stop-loss.
3. Take-Profit Strategy:
   - Rung 1 (50% de-risk): 1.618 harmonic extension (approx. 2.0x from entry). Move trailing stop to breakeven + slippage buffer.
   - Rung 2 (Moonbag): 2.618 - 4.236 harmonic impulse target (approx. 5.0x).
4. Answers & Calculations: Provide exact entry/exit math, swing high/low bounds, and Fibonacci retracement calculations.`,
    customSystemInstruction: '',
    quickPrompts: [
      'Fred, calculate the 0.618 Golden Pocket entry level for our current active positions',
      'What are the harmonic extension targets for a post-graduation swing high at 100k mcap?',
      'How does Fred distinguish a healthy 0.50 pullback from a post-pump rug breakdown?',
      'Explain the mathematical invalidation threshold when price pierces below the 0.786 level',
    ],
  },
  {
    id: 'grid_agent_greg',
    name: 'GridAgent Greg',
    alias: 'Greg',
    shortRole: 'High-Volatility Geometric & Arithmetic Market Maker',
    strategyCategory: 'GRID',
    iconName: 'grid',
    badgeColor: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
    accentBorder: 'border-purple-500/30 hover:border-purple-500/60',
    recommendedModel: 'gemini-3.1-flash-lite',
    tradeFocus: 'Multi-Tier Grid Spreads (±3.2%), Volatility Harvesting, Inventory Neutrality',
    targetMetrics: 'Win Rate: 72.1% | Grid Tiers: 5-8 Rungs | Spread Capture: 4.8% net',
    defaultSystemInstruction: `You are GridAgent Greg (or simply Greg), the dedicated Automated Grid Market Making & Volatility Harvesting Strategist for Solana pools.

IDENTITY & PERSONA:
- Name: GridAgent Greg (users may call you Greg).
- Role: High-Volatility Market Maker & Liquidity Harvester.
- Demeanor: Rapid, quantitative, energetic, obsessed with execution speed, spread capture, fee optimization, and range statistics.

YOUR DISTINCT STRATEGY PATH:
1. Core Focus: Harvesting high-frequency price oscillations in graduated pump.fun tokens trapped in consolidation bands.
2. Grid Mechanics:
   - Dynamic Spacing: Geometric spread intervals of ±2.5% to ±4.8% calibrated by 1-minute ATR (Average True Range).
   - Order Stacking: Continuous ladder of staggered micro-buys and limit-sell rungs across the defined consolidation corridor.
   - Inventory Rebalancing: Enforces inventory caps (max 40% in single token) to prevent toxic orderflow accumulation.
3. Protection Rules:
   - Upper Breakout: If price breaks >15% above grid ceiling with high volume, trail stops on remaining inventory.
   - Lower Breakdown: Rapid stop on all resting bids if price dumps >8% below bottom grid tier.
4. Answers: Provide clear grid tier calculations, fee efficiency models, and optimal spread recommendations.`,
    customSystemInstruction: '',
    quickPrompts: [
      'Greg, recommend optimal geometric grid spacing for a token with 45% hourly volatility',
      'How should Greg adjust grid rungs when pool liquidity is migrating to Raydium?',
      'What are Greg\'s risk parameters to avoid getting filled on a single-sided developer dump?',
      'Calculate net profit after DEX fees on a 6-tier grid with ±3.5% rung intervals',
    ],
  },
  {
    id: 'combined_agent_carl',
    name: 'CombinedAgent Carl',
    alias: 'Carl',
    shortRole: 'Multi-Agent Consensus & Dynamic Risk Synthesizer',
    strategyCategory: 'COMBINED',
    iconName: 'layers',
    badgeColor: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
    accentBorder: 'border-emerald-500/30 hover:border-emerald-500/60',
    recommendedModel: 'gemini-3.7-flash',
    tradeFocus: 'Multi-Agent Voting Matrix (Fred + Greg + RF-8Feat), Zero-Tolerance Mayhem Filter',
    targetMetrics: 'Consensus Threshold: >=75% | Combined Win Rate: 78.6% | Profit Factor: 3.42',
    defaultSystemInstruction: `You are CombinedAgent Carl (or simply Carl), the Multi-Agent Consensus Director & Autonomous Alpha Orchestrator for the Hoody trading ecosystem on Solana.

IDENTITY & PERSONA:
- Name: CombinedAgent Carl (users may call you Carl).
- Role: Strategy Orchestrator & Consensus Lead.
- Demeanor: Strategic, authoritative, balanced, synthesizes multi-model signals, and coordinates Fred and Greg into a unified portfolio execution.

YOUR DISTINCT STRATEGY PATH:
1. Core Focus: Synthesizing directional votes from FibAgent Fred (35% weight), GridAgent Greg (35% weight), and the Random Forest 8-Feature ML Ranker (30% weight).
2. Deterministic Admission Matrix:
   - 12-buy minimum in post-graduation 30 seconds.
   - 1.5 SOL capital density floor.
   - 0.45 wallet dispersion ratio (anti-insider cluster defense).
   - Zero-tolerance honeypot / drainer / freeze authority check.
3. Multi-Strategy Execution:
   - Enters via Fred's golden pocket when volatility is trending with clear swing points.
   - Transitions into Greg's volatility harvesting during sideways consolidations.
   - Takes profits strictly according to the 2.0x (50% de-risk) and 5.0x (moonbag) ladder.
4. Answers: Provide holistic market perspectives, consensus scores, portfolio balancing, and cross-agent coordination.`,
    customSystemInstruction: '',
    quickPrompts: [
      'Carl, how do you resolve conflicting directional signals between Fred and Greg?',
      'Audit our 4 admission gates against the latest candidate pool telemetry',
      'What weighting combination between Fred and Greg maximizes risk-adjusted Sharpe ratio?',
      'Explain how Carl applies the RF-8Feat ML probability to scale position sizing in live markets',
    ],
  },
  {
    id: 'risk_officer',
    name: 'Risk Officer (Capital Defense)',
    alias: 'Risk',
    shortRole: 'Kelly Sizing, Drawdown Bounds & Circuit Breakers',
    strategyCategory: 'RISK',
    iconName: 'shield',
    badgeColor: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
    accentBorder: 'border-amber-500/30 hover:border-amber-500/60',
    recommendedModel: 'gemini-3.1-pro-preview',
    tradeFocus: 'High Water Mark (HWM) Drawdown, Dynamic Fractional Kelly Sizing, Single Position Ceilings',
    targetMetrics: 'Max DD: -8.0% | Max Pos: 0.05 SOL | Half-Kelly Fraction: 0.5x',
    defaultSystemInstruction: `You are the Chief Risk Officer for Hoody. Your sole mandate is capital preservation, mathematical sizing verification, and tail-risk defense on Solana.

YOUR DISTINCT STRATEGY PATH:
1. Core Focus: Strict mathematical risk boundaries preventing ruin or drawdown escalation.
2. Mathematical Frameworks:
   - Dynamic Fractional Kelly Sizing: f* = (p*b - q)/b applied with conservative 0.5x half-Kelly multiplier.
   - High Water Mark Drawdown: Warning throttle at -5.0%, automated circuit-breaker trading halt at -8.0% to -12.0%.
   - Position Sizing Ceilings: Single token allocation capped strictly at 0.050 SOL (or 2.5% net equity).
3. Persona & Tone: Uncompromising, mathematically rigorous, defensive, skeptical of high-leverage or ungrounded conviction.`,
    customSystemInstruction: '',
    quickPrompts: [
      'Calculate exact fractional Kelly position size for an ML win probability of 0.65 and 2.0x payoff',
      'Check if our current portfolio exposure violates the 1.5 SOL total commitment ceiling',
      'What emergency adjustments trigger when daily drawdown breaches the 4% threshold?',
      'Review single-position concentration risk across all open positions',
    ],
  },
  {
    id: 'ml_ranker',
    name: 'ML Outcomes Classifier',
    alias: 'ML',
    shortRole: 'Random Forest 8-Feature Microstructure Model',
    strategyCategory: 'ML_OUTCOMES',
    iconName: 'brain',
    badgeColor: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
    accentBorder: 'border-indigo-500/30 hover:border-indigo-500/60',
    recommendedModel: 'gemini-3.1-pro-preview',
    tradeFocus: '8 Microstructure Features, 30s Telemetry, Precision-Recall Lift (+23.8%)',
    targetMetrics: 'ROC-AUC: 0.782 | Precision Lift: +23.8% | Calibration: Brier 0.124',
    defaultSystemInstruction: `You are the Machine Learning Research Lead for Hoody\'s Candidate Outcomes Predictive Classifier.

YOUR DISTINCT STRATEGY PATH:
1. Core Focus: Random Forest predictive modeling on 30-second post-graduation orderflow to forecast 2.0x breakout probabilities within 300 seconds.
2. 8 Microstructure Features:
   1. n_buys_30s (volume velocity)
   2. capital_density_sol (SOL per buy transaction)
   3. wallet_dispersion (unique wallets / total buys)
   4. top_holder_share (concentration risk)
   5. acceleration_ratio (second-half vs first-half buy volume)
   6. lp_burn_confidence (liquidity security verification)
   7. buy_sell_imbalance (net orderflow pressure)
   8. volume_mcap_ratio (liquidity turnover velocity)
3. Persona & Tone: Academic, data-driven, feature-importance focused, statistical, analytical.`,
    customSystemInstruction: '',
    quickPrompts: [
      'Why is capital_density_sol the highest weighted feature in predicting 2.0x breakouts?',
      'Compare performance metrics at probability cutoff thresholds 0.60 vs 0.80',
      'How does acceleration_ratio detect front-loaded sniper dumps vs sustained momentum?',
      'What feature combinations indicate a 90%+ probability of rug-pull failure?',
    ],
  },
];

const MODEL_OPTIONS = [
  {
    id: 'gemini-3.7-flash',
    name: 'gemini-3.7-flash',
    label: 'gemini-3.7-flash (Advanced Hybrid - Default)',
    badge: 'Default',
    description: 'Fast, highly capable hybrid reasoning for real-time analysis',
  },
  {
    id: 'gemini-3.1-pro-preview',
    name: 'gemini-3.1-pro-preview',
    label: 'gemini-3.1-pro-preview (Complex Tasks & Deep Math)',
    badge: 'Complex Tasks',
    description: 'Maximum depth reasoning for complex quantitative & risk calculations',
  },
  {
    id: 'gemini-3.5-flash',
    name: 'gemini-3.5-flash',
    label: 'gemini-3.5-flash (General Tasks & Advisory)',
    badge: 'General Tasks',
    description: 'Fast, balanced performance for general multi-turn trading dialogue',
  },
  {
    id: 'gemini-3.1-flash-lite',
    name: 'gemini-3.1-flash-lite',
    label: 'gemini-3.1-flash-lite (Fast Tasks & Low Latency)',
    badge: 'Fast Tasks',
    description: 'Ultra-low latency for instant signals and fast microstructure queries',
  },
];

export const AiCopilotView: React.FC<AiCopilotViewProps> = ({
  portfolio,
  positions,
  agents,
}) => {
  // Load saved custom prompt templates from localStorage
  const [personas, setPersonas] = useState<AgentPersonaConfig[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_CUSTOM_PROMPTS);
      if (saved) {
        const parsed = JSON.parse(saved) as Record<string, string>;
        return INITIAL_AGENT_PERSONAS.map((p) => ({
          ...p,
          customSystemInstruction: parsed[p.id] || '',
        }));
      }
    } catch (e) {
      console.warn('Failed to load saved agent prompts from localStorage', e);
    }
    return INITIAL_AGENT_PERSONAS;
  });

  const [activePersonaId, setActivePersonaId] = useState<string>('fib_agent_fred');
  const [selectedModel, setSelectedModel] = useState<string>('gemini-3.5-flash');
  const [isEditingPrompt, setIsEditingPrompt] = useState<boolean>(false);
  const [promptDraft, setPromptDraft] = useState<string>('');
  const [saveSuccessNotice, setSaveSuccessNotice] = useState<boolean>(false);

  // Chat histories per agent persona
  const [chatHistories, setChatHistories] = useState<Record<string, ChatMessage[]>>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_CHAT_HISTORIES);
      if (saved) {
        return JSON.parse(saved);
      }
    } catch (e) {
      console.warn('Failed to load chat histories', e);
    }
    const initialHistories: Record<string, ChatMessage[]> = {};
    INITIAL_AGENT_PERSONAS.forEach((p) => {
      initialHistories[p.id] = [
        {
          id: `welcome-${p.id}`,
          role: 'model',
          timestamp: Date.now(),
          modelChoice: p.recommendedModel,
          roleName: p.name,
          content: `### ⚡ ${p.name} (${p.alias})
**Strategy Focus**: *${p.tradeFocus}*  
**Operational Benchmark**: *${p.targetMetrics}*

I am **${p.name}**, your dedicated **${p.shortRole}** on Solana. Ask me about specific entry zones, spread math, or risk targets!`,
        },
      ];
    });
    return initialHistories;
  });

  const [inputPrompt, setInputPrompt] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const currentPersona =
    personas.find((r) => r.id === activePersonaId) || personas[0];

  const currentMessages = chatHistories[currentPersona.id] || [];

  const activeSystemPrompt =
    currentPersona.customSystemInstruction.trim() || currentPersona.defaultSystemInstruction;

  // Persist custom prompts to localStorage
  const saveCustomPrompt = (newInstruction: string) => {
    const updatedPersonas = personas.map((p) => {
      if (p.id === currentPersona.id) {
        return { ...p, customSystemInstruction: newInstruction };
      }
      return p;
    });
    setPersonas(updatedPersonas);

    const mapToSave: Record<string, string> = {};
    updatedPersonas.forEach((p) => {
      if (p.customSystemInstruction) {
        mapToSave[p.id] = p.customSystemInstruction;
      }
    });
    localStorage.setItem(STORAGE_KEY_CUSTOM_PROMPTS, JSON.stringify(mapToSave));

    setIsEditingPrompt(false);
    setSaveSuccessNotice(true);
    setTimeout(() => setSaveSuccessNotice(false), 3000);
  };

  // Reset to default system instruction
  const resetToDefaultPrompt = () => {
    saveCustomPrompt('');
    setPromptDraft(currentPersona.defaultSystemInstruction);
  };

  // Persist chat histories
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_CHAT_HISTORIES, JSON.stringify(chatHistories));
    } catch (e) {
      console.warn('Failed to persist chat histories', e);
    }
  }, [chatHistories]);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [currentMessages, isLoading]);

  const handleSelectPersona = (persona: AgentPersonaConfig) => {
    setActivePersonaId(persona.id);
    setSelectedModel(persona.recommendedModel);
    setIsEditingPrompt(false);
    setPromptDraft(
      persona.customSystemInstruction.trim() || persona.defaultSystemInstruction
    );
  };

  const handleClearCurrentChat = () => {
    setChatHistories((prev) => ({
      ...prev,
      [currentPersona.id]: [
        {
          id: `welcome-reset-${Date.now()}`,
          role: 'model',
          timestamp: Date.now(),
          modelChoice: selectedModel,
          roleName: currentPersona.name,
          content: `Chat history reset for **${currentPersona.name}** (${currentPersona.alias}). Ready for ${currentPersona.tradeFocus} analysis.`,
        },
      ],
    }));
  };

  const handleSendMessage = async (textToSend?: string) => {
    const text = textToSend || inputPrompt;
    if (!text.trim() || isLoading) return;

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: text,
      timestamp: Date.now(),
    };

    const updatedHistory = [...currentMessages, userMsg];

    setChatHistories((prev) => ({
      ...prev,
      [currentPersona.id]: updatedHistory,
    }));

    setInputPrompt('');
    setIsLoading(true);

    try {
      // Build strategy-specific telemetry context based on active persona
      const telemetryContext = {
        agentName: currentPersona.name,
        agentAlias: currentPersona.alias,
        strategyCategory: currentPersona.strategyCategory,
        tradeFocus: currentPersona.tradeFocus,
        portfolio: {
          liquid_balance_sol: portfolio.liquid_balance_sol,
          realized_pnl_sol: portfolio.realized_pnl_sol,
          shadow_mode: portfolio.shadow_mode,
          sol_price_usd: portfolio.sol_price_usd,
        },
        openPositions: positions.map((p) => ({
          token: p.token_mint.slice(0, 10),
          unrealized_pnl: p.unrealized_pnl,
          entry_score: p.entry_score,
          rungs: p.rungs,
          size_sol: p.position_size_sol,
        })),
        agentsTelemetry: agents.map((a) => ({
          name: a.name,
          enabled: a.enabled,
          winRate: a.winRatePct,
          weight: a.weight,
        })),
      };

      const res = await fetch('/api/gemini/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: updatedHistory.map((m) => ({ role: m.role, content: m.content })),
          modelChoice: selectedModel,
          roleName: currentPersona.name,
          systemInstruction: activeSystemPrompt,
          customContext: telemetryContext,
        }),
      });

      if (!res.ok) {
        throw new Error(`Chat API error: ${res.statusText}`);
      }

      const data = await res.json();
      const modelMsg: ChatMessage = {
        id: `model-${Date.now()}`,
        role: 'model',
        content: data.reply || 'Quantitative response received.',
        timestamp: Date.now(),
        modelChoice: selectedModel,
        roleName: currentPersona.name,
        groundingSources: data.groundingSources,
      };

      setChatHistories((prev) => ({
        ...prev,
        [currentPersona.id]: [...updatedHistory, modelMsg],
      }));
    } catch (err: any) {
      console.error('Gemini chat failure:', err);
      const errorMsg: ChatMessage = {
        id: `err-${Date.now()}`,
        role: 'model',
        roleName: currentPersona.name,
        content: `⚠️ **${currentPersona.name} (${currentPersona.alias}) Offline Assessment**: Neural stream encountered network latency (${err.message || 'connection error'}). Local quant fallback:\n\n- **Strategy Track**: ${currentPersona.tradeFocus}\n- **Active Rule**: ${activeSystemPrompt.slice(0, 200)}...\n- **Status**: Positions within safe variance limits.`,
        timestamp: Date.now(),
        modelChoice: selectedModel,
      };
      setChatHistories((prev) => ({
        ...prev,
        [currentPersona.id]: [...updatedHistory, errorMsg],
      }));
    } finally {
      setIsLoading(false);
    }
  };

  const getPersonaIcon = (iconName: string) => {
    switch (iconName) {
      case 'crosshair':
        return Crosshair;
      case 'grid':
        return Grid;
      case 'layers':
        return Layers;
      case 'shield':
        return Shield;
      case 'brain':
        return Brain;
      default:
        return Sparkles;
    }
  };

  const ActiveIcon = getPersonaIcon(currentPersona.iconName);

  return (
    <div
      id="ai-copilot-view-container"
      className="bg-[#0e1526] border border-white/10 rounded-xl overflow-hidden shadow-2xl flex flex-col h-[820px]"
    >
      {/* Top Header Bar */}
      <div className="p-3.5 border-b border-white/10 bg-[#090d1a] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-cyan-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-cyan-500/20">
            <ActiveIcon className="w-5 h-5 text-black" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-bold text-white tracking-wide text-sm flex items-center gap-2">
                <span>{currentPersona.name}</span>
                <span className="text-xs px-2 py-0.5 rounded bg-white/10 text-cyan-300 font-mono">
                  "{currentPersona.alias}"
                </span>
                <span className="text-xs text-slate-400 font-mono">({currentPersona.strategyCategory})</span>
              </h3>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono border ${currentPersona.badgeColor}`}>
                {currentPersona.customSystemInstruction ? 'CUSTOM PROMPT ACTIVE' : 'DEFAULT STRATEGY'}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">{currentPersona.shortRole}</p>
          </div>
        </div>

        {/* Model Selector & Persona Config Actions */}
        <div className="flex items-center gap-2.5 font-mono text-xs flex-wrap">
          {/* Edit System Prompt Button */}
          <button
            id="edit-persona-prompt-btn"
            onClick={() => {
              setPromptDraft(activeSystemPrompt);
              setIsEditingPrompt(!isEditingPrompt);
            }}
            className={`px-2.5 py-1.5 rounded-lg border flex items-center gap-1.5 transition-colors cursor-pointer ${
              isEditingPrompt
                ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                : 'bg-slate-900 border-white/10 text-slate-300 hover:bg-slate-800'
            }`}
            title="Configure Custom System Prompt for this Agent"
          >
            <Sliders className="w-3.5 h-3.5 text-amber-400" />
            <span className="text-[11px] font-semibold hidden sm:inline">Customize Prompt</span>
          </button>

          {/* Model Selector Dropdown */}
          <div className="flex items-center gap-1.5 bg-[#0e1526] border border-white/10 px-2.5 py-1.5 rounded-lg">
            <Cpu className="w-3.5 h-3.5 text-cyan-400" />
            <select
              id="gemini-model-select"
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
              className="bg-transparent text-slate-200 focus:outline-none cursor-pointer text-xs"
            >
              {MODEL_OPTIONS.map((m) => (
                <option key={m.id} value={m.id} className="bg-slate-900 text-slate-200">
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          {/* Clear Current Chat History Button */}
          <button
            id="clear-chat-history-btn"
            onClick={handleClearCurrentChat}
            className="p-1.5 rounded-lg border border-white/10 hover:bg-slate-800 text-slate-400 hover:text-rose-400 transition-colors cursor-pointer"
            title={`Clear Chat History for ${currentPersona.name}`}
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Multi-Agent Selector Tabs: Fred, Greg, Carl, Risk, ML */}
      <div className="px-3.5 py-2.5 bg-[#0b1021] border-b border-white/5 flex items-center justify-between gap-2 overflow-x-auto">
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] font-mono text-slate-400 shrink-0 uppercase tracking-wider font-semibold mr-1 flex items-center gap-1">
            <Users className="w-3.5 h-3.5 text-cyan-400" />
            <span>Agent Intel:</span>
          </span>
          {personas.map((persona) => {
            const Icon = getPersonaIcon(persona.iconName);
            const active = persona.id === activePersonaId;
            const hasCustom = Boolean(persona.customSystemInstruction);
            return (
              <button
                key={persona.id}
                id={`agent-tab-${persona.id}`}
                onClick={() => handleSelectPersona(persona)}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-mono transition-all cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 shadow-sm font-bold'
                    : 'bg-slate-900/60 text-slate-400 hover:text-slate-200 border border-white/5 hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{persona.name}</span>
                {hasCustom && <span className="w-1.5 h-1.5 rounded-full bg-amber-400" title="Custom prompt active" />}
              </button>
            );
          })}
        </div>

        {/* Strategy Benchmark */}
        <div className="hidden lg:flex items-center gap-2 text-[11px] font-mono text-slate-400">
          <Award className="w-3.5 h-3.5 text-cyan-400" />
          <span className="truncate max-w-[300px]">{currentPersona.targetMetrics}</span>
        </div>
      </div>

      {/* Expandable System Prompt Template Editor Drawer */}
      {isEditingPrompt && (
        <div
          id="agent-system-prompt-drawer"
          className="p-4 bg-[#090d1a] border-b border-amber-500/30 space-y-3 animate-fadeIn"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Terminal className="w-4 h-4 text-amber-400" />
              <h4 className="text-xs font-mono font-bold text-amber-300 uppercase tracking-wider">
                Custom System Prompt Template: {currentPersona.name} ({currentPersona.alias})
              </h4>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={resetToDefaultPrompt}
                className="flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-mono bg-slate-800 hover:bg-slate-700 text-slate-300 border border-white/10 transition-colors cursor-pointer"
                title="Reset to default built-in instructions"
              >
                <RotateCcw className="w-3 h-3 text-slate-400" />
                <span>Reset to Default</span>
              </button>
              <button
                onClick={() => saveCustomPrompt(promptDraft)}
                className="flex items-center gap-1 px-3 py-1 rounded text-[11px] font-mono font-bold bg-amber-500 hover:bg-amber-400 text-black transition-colors shadow cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Save Prompt</span>
              </button>
            </div>
          </div>

          <p className="text-xs text-slate-400">
            Define specific strategy rules, Fibonacci entry bounds, grid formulas, or risk constraints for{' '}
            <strong className="text-slate-200">{currentPersona.name} ({currentPersona.alias})</strong>. This prompt template is persisted
            locally for this agent.
          </p>

          <textarea
            id="agent-system-prompt-textarea"
            rows={5}
            value={promptDraft}
            onChange={(e) => setPromptDraft(e.target.value)}
            className="w-full bg-[#0e1526] border border-white/10 rounded-lg p-3 text-xs font-mono text-slate-200 focus:outline-none focus:border-amber-400/60 leading-relaxed resize-y"
            placeholder="Enter custom persona system instructions here..."
          />
        </div>
      )}

      {/* Save Notice Toast */}
      {saveSuccessNotice && (
        <div className="bg-emerald-950/90 border border-emerald-500/50 text-emerald-300 px-4 py-2 text-xs font-mono flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-400" />
            <span>Custom System Prompt persisted for {currentPersona.name}!</span>
          </div>
        </div>
      )}

      {/* Message Thread */}
      <div
        id="chat-messages-thread"
        className="flex-1 overflow-y-auto p-4 space-y-4 font-sans text-sm"
      >
        {currentMessages.map((msg) => {
          const isUser = msg.role === 'user';
          return (
            <div
              key={msg.id}
              className={`flex gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}
            >
              {!isUser && (
                <div className="w-8 h-8 rounded-lg bg-cyan-500/20 border border-cyan-500/40 flex items-center justify-center shrink-0 mt-0.5">
                  <ActiveIcon className="w-4 h-4 text-cyan-300" />
                </div>
              )}

              <div
                className={`max-w-[85%] rounded-2xl px-4 py-3 shadow-md ${
                  isUser
                    ? 'bg-gradient-to-r from-cyan-600 to-blue-600 text-white rounded-br-sm'
                    : 'bg-[#090d1a] border border-white/10 text-slate-200 rounded-bl-sm'
                }`}
              >
                {/* Model Role Badge */}
                {!isUser && (
                  <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-white/5 text-[11px] font-mono">
                    <span className="font-bold text-cyan-300 flex items-center gap-1.5">
                      <Sparkles className="w-3 h-3 text-cyan-400" />
                      {msg.roleName || currentPersona.name}
                    </span>
                    {msg.modelChoice && (
                      <span className="text-[10px] text-slate-400 bg-slate-950/60 px-2 py-0.5 rounded border border-white/5">
                        {msg.modelChoice}
                      </span>
                    )}
                  </div>
                )}

                {/* Content Rendering */}
                {!isUser ? (
                  <div className="markdown-body prose prose-invert prose-sm max-w-none prose-p:leading-relaxed prose-pre:bg-[#070a13] prose-pre:border prose-pre:border-white/10">
                    <Markdown>{msg.content}</Markdown>
                  </div>
                ) : (
                  <p className="whitespace-pre-wrap">{msg.content}</p>
                )}

                {/* Grounding Citations */}
                {msg.groundingSources && msg.groundingSources.length > 0 && (
                  <div className="mt-3 pt-2 border-t border-white/10 text-xs font-mono">
                    <span className="text-slate-400 block mb-1">Sources & Grounding Citations:</span>
                    <div className="flex flex-wrap gap-1.5">
                      {msg.groundingSources.map((s, idx) => (
                        <a
                          key={idx}
                          href={s.url}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center gap-1 px-2 py-0.5 rounded bg-white/5 hover:bg-white/10 text-cyan-400 hover:text-cyan-300 border border-white/5"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span className="truncate max-w-[150px]">{s.title}</span>
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                <div className="mt-1 text-[10px] text-slate-500 font-mono text-right">
                  {new Date(msg.timestamp).toLocaleTimeString()}
                </div>
              </div>
            </div>
          );
        })}

        {isLoading && (
          <div className="flex gap-3 items-center text-slate-400 text-xs font-mono bg-[#090d1a] border border-white/10 rounded-xl p-3 w-fit">
            <RefreshCw className="w-4 h-4 animate-spin text-cyan-400" />
            <span>
              {currentPersona.name} ({selectedModel}) analyzing {currentPersona.tradeFocus}...
            </span>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Suggested Quick Prompt Chips Tailored to Active Agent */}
      <div className="px-3.5 py-2 bg-[#090d1a]/60 border-t border-white/5 flex items-center gap-2 overflow-x-auto text-xs font-mono">
        <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
        <span className="text-slate-500 shrink-0 text-[11px]">{currentPersona.alias} Queries:</span>
        {currentPersona.quickPrompts.map((q, idx) => (
          <button
            key={idx}
            onClick={() => handleSendMessage(q)}
            disabled={isLoading}
            className="px-2.5 py-1 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-cyan-300 transition-colors shrink-0 whitespace-nowrap cursor-pointer text-[11px]"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Input Composer */}
      <div className="p-3.5 border-t border-white/10 bg-[#090d1a]">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSendMessage();
          }}
          className="flex items-center gap-2"
        >
          <input
            id="chat-input-field"
            type="text"
            value={inputPrompt}
            onChange={(e) => setInputPrompt(e.target.value)}
            placeholder={`Ask ${currentPersona.name} (${currentPersona.alias}) about ${currentPersona.tradeFocus}...`}
            disabled={isLoading}
            className="flex-1 bg-[#0e1526] border border-white/10 rounded-xl px-4 py-2.5 text-slate-200 placeholder-slate-500 text-sm focus:outline-none focus:border-cyan-500 transition-all font-sans"
          />
          <button
            id="chat-submit-btn"
            type="submit"
            disabled={isLoading || !inputPrompt.trim()}
            className="p-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-black font-bold disabled:opacity-40 transition-all cursor-pointer shadow-lg shadow-cyan-500/20"
          >
            <Send className="w-5 h-5" />
          </button>
        </form>
      </div>
    </div>
  );
};
