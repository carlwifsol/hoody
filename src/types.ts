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
  entry_price: number;
  total_tokens: number;
  remaining_tokens: number;
  entry_score: number;
  highest_price_seen: number;
  current_price: number;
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
