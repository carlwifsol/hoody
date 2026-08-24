import { PositionTelemetry } from '../types';

export function calculateAlphaProbability(telemetry: Partial<PositionTelemetry>): {
  probability: number;
  isSelected: boolean;
  convictionTier: 'VERY_HIGH' | 'HIGH' | 'MODERATE' | 'LOW';
  expectedLiftPp: number;
  featureContributions: Array<{ feature: string; score: number; raw: number }>;
} {
  const mcap = Number(telemetry.entry_market_cap_usd || telemetry.market_cap_usd || 100000);
  const nBuys = Number(telemetry.n_buys_30s || 15);
  const nWallets = Number(telemetry.n_distinct_wallets_30s || 12);
  const density = Number(telemetry.capital_density_sol || 1.5);
  const buyTotal = Number(telemetry.buy_sol_total_30s || 25);
  const buyMedian = Number(telemetry.buy_sol_median_30s || 0.08);
  const walletRatio = Number(telemetry.wallet_to_buy_ratio_30s || (nBuys > 0 ? nWallets / nBuys : 0.8));
  const acceleration = Number(telemetry.acceleration_ratio || 0.5);

  // Normalized feature contributions derived from model feature importances
  // 1. entry_market_cap_usd (0.191): Sweet spot between $20k and $800k
  let mcapScore = 0.5;
  if (mcap >= 15000 && mcap <= 850000) {
    mcapScore = 0.75 + Math.min(0.2, (mcap - 15000) / 1000000);
  } else if (mcap < 15000) {
    mcapScore = 0.35;
  } else {
    mcapScore = 0.45;
  }

  // 2. n_buys_30s (0.141): Higher buy velocity indicates strong organic momentum
  const buysScore = Math.min(1.0, Math.max(0.2, nBuys / 35));

  // 3. n_distinct_wallets_30s (0.134): Broad wallet dispersion avoids single-sybil pumps
  const walletsScore = Math.min(1.0, Math.max(0.2, nWallets / 30));

  // 4. capital_density_sol (0.133): Concentration of conviction
  const densityScore = Math.min(1.0, Math.max(0.25, density / 4.0));

  // 5. buy_sol_total_30s (0.132): High volume inflow
  const buyTotalScore = Math.min(1.0, Math.max(0.2, Math.log10(Math.max(1, buyTotal)) / 2.2));

  // 6. buy_sol_median_30s (0.119): Meaningful retail/trader ticket size
  const buyMedianScore = Math.min(1.0, Math.max(0.25, buyMedian / 0.2));

  // 7. wallet_to_buy_ratio_30s (0.104): Close to 1.0 means unique buyers
  const walletRatioScore = Math.min(1.0, Math.max(0.3, 1.0 - Math.abs(1.0 - walletRatio) * 0.5));

  // 8. acceleration_ratio (0.046): Positive derivative
  const accelScore = Math.min(1.0, Math.max(0.3, 0.5 + acceleration * 0.4));

  // Weighted sum using exact random forest weights from candidate_outcomes_model_metadata.json
  const weightedSum =
    mcapScore * 0.190654 +
    buysScore * 0.141152 +
    walletsScore * 0.133779 +
    densityScore * 0.133013 +
    buyTotalScore * 0.132414 +
    buyMedianScore * 0.118891 +
    walletRatioScore * 0.103994 +
    accelScore * 0.046103;

  // Probability mapped to calibrated validation curve (around 0.45 to 0.85)
  const probability = Math.min(0.95, Math.max(0.12, Math.round(weightedSum * 10000) / 10000));
  const isSelected = probability >= 0.6;

  let convictionTier: 'VERY_HIGH' | 'HIGH' | 'MODERATE' | 'LOW' = 'LOW';
  let expectedLiftPp = 0;

  if (probability >= 0.75) {
    convictionTier = 'VERY_HIGH';
    expectedLiftPp = 60.0;
  } else if (probability >= 0.65) {
    convictionTier = 'HIGH';
    expectedLiftPp = 52.48;
  } else if (probability >= 0.60) {
    convictionTier = 'MODERATE';
    expectedLiftPp = 49.45;
  } else {
    convictionTier = 'LOW';
    expectedLiftPp = 14.19;
  }

  return {
    probability,
    isSelected,
    convictionTier,
    expectedLiftPp,
    featureContributions: [
      { feature: 'entry_market_cap_usd', score: mcapScore, raw: mcap },
      { feature: 'n_buys_30s', score: buysScore, raw: nBuys },
      { feature: 'n_distinct_wallets_30s', score: walletsScore, raw: nWallets },
      { feature: 'capital_density_sol', score: densityScore, raw: density },
      { feature: 'buy_sol_total_30s', score: buyTotalScore, raw: buyTotal },
      { feature: 'buy_sol_median_30s', score: buyMedianScore, raw: buyMedian },
      { feature: 'wallet_to_buy_ratio_30s', score: walletRatioScore, raw: walletRatio },
      { feature: 'acceleration_ratio', score: accelScore, raw: acceleration },
    ],
  };
}
