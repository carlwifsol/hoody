import { AdmissionGatesConfig, PositionTelemetry } from '../types';

export interface GateResult {
  passed: boolean;
  score: number;
  reasons: string[];
  checks: Array<{
    name: string;
    passed: boolean;
    expected: string;
    actual: string;
  }>;
}

export function evaluateAdmissionGates(
  telemetry: Partial<PositionTelemetry>,
  config: AdmissionGatesConfig
): GateResult {
  const checks: GateResult['checks'] = [];
  const reasons: string[] = [];

  // 1. Mayhem Mode Zero-Tolerance
  const isMayhem = Boolean((telemetry as any).is_mayhem || (telemetry as any).filter_mayhem_mode);
  if (config.filter_mayhem_mode) {
    const passed = !isMayhem;
    checks.push({
      name: 'Mayhem Mode Filter',
      passed,
      expected: 'False (Safe Launch)',
      actual: isMayhem ? 'MAYHEM DETECTED' : 'Clean Launch',
    });
    if (!passed) reasons.push('REJECTED: Mayhem Mode Launch Detected (High Risk)');
  }

  // 2. Market Cap Range Gate
  const mcap = Number(telemetry.market_cap_usd || telemetry.entry_market_cap_usd || 0);
  if (mcap > 0) {
    const passedMin = mcap >= config.min_market_cap_usd;
    const passedMax = mcap <= config.max_market_cap_usd;
    const passed = passedMin && passedMax;
    checks.push({
      name: 'Market Cap Bounds',
      passed,
      expected: `$${config.min_market_cap_usd.toLocaleString()} - $${config.max_market_cap_usd.toLocaleString()}`,
      actual: `$${Math.round(mcap).toLocaleString()}`,
    });
    if (!passedMin) reasons.push(`REJECTED: Market cap ($${Math.round(mcap)}) below floor ($${config.min_market_cap_usd})`);
    if (!passedMax) reasons.push(`REJECTED: Market cap ($${Math.round(mcap)}) above ceiling ($${config.max_market_cap_usd})`);
  }

  // 3. Buy Count Gate
  const buys = Number(telemetry.n_buys_30s || telemetry.buy_count || 0);
  const passedBuys = buys >= config.min_buys;
  checks.push({
    name: '30s Buy Velocity',
    passed: passedBuys,
    expected: `>= ${config.min_buys} buys`,
    actual: `${buys} buys`,
  });
  if (!passedBuys) reasons.push(`REJECTED: Buy count (${buys}) below minimum (${config.min_buys})`);

  // 4. Distinct Wallets Gate
  const wallets = Number(telemetry.n_distinct_wallets_30s || telemetry.unique_wallets_count || 0);
  const passedWallets = wallets >= config.min_unique_wallets_30s;
  checks.push({
    name: 'Unique Wallet Dispersion',
    passed: passedWallets,
    expected: `>= ${config.min_unique_wallets_30s} wallets`,
    actual: `${wallets} wallets`,
  });
  if (!passedWallets) reasons.push(`REJECTED: Unique wallets (${wallets}) below minimum (${config.min_unique_wallets_30s})`);

  // 5. Capital Density Gate
  const density = Number(telemetry.capital_density_sol || 0);
  const passedDensity = density >= config.min_capital_density_sol;
  checks.push({
    name: 'Capital Density',
    passed: passedDensity,
    expected: `>= ${config.min_capital_density_sol} SOL`,
    actual: `${density.toFixed(3)} SOL`,
  });
  if (!passedDensity) reasons.push(`REJECTED: Capital density (${density.toFixed(3)}) below floor (${config.min_capital_density_sol})`);

  // 6. Median Buy SOL Gate
  const medianBuy = Number(telemetry.buy_sol_median_30s || 0);
  const passedMedian = medianBuy >= config.min_median_buy_sol;
  checks.push({
    name: 'Median Buy Size',
    passed: passedMedian,
    expected: `>= ${config.min_median_buy_sol} SOL`,
    actual: `${medianBuy.toFixed(4)} SOL`,
  });
  if (!passedMedian) reasons.push(`REJECTED: Median buy size (${medianBuy.toFixed(4)}) below minimum`);

  const passed = checks.every((c) => c.passed);
  const passCount = checks.filter((c) => c.passed).length;
  const score = Math.round((passCount / checks.length) * 400 + 500); // 500 - 900 score tier

  return {
    passed,
    score,
    reasons,
    checks,
  };
}
