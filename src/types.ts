export interface PortfolioState {
  version: number;
  initial_balance_sol: number;
  liquid_balance_sol: number;
  realized_pnl_sol: number;
  closed_trade_count: number;
  sol_price_usd: number;
  last_reconciliation_status: string;
  last_reconciliation_at: number;
  shadow_mode: boolean;
  enable_live_orders: boolean;
}

export interface PositionRung {
  rung_index: number;
  target_multiple: number;
  size_allocation: number;
  executed: boolean;
  execution_price: number | null;
}

export interface PositionTelemetry {
  event_type?: string;
  mint: string;
  pool: string;
  destination?: string;
  signature?: string;
  slot?: number;
  n_amm_swaps_post_grad?: number;
  n_buys_30s: number;
  buy_count?: number;
  n_sells_30s: number;
  buy_sol_total_30s: number;
  buy_sol_median_30s: number;
  buy_sol_avg_30s?: number;
  buy_sol_max_30s?: number;
  n_distinct_wallets_30s: number;
  unique_wallets_count?: number;
  acceleration_ratio: number;
  current_price?: number;
  initial_price?: number;
  price_change_pct?: number;
  wallet_dispersion?: number;
  wallet_to_buy_ratio_30s: number;
  capital_density_sol: number;
  market_cap_usd: number;
  entry_market_cap_usd?: number;
  current_market_cap_usd?: number;
  current_price_usd?: number;
  current_liquidity_usd?: number;
  volume_m5_usd?: number;
  relative_volume_m5?: number;
  live_flow_score?: number;
  continuation_score?: number;
  candidate_score?: number;
  candidate_setup?: string;
  hoody_selector_passed?: boolean;
  candidate_model_probability?: number;
  candidate_model_selected?: boolean;
  dexscreener_pair_url?: string;
  dexscreener_pair_address?: string;
}

export interface Position {
  token_mint: string;
  position_id?: string;
  agent_id?: string;
  strategy?: string;
  status?: string;
  entry_price: number;
  total_tokens: number;
  remaining_tokens: number;
  entry_score: number;
  highest_price_seen: number;
  current_price: number;
  current_multiple?: number;
  position_size_sol: number;
  entry_timestamp: number;
  unrealized_pnl: number;
  entry_telemetry: PositionTelemetry;
  rungs: PositionRung[];
  executed_rungs?: PositionRung[];
}

export interface ThresholdEvaluation {
  threshold: number;
  row_count: number;
  base_2x_rate_pct: number;
  selected_count: number;
  selected_2x_rate_pct: number | null;
  lift_percentage_points: number | null;
}

export interface FeatureImportance {
  feature: string;
  importance: number;
}

export interface CandidateOutcomeModelMeta {
  disclaimer: string;
  generation_timestamp: number;
  features: string[];
  target: string;
  total_csv_row_count: number;
  labeled_row_count: number;
  cleaned_row_count: number;
  excluded_row_count: number;
  chosen_threshold: number;
  validation_metrics: {
    threshold: number;
    row_count: number;
    base_2x_rate_pct: number;
    selected_count: number;
    selected_2x_rate_pct: number;
    lift_percentage_points: number;
    roc_auc: number;
    average_precision: number;
  };
  locked_test_metrics: {
    threshold: number;
    row_count: number;
    base_2x_rate_pct: number;
    selected_count: number;
    selected_2x_rate_pct: number;
    lift_percentage_points: number;
    roc_auc: number;
    average_precision: number;
  };
  feature_importances_from_training_model: FeatureImportance[];
  validation_threshold_table: ThresholdEvaluation[];
}

export interface MilestoneGoal {
  id: string;
  name: string;
  metric_path: string;
  operator: string;
  target: any;
  status: 'COMPLETED' | 'ACTIVE' | 'LOCKED';
  priority: number;
  observed_value?: any;
  achieved_at?: number;
}

export interface MilestonePhase {
  id: string;
  name: string;
  description: string;
  goals: MilestoneGoal[];
}

export interface MilestoneRoadmap {
  version: number;
  roadmap_name: string;
  description: string;
  active_phase_id: string;
  phases: MilestonePhase[];
}

export interface AdmissionGatesConfig {
  hard_score_floor: number;
  min_market_cap_usd: number;
  max_market_cap_usd: number;
  min_buys: number;
  min_unique_wallets_30s: number;
  min_avg_buy_size_sol: number;
  min_median_buy_sol: number;
  min_capital_density_sol: number;
  max_whale_concentration: number;
  filter_mayhem_mode: boolean;
  min_terminal_vol: number;
  require_pump_mint: boolean;
}

export interface ExecutionLog {
  id: string;
  timestamp: number;
  type: 'SWAP' | 'GATE_PASS' | 'GATE_FAIL' | 'TAKE_PROFIT' | 'STOP_LOSS' | 'ML_RANK' | 'SYSTEM';
  level: 'info' | 'success' | 'warning' | 'error';
  tokenMint?: string;
  tokenSymbol?: string;
  message: string;
  details?: Record<string, any>;
}

export interface ChartCandle {
  timestamp: number;
  timeLabel: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  buys: number;
  sells: number;
}

export interface TradingAgentInfo {
  id: string;
  name: string;
  type: 'FIBONACCI' | 'GRID' | 'ML_ALPHA' | 'WALLET_TRACKER' | 'MICRO_SCALPER' | 'ADMISSION_GATE';
  description: string;
  enabled: boolean;
  allocatedBalanceSol?: number;
  liquidBalanceSol?: number;
  realizedPnlSol?: number;
  sprintProgress?: string;
  solBalanceHistory?: Array<{ timestamp: number; balance_sol: number }>;
  activePositions?: Position[];
  lastStrategyComment?: string;
  weight: number;
  winRatePct: number;
  tradesCount: number;
  avgRoiPct: number;
  status: 'ONLINE' | 'STANDBY' | 'EVALUATING';
  parameters: Record<string, any>;
  lastSignal?: {
    action: 'BUY' | 'SELL' | 'HOLD';
    confidence: number;
    targetToken: string;
    timestamp: number;
    reason: string;
  };
}

export interface BacktestParams {
  initialBalanceSol: number;
  strategy: 'consensus' | 'fib' | 'grid' | 'ml_ranker';
  minConfidence: number;
  takeProfitRung1: number;
  takeProfitRung2: number;
  stopLossPct: number;
  datasetSize: number;
  positionSizeSol: number;
  slippagePct: number;
}

export interface BacktestResult {
  summary: {
    initialBalanceSol: number;
    finalBalanceSol: number;
    netProfitSol: number;
    netRoiPct: number;
    totalExecutedTrades: number;
    wins: number;
    losses: number;
    winRatePct: number;
    profitFactor: number;
    maxDrawdownPct: number;
    hits2xCount: number;
    hits5xCount: number;
    strategyUsed: string;
  };
  equityCurve: {
    tradeIndex: number;
    balanceSol: number;
    pnlPct: number;
    token: string;
  }[];
  trades: {
    id: string;
    symbol: string;
    mlScore: number;
    nBuys30s: number;
    capitalDensity: number;
    walletDispersion: number;
    exitMultiple: number;
    rung1Hit: boolean;
    rung2Hit: boolean;
    pnlSol: number;
    balanceAfter: number;
    result: 'WIN' | 'LOSS';
  }[];
}

export interface SolanaLiveEvent {
  id: string;
  slot: number;
  timestamp: number;
  signature: string;
  eventType: 'PUMP_SWAP_BUY' | 'PUMP_SWAP_SELL' | 'GRADUATION' | 'RAYDIUM_POOL_CREATE';
  tokenMint: string;
  tokenSymbol: string;
  solAmount: number;
  tokenAmount: number;
  priceUsd: number;
  wallet: string;
  isInsiderClustered: boolean;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  content: string;
  timestamp: number;
  modelChoice?: string;
  roleName?: string;
  groundingSources?: { title: string; url: string }[];
}

export interface SearchGroundingResponse {
  analysis: string;
  sources: { title: string; url: string }[];
}

export interface OptimizationTrial {
  trialId: string;
  iteration: number;
  timestamp: number;
  agentId: string;
  agentName: string;
  parameters: Record<string, any>;
  winRatePct: number;
  profitFactor: number;
  avgRoiPct: number;
  maxDrawdownPct: number;
  sharpeRatio: number;
  fitnessScore: number;
  status: 'PROMOTED' | 'REJECTED' | 'EVALUATING';
  changeReason: string;
  rollbackAvailable: boolean;
}

export interface AgentOptimizationState {
  agentId: string;
  autoOptimizeEnabled: boolean;
  optimizationIntervalMinutes: number;
  currentFitnessScore: number;
  baselineFitnessScore: number;
  activeGeneration: number;
  totalTrialsConducted: number;
  consecutiveImprovements: number;
  lastOptimizedAt: number;
  activeParameters: Record<string, any>;
  baselineParameters: Record<string, any>;
  trials: OptimizationTrial[];
}

export interface PythonBridgePayload {
  type?: string;
  source?: string;
  timestamp?: number;
  message?: string;
  portfolio?: {
    currency?: string;
    allocatedBalance?: number;
    liquidBalance?: number;
    realizedPnL?: number;
    tradesCompleted?: number;
    liquidSol?: number;
    totalEquitySol?: number;
    openPositionsValueSol?: number;
    realizedPnLSol?: number;
    unrealizedPnLSol?: number;
    totalTradesClosed?: number;
    paperTradingMode?: boolean;
    shadow_mode?: boolean;
    liquid_balance_sol?: number;
    realized_pnl_sol?: number;
    closed_trade_count?: number;
    sol_price_usd?: number;
    status?: string;
    heliusStatus?: string;
    heliusLatencyMs?: number;
    admissionScoreFloor?: number;
  };
  state?: any;
  positions?: any[];
  position?: any;
  signals?: any[];
  signal?: any;
  logs?: any[];
  log?: any;
  agents?: any[];
  strategy_adjustments?: Array<{
    timestamp: number;
    agent_id: string;
    agent_name: string;
    parameter: string;
    old_value: unknown;
    new_value: unknown;
    rationale: string;
  }>;
  max_validation_scorecard?: Record<string, any>;
  max_strategy_review?: Record<string, any>;
  trades?: any[];
  trade?: any;
  tick?: {
    tokenMint: string;
    price: number;
    timestamp: number;
    volume24h?: number;
  };
}

export interface PythonBridgeStatus {
  connected: boolean;
  lastPingTimestamp: number;
  endpoint: string;
  clientIp?: string;
  packetsReceived: number;
  lastMessage?: string;
  source?: string;
  state?: 'DISCONNECTED' | 'CONNECTING' | 'CONNECTED' | 'RECONNECTING';
  latencyMs?: number;
  droppedConnections?: number;
}

export type WebSocketConnectionState = 'DISCONNECTED' | 'CONNECTING' | 'CONNECTED' | 'RECONNECTING';

export interface TelemetryDiagnostics {
  state: WebSocketConnectionState;
  connected: boolean;
  url: string;
  latencyMs: number;
  reconnectAttempts: number;
  totalPacketsReceived: number;
  lastPacketTimestamp: number;
  lastHeartbeatTimestamp: number;
  droppedConnections: number;
  queuedMessagesCount: number;
  connectedAt: number | null;
  uptimeMs: number;
}

export type AlertType = 'TAKE_PROFIT' | 'CRITICAL_ERROR' | 'BALANCE_WARNING' | 'EXECUTION_FAILURE' | 'AGENT_SIGNAL' | 'AGENT_DRAWDOWN_ALERT' | 'SYSTEM_ALERT';
export type AlertSeverity = 'success' | 'danger' | 'warning' | 'info';

export interface AlertNotificationMeta {
  tokenSymbol?: string;
  tokenMint?: string;
  multiple?: number;
  pnlSol?: number;
  pnlPct?: number;
  agentId?: string;
  agentName?: string;
  drawdownPct?: number;
  currentRoiPct?: number;
  peakRoiPct?: number;
  balanceSol?: number;
  thresholdSol?: number;
  errorCode?: string;
  txSignature?: string;
  ladderRung?: number;
  exitReason?: string;
  targetTab?: string;
  actionLabel?: string;
  actionType?: 'navigate_tab' | 'open_bridge' | 'open_wallet' | 'open_config';
  targetModal?: 'bridge' | 'wallet' | 'config';
  missingItems?: string[];
}

export interface SystemReadyCheckResult {
  isReady: boolean;
  checks: {
    websocketConnected: {
      passed: boolean;
      name: string;
      details: string;
      targetModal?: 'bridge';
    };
    walletEnvLoaded: {
      passed: boolean;
      name: string;
      details: string;
      targetModal?: 'wallet' | 'config';
    };
    activeAgentThreads: {
      passed: boolean;
      name: string;
      details: string;
      targetTab?: string;
    };
  };
  missingPrerequisites: {
    key: 'websocket' | 'wallet_env' | 'active_agents';
    name: string;
    message: string;
    actionLabel: string;
    targetModal?: 'bridge' | 'wallet' | 'config';
    targetTab?: string;
    actionType?: 'navigate_tab' | 'open_bridge' | 'open_wallet' | 'open_config';
  }[];
}

export interface AlertNotification {
  id: string;
  type: AlertType;
  title: string;
  message: string;
  severity: AlertSeverity;
  timestamp: number;
  read: boolean;
  autoDismiss?: boolean;
  durationMs?: number;
  meta?: AlertNotificationMeta;
}

export interface NotificationSettings {
  soundEnabled: boolean;
  audioVolume: number;
  takeProfitAlerts: boolean;
  criticalErrorsAlerts: boolean;
  balanceThresholdAlerts: boolean;
  agentDrawdownAlerts: boolean;
  drawdownThresholdPct: number;
  minBalanceThresholdSol: number;
  toastDurationSec: number;
  maxStoredNotifications: number;
}

export type SentimentClassification = 'STRONG_BEARISH' | 'BEARISH' | 'NEUTRAL' | 'BULLISH' | 'STRONG_BULLISH';

export interface GroundingSource {
  title: string;
  url: string;
}

export interface MarketSentimentSubMetrics {
  graduationRateScore: number; // 0-100
  onchainVolumeScore: number; // 0-100
  socialMomentumScore: number; // 0-100
  riskSafetyScore: number; // 0-100 (100 = safest, 0 = high rug risk)
}

export interface RiskConfig {
  profileName: 'CONSERVATIVE' | 'STANDARD' | 'AGGRESSIVE' | 'CUSTOM';
  maxTotalExposureSol: number;
  maxExposurePct: number;
  maxSinglePositionSol: number;
  maxSinglePositionPct: number;
  maxOpenPositions: number;
  maxDailyDrawdownPct: number;
  maxHwmDrawdownPct: number;
  warningDrawdownPct: number;
  circuitBreakerEnabled: boolean;
  circuitBreakerTriggered: boolean;
  dynamicKellySizing: boolean;
}

export interface RiskMetrics {
  totalCapitalSol: number;
  liquidBalanceSol: number;
  totalCommittedExposureSol: number;
  totalCommittedExposurePct: number;
  maxAllowedExposureSol: number;
  exposureUtilizationPct: number;
  openPositionsCount: number;
  maxAllowedPositions: number;
  currentDailyDrawdownPct: number;
  currentHwmDrawdownPct: number;
  highWaterMarkSol: number;
  drawdownRiskLevel: 'SAFE' | 'CAUTION' | 'CRITICAL_HALT';
  selectedTokenMint: string;
  selectedTokenCurrentSizeSol: number;
  selectedTokenAllowedSizeSol: number;
  selectedTokenSizeRatio: number; // currentSize / allowedSize (e.g. 0.625)
  selectedTokenMaxCapSol: number;
  selectedTokenExposurePct: number;
  kellyConvictionMultiplier: number;
  statusHeadline: string;
}

export interface WalletSecurityStatus {
  isPrivateKeyLoaded: boolean;
  isPublicKeyLoaded: boolean;
  status: 'SECURE_LOADED' | 'READ_ONLY' | 'MISSING_KEY' | 'PAPER_ACTIVE';
  statusLabel: string;
  publicKeyMasked: string | null;
  publicKeyFull: string | null;
  balanceSol: number;
  balanceUsd: number;
  reserveAdequacy: 'HEALTHY' | 'LOW' | 'CRITICAL';
  reserveFeeBufferSol: number;
  usableTradeBalanceSol: number;
  rpcEndpointMasked: string;
  lastChecked: number;
  isLiveMode: boolean;
  warnings?: string[];
  privateKeyVarName?: string;
  source: 'ON_CHAIN_RPC' | 'PAPER_LEDGER' | 'ENV_KEYPAIR';
}
