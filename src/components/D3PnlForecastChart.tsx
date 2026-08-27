import React, { useEffect, useRef, useState, useMemo } from 'react';
import * as d3 from 'd3';
import {
  TrendingUp,
  DollarSign,
  Zap,
  ShieldAlert,
  Target,
  Clock,
  Sparkles,
  BarChart2,
  Activity,
  Waves,
  Play,
  Pause,
  RefreshCw,
  Flame,
  AlertTriangle,
  Info,
} from 'lucide-react';

interface D3PnlForecastChartProps {
  entryMarketCapUsd: number;
  alphaProbability: number;
  isSelectedAtThreshold: boolean;
  convictionTier: 'VERY_HIGH' | 'HIGH' | 'MODERATE' | 'LOW';
  features: {
    n_buys_30s: number;
    n_distinct_wallets_30s: number;
    capital_density_sol: number;
    buy_sol_total_30s: number;
    buy_sol_median_30s: number;
    wallet_to_buy_ratio_30s: number;
    acceleration_ratio: number;
  };
  solPriceUsd?: number;
}

export interface TrajectoryPoint {
  timeSec: number;
  pnlMeanPct: number; // Expected Value EV%
  pnlP90Pct: number;  // +2 Sigma / Bull Breakout
  pnlP75Pct: number;  // +1 Sigma / High Lift
  pnlP50Pct: number;  // Median Scenario
  pnlP25Pct: number;  // -1 Sigma / Stalling
  pnlP10Pct: number;  // -2 Sigma / Invalidation Stop
  marketCapUsd: number;
  marketCapP90Usd: number;
  marketCapP10Usd: number;
  instantVolPct: number;
  annualizedVolPct: number;
  dispersionSolGain: number;
  isExtremeVol: boolean; // Flag for extreme volatility nodes (>80% vol or sub-$50k cap + high acceleration)
}

interface HoveredNodeTooltip {
  point: TrajectoryPoint;
  x: number;
  y: number;
  isExtreme: boolean;
}

export const D3PnlForecastChart: React.FC<D3PnlForecastChartProps> = ({
  entryMarketCapUsd,
  alphaProbability,
  isSelectedAtThreshold,
  convictionTier,
  features,
  solPriceUsd = 178.5,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  // Interactive controls & Volatility modeling
  const [positionSizeSol, setPositionSizeSol] = useState<number>(0.1);
  const [horizonSec, setHorizonSec] = useState<number>(300);
  const [volatilityAnnualPct, setVolatilityAnnualPct] = useState<number>(85); // 15% to 150%
  const [viewMode, setViewMode] = useState<'ALL' | 'EXPECTED' | 'BULL_SURGE' | 'DOWNSIDE'>('ALL');
  const [hoveredPoint, setHoveredPoint] = useState<TrajectoryPoint | null>(null);
  const [hoveredNodeTooltip, setHoveredNodeTooltip] = useState<HoveredNodeTooltip | null>(null);
  const [targetMultiplier, setTargetMultiplier] = useState<number>(2.0);
  const [isLivePulse, setIsLivePulse] = useState<boolean>(true);
  const [liveTickOffset, setLiveTickOffset] = useState<number>(0);

  // Auto-detect if asset is in an extreme volatility regime
  const isExtremeVolatilityRegime = useMemo(() => {
    return (
      volatilityAnnualPct >= 80 ||
      (entryMarketCapUsd < 60000 && features.acceleration_ratio > 1.2) ||
      features.capital_density_sol > 4.5
    );
  }, [volatilityAnnualPct, entryMarketCapUsd, features]);

  // Live stochastic tick animation
  useEffect(() => {
    if (!isLivePulse) return;
    const interval = setInterval(() => {
      setLiveTickOffset((prev) => (prev + 1) % 100);
    }, 1800);
    return () => clearInterval(interval);
  }, [isLivePulse]);

  // Generate deterministic & stochastic forecast trajectories parameterized by ML probability, Volatility & Market Cap dynamics
  const trajectoryData: TrajectoryPoint[] = useMemo(() => {
    const points: TrajectoryPoint[] = [];
    const stepSec = Math.max(5, Math.floor(horizonSec / 60));
    const totalSteps = Math.floor(horizonSec / stepSec);

    // Alpha drift coefficient: Higher ML probability + acceleration expands expected upside
    const alphaDrift = (alphaProbability - 0.5) * 2.2 + (features.acceleration_ratio - 0.5) * 0.4;
    
    // Market cap elasticity factor: smaller caps have higher variance/surge potential
    const capElasticity = entryMarketCapUsd < 50000 ? 1.65 : entryMarketCapUsd < 250000 ? 1.25 : 0.9;
    
    // Normalized volatility dispersion factor (derived from volatilityAnnualPct)
    const volDispersion = (volatilityAnnualPct / 60) * capElasticity;
    
    // Invalidation floor threshold (-20%)
    const maxDrawdownPct = -20.0;

    for (let i = 0; i <= totalSteps; i++) {
      const t = i * stepSec;
      const progress = t / horizonSec;

      // S-curve momentum diffusion
      const sCurve = 1 / (1 + Math.exp(-6 * (progress - 0.45)));

      // Expected Value (EV) Mean path: blends upward surge weighted by alpha probability and drift
      let meanPnl = (alphaDrift * 115 * capElasticity * sCurve) + (alphaProbability > 0.6 ? progress * 16 : -progress * 12);
      meanPnl = Math.max(maxDrawdownPct, meanPnl);

      // Stochastic Volatility Diffusion Cone (proportional to sqrt(t))
      const timeVolSpread = Math.sqrt(Math.max(0.01, progress)) * 48 * volDispersion;

      // P90 Upper Alpha Breakout trajectory (e.g. 2.0x target hit)
      const p90Pnl = Math.min(
        240,
        Math.max(meanPnl + timeVolSpread * 1.35, (100 * (targetMultiplier - 1) + 20) * Math.pow(progress, 0.75) * (0.8 + alphaProbability * 0.5))
      );

      // P75 +1 Sigma Upper Band
      const p75Pnl = meanPnl + timeVolSpread * 0.65;

      // P50 Median scenario
      const p50Pnl = Math.max(-14, meanPnl * 0.9);

      // P25 -1 Sigma Lower Band
      const p25Pnl = Math.max(maxDrawdownPct, meanPnl - timeVolSpread * 0.55);

      // P10 Downside invalidation path (-2 Sigma)
      const p10Pnl = Math.max(
        maxDrawdownPct,
        Math.min(meanPnl - timeVolSpread * 1.15, -4 - (22 * Math.pow(progress, 0.6) * (1.1 - alphaProbability * 0.4)))
      );

      const mcapExpected = entryMarketCapUsd * (1 + meanPnl / 100);
      const mcapP90 = entryMarketCapUsd * (1 + p90Pnl / 100);
      const mcapP10 = entryMarketCapUsd * (1 + p10Pnl / 100);
      const instantVol = +(volatilityAnnualPct * (1 + (1 - progress) * 0.25)).toFixed(1);
      const netSol = +(positionSizeSol * (meanPnl / 100)).toFixed(4);

      points.push({
        timeSec: t,
        pnlMeanPct: +meanPnl.toFixed(2),
        pnlP90Pct: +p90Pnl.toFixed(2),
        pnlP75Pct: +p75Pnl.toFixed(2),
        pnlP50Pct: +p50Pnl.toFixed(2),
        pnlP25Pct: +p25Pnl.toFixed(2),
        pnlP10Pct: +p10Pnl.toFixed(2),
        marketCapUsd: Math.round(mcapExpected),
        marketCapP90Usd: Math.round(mcapP90),
        marketCapP10Usd: Math.round(mcapP10),
        instantVolPct: instantVol,
        annualizedVolPct: +(volatilityAnnualPct * Math.sqrt(365 * 24 * 3600 / horizonSec) * 0.05).toFixed(1),
        dispersionSolGain: netSol,
        isExtremeVol: instantVol >= 75 || isExtremeVolatilityRegime,
      });
    }

    return points;
  }, [entryMarketCapUsd, alphaProbability, horizonSec, features, targetMultiplier, volatilityAnnualPct, isExtremeVolatilityRegime, positionSizeSol]);

  // Terminal metrics
  const terminalPoint = trajectoryData[trajectoryData.length - 1] || {
    timeSec: horizonSec,
    pnlMeanPct: 0,
    pnlP90Pct: 0,
    pnlP75Pct: 0,
    pnlP50Pct: 0,
    pnlP25Pct: 0,
    pnlP10Pct: 0,
    marketCapUsd: entryMarketCapUsd,
    marketCapP90Usd: entryMarketCapUsd,
    marketCapP10Usd: entryMarketCapUsd,
    instantVolPct: volatilityAnnualPct,
    annualizedVolPct: volatilityAnnualPct,
    dispersionSolGain: 0,
    isExtremeVol: isExtremeVolatilityRegime,
  };

  const expectedSolGain = +(positionSizeSol * (terminalPoint.pnlMeanPct / 100)).toFixed(4);
  const expectedUsdGain = +(expectedSolGain * solPriceUsd).toFixed(2);
  const maxBullGainSol = +(positionSizeSol * (terminalPoint.pnlP90Pct / 100)).toFixed(4);
  const maxBullGainUsd = +(maxBullGainSol * solPriceUsd).toFixed(2);
  const maxDownsideLossSol = +(positionSizeSol * (terminalPoint.pnlP10Pct / 100)).toFixed(4);
  const maxDownsideLossUsd = +(maxDownsideLossSol * solPriceUsd).toFixed(2);

  // Mathematical Expectancy ($EV)
  const expectedValueRatio = +(
    alphaProbability * (targetMultiplier - 1) -
    (1 - alphaProbability) * 0.2
  ).toFixed(2);

  // Render D3 Visualization
  useEffect(() => {
    if (!svgRef.current || !containerRef.current || trajectoryData.length === 0) return;

    const container = containerRef.current;
    const width = container.clientWidth || 700;
    const height = 360;
    const margin = { top: 30, right: 85, bottom: 45, left: 65 };
    const innerWidth = width - margin.left - margin.right;
    const innerHeight = height - margin.top - margin.bottom;

    const svg = d3.select(svgRef.current);
    svg.selectAll('*').remove();

    svg.attr('width', width).attr('height', height).attr('viewBox', `0 0 ${width} ${height}`);

    const g = svg
      .append('g')
      .attr('transform', `translate(${margin.left},${margin.top})`);

    // Gradient definitions
    const defs = svg.append('defs');

    // Outer Confidence cone area gradient (P10 to P90)
    const coneGrad = defs
      .append('linearGradient')
      .attr('id', 'pnlConeGrad')
      .attr('x1', '0%')
      .attr('y1', '0%')
      .attr('x2', '100%')
      .attr('y2', '0%');
    coneGrad
      .append('stop')
      .attr('offset', '0%')
      .attr('stop-color', isExtremeVolatilityRegime ? '#f59e0b' : '#06b6d4')
      .attr('stop-opacity', isExtremeVolatilityRegime ? 0.12 : 0.08);
    coneGrad
      .append('stop')
      .attr('offset', '100%')
      .attr('stop-color', isExtremeVolatilityRegime ? '#ff0055' : alphaProbability >= 0.6 ? '#10b981' : '#f59e0b')
      .attr('stop-opacity', isExtremeVolatilityRegime ? 0.32 : 0.22);

    // Inner Confidence cone gradient (P25 to P75)
    const innerConeGrad = defs
      .append('linearGradient')
      .attr('id', 'pnlInnerConeGrad')
      .attr('x1', '0%')
      .attr('y1', '0%')
      .attr('x2', '100%')
      .attr('y2', '0%');
    innerConeGrad
      .append('stop')
      .attr('offset', '0%')
      .attr('stop-color', isExtremeVolatilityRegime ? '#fbbf24' : '#38bdf8')
      .attr('stop-opacity', 0.14);
    innerConeGrad
      .append('stop')
      .attr('offset', '100%')
      .attr('stop-color', isExtremeVolatilityRegime ? '#f43f5e' : '#00f0ff')
      .attr('stop-opacity', 0.3);

    // EV line gradient - Intense fiery/neon spectrum if Extreme Volatility
    const evGrad = defs
      .append('linearGradient')
      .attr('id', 'pnlEvGrad')
      .attr('x1', '0%')
      .attr('y1', '0%')
      .attr('x2', '100%')
      .attr('y2', '0%');

    if (isExtremeVolatilityRegime) {
      evGrad.append('stop').attr('offset', '0%').attr('stop-color', '#fbbf24');
      evGrad.append('stop').attr('offset', '50%').attr('stop-color', '#ff0055');
      evGrad.append('stop').attr('offset', '100%').attr('stop-color', '#a855f7');
    } else {
      evGrad.append('stop').attr('offset', '0%').attr('stop-color', '#38bdf8');
      evGrad.append('stop').attr('offset', '70%').attr('stop-color', alphaProbability >= 0.6 ? '#10b981' : '#00f0ff');
      evGrad.append('stop').attr('offset', '100%').attr('stop-color', alphaProbability >= 0.6 ? '#34d399' : '#f59e0b');
    }

    // Glow filter for line and nodes
    const filter = defs.append('filter').attr('id', 'glow').attr('x', '-30%').attr('y', '-30%').attr('width', '160%').attr('height', '160%');
    filter.append('feGaussianBlur').attr('stdDeviation', isExtremeVolatilityRegime ? '4.5' : '3.5').attr('result', 'blur');
    const feMerge = filter.append('feMerge');
    feMerge.append('feMergeNode').attr('in', 'blur');
    feMerge.append('feMergeNode').attr('in', 'SourceGraphic');

    // Extreme Volatility Pulsating Filter
    const extremePulseFilter = defs.append('filter').attr('id', 'extremeGlow').attr('x', '-50%').attr('y', '-50%').attr('width', '200%').attr('height', '200%');
    extremePulseFilter.append('feGaussianBlur').attr('stdDeviation', '6').attr('result', 'blur');
    const feMergeExtreme = extremePulseFilter.append('feMerge');
    feMergeExtreme.append('feMergeNode').attr('in', 'blur');
    feMergeExtreme.append('feMergeNode').attr('in', 'SourceGraphic');

    // Scales
    const xScale = d3
      .scaleLinear()
      .domain([0, horizonSec])
      .range([0, innerWidth]);

    const minY = Math.min(-25, d3.min(trajectoryData, (d) => d.pnlP10Pct) || -25);
    const maxY = Math.max(120, d3.max(trajectoryData, (d) => d.pnlP90Pct) || 120);

    const yScale = d3
      .scaleLinear()
      .domain([minY - 5, maxY + 20])
      .range([innerHeight, 0]);

    // Grid lines
    const yGrid = d3
      .axisLeft(yScale)
      .tickValues([-20, 0, 25, 50, 100, 150].filter((v) => v >= minY && v <= maxY + 15))
      .tickSize(-innerWidth)
      .tickFormat(() => '');

    g.append('g')
      .attr('class', 'y-grid')
      .call(yGrid)
      .selectAll('line')
      .attr('stroke', 'rgba(255, 255, 255, 0.06)')
      .attr('stroke-dasharray', '3,3');

    g.select('.y-grid .domain').remove();

    // 0% Breakeven Reference Line
    if (yScale(0) >= 0 && yScale(0) <= innerHeight) {
      g.append('line')
        .attr('x1', 0)
        .attr('x2', innerWidth)
        .attr('y1', yScale(0))
        .attr('y2', yScale(0))
        .attr('stroke', '#64748b')
        .attr('stroke-width', 1.2)
        .attr('stroke-dasharray', '4,4');

      g.append('text')
        .attr('x', innerWidth + 6)
        .attr('y', yScale(0) + 4)
        .attr('fill', '#94a3b8')
        .attr('font-size', '10px')
        .attr('font-family', 'monospace')
        .text('0% BE');
    }

    // 2.0x (+100%) Target Line
    if (yScale(100) >= 0 && yScale(100) <= innerHeight) {
      g.append('line')
        .attr('x1', 0)
        .attr('x2', innerWidth)
        .attr('y1', yScale(100))
        .attr('y2', yScale(100))
        .attr('stroke', '#00f0ff')
        .attr('stroke-width', 1.5)
        .attr('stroke-dasharray', '6,3')
        .attr('opacity', 0.85);

      g.append('text')
        .attr('x', innerWidth + 6)
        .attr('y', yScale(100) + 4)
        .attr('fill', '#00f0ff')
        .attr('font-size', '10px')
        .attr('font-weight', 'bold')
        .attr('font-family', 'monospace')
        .text('+100% (2.0x)');
    }

    // Invalidation Stop Line (-20%)
    if (yScale(-20) >= 0 && yScale(-20) <= innerHeight) {
      g.append('line')
        .attr('x1', 0)
        .attr('x2', innerWidth)
        .attr('y1', yScale(-20))
        .attr('y2', yScale(-20))
        .attr('stroke', '#f43f5e')
        .attr('stroke-width', 1.2)
        .attr('stroke-dasharray', '4,3')
        .attr('opacity', 0.75);

      g.append('text')
        .attr('x', innerWidth + 6)
        .attr('y', yScale(-20) + 4)
        .attr('fill', '#f43f5e')
        .attr('font-size', '10px')
        .attr('font-family', 'monospace')
        .text('-20% Stop');
    }

    // Outer Confidence Cone Area (P10 to P90)
    if (viewMode === 'ALL' || viewMode === 'EXPECTED') {
      const areaGeneratorOuter = d3
        .area<TrajectoryPoint>()
        .x((d) => xScale(d.timeSec))
        .y0((d) => yScale(d.pnlP10Pct))
        .y1((d) => yScale(d.pnlP90Pct))
        .curve(d3.curveMonotoneX);

      g.append('path')
        .datum(trajectoryData)
        .attr('fill', 'url(#pnlConeGrad)')
        .attr('d', areaGeneratorOuter);

      // Inner Volatility Core Area (P25 to P75)
      const areaGeneratorInner = d3
        .area<TrajectoryPoint>()
        .x((d) => xScale(d.timeSec))
        .y0((d) => yScale(d.pnlP25Pct))
        .y1((d) => yScale(d.pnlP75Pct))
        .curve(d3.curveMonotoneX);

      g.append('path')
        .datum(trajectoryData)
        .attr('fill', 'url(#pnlInnerConeGrad)')
        .attr('d', areaGeneratorInner);
    }

    // P90 Line (Bull Surge)
    if (viewMode === 'ALL' || viewMode === 'BULL_SURGE') {
      const p90Line = d3
        .line<TrajectoryPoint>()
        .x((d) => xScale(d.timeSec))
        .y((d) => yScale(d.pnlP90Pct))
        .curve(d3.curveMonotoneX);

      g.append('path')
        .datum(trajectoryData)
        .attr('fill', 'none')
        .attr('stroke', isExtremeVolatilityRegime ? '#fbbf24' : '#38bdf8')
        .attr('stroke-width', 2)
        .attr('stroke-dasharray', viewMode === 'BULL_SURGE' ? 'none' : '4,2')
        .attr('d', p90Line)
        .attr('filter', 'url(#glow)');
    }

    // P10 Line (Downside Risk)
    if (viewMode === 'ALL' || viewMode === 'DOWNSIDE') {
      const p10Line = d3
        .line<TrajectoryPoint>()
        .x((d) => xScale(d.timeSec))
        .y((d) => yScale(d.pnlP10Pct))
        .curve(d3.curveMonotoneX);

      g.append('path')
        .datum(trajectoryData)
        .attr('fill', 'none')
        .attr('stroke', '#f43f5e')
        .attr('stroke-width', 1.8)
        .attr('stroke-dasharray', '3,3')
        .attr('opacity', 0.85)
        .attr('d', p10Line);
    }

    // Real-Time 'Expected Value' (EV) Line Graph
    if (viewMode === 'ALL' || viewMode === 'EXPECTED') {
      const meanLine = d3
        .line<TrajectoryPoint>()
        .x((d) => xScale(d.timeSec))
        .y((d) => yScale(d.pnlMeanPct))
        .curve(d3.curveMonotoneX);

      const path = g
        .append('path')
        .datum(trajectoryData)
        .attr('class', 'expected-value-line')
        .attr('fill', 'none')
        .attr('stroke', 'url(#pnlEvGrad)')
        .attr('stroke-width', isExtremeVolatilityRegime ? 4 : 3.5)
        .attr('d', meanLine)
        .attr('filter', 'url(#glow)');

      // Animate path drawing on parameter changes
      const totalLength = (path.node() as SVGPathElement)?.getTotalLength() || 1000;
      path
        .attr('stroke-dasharray', `${totalLength} ${totalLength}`)
        .attr('stroke-dashoffset', totalLength)
        .transition()
        .duration(700)
        .ease(d3.easeCubicOut)
        .attr('stroke-dashoffset', 0);

      // --- VISUAL HIGHLIGHTING FOR EXTREME VOLATILITY NODES WITH CUSTOM INTERACTIVE TOOLTIPS ---
      const nodeStep = Math.max(1, Math.floor(trajectoryData.length / 7));
      const sampleNodes = trajectoryData.filter((_, idx) => idx % nodeStep === 0 || idx === trajectoryData.length - 1);

      const nodesGroup = g.append('g').attr('class', 'ev-graph-nodes');

      sampleNodes.forEach((node, idx) => {
        const cx = xScale(node.timeSec);
        const cy = yScale(node.pnlMeanPct);
        const isTerminal = idx === sampleNodes.length - 1;
        const isExt = node.isExtremeVol || isExtremeVolatilityRegime;

        const nodeG = nodesGroup
          .append('g')
          .attr('transform', `translate(${cx}, ${cy})`)
          .attr('class', 'interactive-ev-node')
          .attr('cursor', 'pointer')
          .attr('id', `ev-node-${node.timeSec}`);

        if (isExt) {
          // EXTREME VOLATILITY NODE: High-intensity pulsating halo and vibrant color beacon
          // Outermost pulsating ring
          nodeG.append('circle')
            .attr('r', 9)
            .attr('fill', '#ff0055')
            .attr('opacity', 0.4)
            .attr('filter', 'url(#extremeGlow)')
            .append('animate')
            .attr('attributeName', 'r')
            .attr('values', '8;18;8')
            .attr('dur', '1.4s')
            .attr('repeatCount', 'indefinite');

          // Secondary flashing beacon
          nodeG.append('circle')
            .attr('r', 12)
            .attr('fill', 'none')
            .attr('stroke', '#fbbf24')
            .attr('stroke-width', 1.5)
            .attr('opacity', 0.8)
            .append('animate')
            .attr('attributeName', 'stroke-opacity')
            .attr('values', '0.9;0.1;0.9')
            .attr('dur', '1.4s')
            .attr('repeatCount', 'indefinite');

          // Inner solid core
          nodeG.append('circle')
            .attr('r', isTerminal ? 6.5 : 4.5)
            .attr('fill', isTerminal ? '#ff0055' : '#f59e0b')
            .attr('stroke', '#0b1021')
            .attr('stroke-width', 2);
        } else {
          // STANDARD VOLATILITY NODE
          if (isTerminal) {
            nodeG.append('circle')
              .attr('r', 8)
              .attr('fill', alphaProbability >= 0.6 ? '#10b981' : '#00f0ff')
              .attr('opacity', 0.3)
              .append('animate')
              .attr('attributeName', 'r')
              .attr('values', '6;12;6')
              .attr('dur', '2s')
              .attr('repeatCount', 'indefinite');
          }

          nodeG.append('circle')
            .attr('r', isTerminal ? 5 : 3.5)
            .attr('fill', isTerminal ? (alphaProbability >= 0.6 ? '#34d399' : '#00f0ff') : '#38bdf8')
            .attr('stroke', '#0b1021')
            .attr('stroke-width', 1.5);
        }

        // Invisible expanded hitzone target for effortless hover
        const hitTarget = nodeG.append('circle')
          .attr('r', 18)
          .attr('fill', 'transparent')
          .attr('cursor', 'pointer');

        // Node hover event listeners for custom node tooltip
        hitTarget
          .on('mouseenter', (event) => {
            event.stopPropagation();
            setHoveredNodeTooltip({
              point: node,
              x: cx + margin.left,
              y: cy + margin.top,
              isExtreme: isExt,
            });
            setHoveredPoint(node);
          })
          .on('mousemove', (event) => {
            event.stopPropagation();
            setHoveredNodeTooltip({
              point: node,
              x: cx + margin.left,
              y: cy + margin.top,
              isExtreme: isExt,
            });
          })
          .on('mouseleave', () => {
            setHoveredNodeTooltip(null);
          });
      });
    }

    // X Axis
    const xAxis = d3
      .axisBottom(xScale)
      .ticks(Math.min(7, Math.floor(innerWidth / 85)))
      .tickFormat((d) => `+${Number(d)}s`);

    g.append('g')
      .attr('transform', `translate(0,${innerHeight})`)
      .call(xAxis)
      .attr('color', '#475569')
      .selectAll('text')
      .attr('fill', '#94a3b8')
      .attr('font-size', '11px')
      .attr('font-family', 'monospace');

    // X Axis Label
    g.append('text')
      .attr('x', innerWidth / 2)
      .attr('y', innerHeight + 36)
      .attr('text-anchor', 'middle')
      .attr('fill', '#64748b')
      .attr('font-size', '10px')
      .attr('font-family', 'monospace')
      .text('HOLDING HORIZON (SECONDS POST-ENTRY)');

    // Y Axis
    const yAxis = d3
      .axisLeft(yScale)
      .ticks(6)
      .tickFormat((d) => `${Number(d) >= 0 ? '+' : ''}${d}%`);

    g.append('g')
      .call(yAxis)
      .attr('color', '#475569')
      .selectAll('text')
      .attr('fill', '#94a3b8')
      .attr('font-size', '11px')
      .attr('font-family', 'monospace');

    // Y Axis Label
    g.append('text')
      .attr('transform', 'rotate(-90)')
      .attr('x', -innerHeight / 2)
      .attr('y', -48)
      .attr('text-anchor', 'middle')
      .attr('fill', '#64748b')
      .attr('font-size', '10px')
      .attr('font-family', 'monospace')
      .text('EXPECTED PNL (%)');

    // Overlay Crosshair & Interactive Tracking
    const focusGroup = g.append('g').style('display', 'none');

    // Vertical cursor line
    const cursorLine = focusGroup
      .append('line')
      .attr('y1', 0)
      .attr('y2', innerHeight)
      .attr('stroke', isExtremeVolatilityRegime ? '#ff0055' : '#38bdf8')
      .attr('stroke-width', 1.2)
      .attr('stroke-dasharray', '3,3');

    // Focus dots
    const focusDotMean = focusGroup
      .append('circle')
      .attr('r', 6)
      .attr('fill', isExtremeVolatilityRegime ? '#ff0055' : '#00f0ff')
      .attr('stroke', '#070a13')
      .attr('stroke-width', 2);

    const bisect = d3.bisector<TrajectoryPoint, number>((d) => d.timeSec).center;

    // Invisible overlay for general canvas pointer scrubbing
    svg
      .append('rect')
      .attr('class', 'chart-scrub-overlay')
      .attr('x', margin.left)
      .attr('y', margin.top)
      .attr('width', innerWidth)
      .attr('height', innerHeight)
      .attr('fill', 'transparent')
      .attr('cursor', 'crosshair')
      .lower() // Keep behind interactive nodes
      .on('mouseenter', () => focusGroup.style('display', null))
      .on('mouseleave', () => {
        focusGroup.style('display', 'none');
        setHoveredPoint(null);
      })
      .on('mousemove', function (event) {
        const [mx] = d3.pointer(event, this);
        const xVal = xScale.invert(mx);
        const idx = bisect(trajectoryData, xVal);
        const point = trajectoryData[idx] || trajectoryData[0];

        if (point) {
          setHoveredPoint(point);
          cursorLine.attr('x1', xScale(point.timeSec)).attr('x2', xScale(point.timeSec));
          focusDotMean
            .attr('cx', xScale(point.timeSec))
            .attr('cy', yScale(point.pnlMeanPct));
        }
      });
  }, [trajectoryData, horizonSec, viewMode, alphaProbability, liveTickOffset, isExtremeVolatilityRegime]);

  // Handle Window Resize dynamically
  useEffect(() => {
    const handleResize = () => {
      setPositionSizeSol((prev) => prev);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const activeDisplay = hoveredPoint || terminalPoint;

  return (
    <div className={`d3-pnl-forecast-root bg-[#0b1021] border rounded-xl p-4 sm:p-5 shadow-2xl space-y-4 transition-all duration-300 ${
      isExtremeVolatilityRegime
        ? 'border-amber-500/50 shadow-[0_0_25px_rgba(245,158,11,0.15)] ring-1 ring-amber-500/30'
        : 'border-cyan-500/30'
    }`}>
      {/* Header Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
        <div className="flex items-center gap-3">
          <div className={`w-10 h-10 rounded-lg border flex items-center justify-center transition-all ${
            isExtremeVolatilityRegime
              ? 'bg-gradient-to-br from-amber-950 to-rose-950 border-amber-500/70 text-amber-300 shadow-[0_0_20px_rgba(245,158,11,0.4)] animate-pulse'
              : 'bg-gradient-to-br from-cyan-950 to-slate-900 border-cyan-500/50 text-cyan-400 shadow-[0_0_15px_rgba(0,240,255,0.25)]'
          }`}>
            {isExtremeVolatilityRegime ? <Flame className="w-5 h-5 text-amber-400" /> : <Sparkles className="w-5 h-5" />}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-mono font-bold text-sm sm:text-base text-white">
                D3 Stochastic Expected Value (EV) & Volatility Forecast
              </h3>
              <span
                className={`px-2 py-0.5 rounded text-[10px] font-bold font-mono ${
                  isSelectedAtThreshold
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    : 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                }`}
              >
                {isSelectedAtThreshold ? 'PROJECTION: PASS (HIGH LIFT)' : 'PROJECTION: SUB-OPTIMAL LIFT'}
              </span>

              {/* Extreme Volatility Flag Badge */}
              {isExtremeVolatilityRegime && (
                <span className="px-2 py-0.5 rounded text-[10px] font-bold font-mono bg-gradient-to-r from-amber-500/20 to-rose-500/20 text-amber-300 border border-amber-500/50 flex items-center gap-1 animate-pulse shadow-sm">
                  <Flame className="w-3 h-3 text-amber-400 shrink-0" />
                  <span>EXTREME VOLATILITY DETECTED (σ ≥ 80%)</span>
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400">
              Real-time Expected Value curve & volatility cone calibrated to RF 2x probability ({ (alphaProbability * 100).toFixed(1) }%) and entry cap (${entryMarketCapUsd.toLocaleString()}).
            </p>
          </div>
        </div>

        {/* Action Controls & Live Pulse */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => setIsLivePulse(!isLivePulse)}
            className={`px-2.5 py-1 rounded text-xs font-mono flex items-center gap-1.5 border transition-all cursor-pointer ${
              isLivePulse
                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 shadow-[0_0_10px_rgba(16,185,129,0.2)]'
                : 'bg-slate-900 text-slate-400 border-white/10 hover:text-white'
            }`}
          >
            {isLivePulse ? (
              <>
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping shrink-0" />
                <span>Live Ticking</span>
              </>
            ) : (
              <>
                <Play className="w-3 h-3 text-slate-400" />
                <span>Paused</span>
              </>
            )}
          </button>

          {/* View Mode Pills */}
          <div className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-lg border border-white/10 text-xs font-mono">
            <button
              onClick={() => setViewMode('ALL')}
              className={`px-2.5 py-1 rounded transition-all cursor-pointer ${
                viewMode === 'ALL'
                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/50 font-bold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Full Cone (P10-P90)
            </button>
            <button
              onClick={() => setViewMode('EXPECTED')}
              className={`px-2.5 py-1 rounded transition-all cursor-pointer ${
                viewMode === 'EXPECTED'
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/50 font-bold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Expected Value
            </button>
            <button
              onClick={() => setViewMode('BULL_SURGE')}
              className={`px-2.5 py-1 rounded transition-all cursor-pointer ${
                viewMode === 'BULL_SURGE'
                  ? 'bg-sky-500/20 text-sky-300 border border-sky-500/50 font-bold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Bull Breakout
            </button>
            <button
              onClick={() => setViewMode('DOWNSIDE')}
              className={`px-2.5 py-1 rounded transition-all cursor-pointer ${
                viewMode === 'DOWNSIDE'
                  ? 'bg-rose-500/20 text-rose-300 border border-rose-500/50 font-bold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Downside Stop
            </button>
          </div>
        </div>
      </div>

      {/* Interactive Simulation Controls Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-slate-950/60 p-3 rounded-lg border border-white/5 text-xs font-mono">
        {/* Market Cap Volatility (\sigma) Slider & Presets */}
        <div>
          <div className="flex items-center justify-between text-slate-400 mb-1">
            <span className="flex items-center gap-1">
              <Waves className={`w-3.5 h-3.5 ${isExtremeVolatilityRegime ? 'text-amber-400' : 'text-purple-400'}`} /> Market Cap Volatility:
            </span>
            <span className={`font-bold ${isExtremeVolatilityRegime ? 'text-amber-300' : 'text-purple-300'}`}>
              σ = {volatilityAnnualPct}% {volatilityAnnualPct >= 80 && '🔥'}
            </span>
          </div>
          <div className="flex gap-1.5">
            {[25, 50, 85, 120].map((v) => (
              <button
                key={v}
                onClick={() => setVolatilityAnnualPct(v)}
                className={`flex-1 py-1 rounded text-[10px] font-bold border transition-colors cursor-pointer ${
                  volatilityAnnualPct === v
                    ? v >= 80
                      ? 'bg-amber-500/30 text-amber-200 border-amber-500/70 shadow-[0_0_8px_rgba(245,158,11,0.3)]'
                      : 'bg-purple-500/25 text-purple-200 border-purple-500/60 shadow-sm'
                    : 'bg-white/5 text-slate-400 border-white/5 hover:bg-white/10'
                }`}
              >
                {v}%
              </button>
            ))}
          </div>
        </div>

        {/* Position Sizing SOL */}
        <div>
          <div className="flex items-center justify-between text-slate-400 mb-1">
            <span className="flex items-center gap-1">
              <DollarSign className="w-3.5 h-3.5 text-cyan-400" /> Position Sizing:
            </span>
            <span className="text-cyan-300 font-bold">{positionSizeSol} SOL (${(positionSizeSol * solPriceUsd).toFixed(1)})</span>
          </div>
          <div className="flex gap-1.5">
            {[0.05, 0.1, 0.25, 0.5, 1.0].map((sz) => (
              <button
                key={sz}
                onClick={() => setPositionSizeSol(sz)}
                className={`flex-1 py-1 rounded text-[10px] font-bold border transition-colors cursor-pointer ${
                  positionSizeSol === sz
                    ? 'bg-cyan-500/25 text-cyan-200 border-cyan-500/60 shadow-sm'
                    : 'bg-white/5 text-slate-400 border-white/5 hover:bg-white/10'
                }`}
              >
                {sz}S
              </button>
            ))}
          </div>
        </div>

        {/* Time Horizon */}
        <div>
          <div className="flex items-center justify-between text-slate-400 mb-1">
            <span className="flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-amber-400" /> Forecast Window:
            </span>
            <span className="text-amber-300 font-bold">{horizonSec}s ({(horizonSec / 60).toFixed(1)}m)</span>
          </div>
          <div className="flex gap-1.5">
            {[60, 180, 300, 600].map((hz) => (
              <button
                key={hz}
                onClick={() => setHorizonSec(hz)}
                className={`flex-1 py-1 rounded text-[10px] font-bold border transition-colors cursor-pointer ${
                  horizonSec === hz
                    ? 'bg-amber-500/25 text-amber-200 border-amber-500/60 shadow-sm'
                    : 'bg-white/5 text-slate-400 border-white/5 hover:bg-white/10'
                }`}
              >
                {hz}s
              </button>
            ))}
          </div>
        </div>

        {/* Alpha Expectancy Gauge */}
        <div className="flex flex-col justify-center bg-slate-900/90 px-3 py-1.5 rounded border border-white/5">
          <div className="flex items-center justify-between text-slate-400 text-[11px]">
            <span>Net EV Expectancy:</span>
            <span className={`font-bold ${expectedValueRatio > 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
              {expectedValueRatio > 0 ? `+${expectedValueRatio}x EV` : `${expectedValueRatio}x EV`}
            </span>
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-400 mt-0.5">
            <span>Conviction Tier:</span>
            <span className="text-cyan-300 font-bold">{convictionTier}</span>
          </div>
        </div>
      </div>

      {/* D3 Canvas Container */}
      <div ref={containerRef} className="relative w-full overflow-hidden bg-slate-950/80 rounded-xl border border-white/5">
        <svg ref={svgRef} className="w-full select-none" />

        {/* Real-time EV Legend Overlay */}
        <div className="absolute top-3 left-4 flex flex-wrap items-center gap-3 bg-[#070a13]/85 px-3 py-1.5 rounded-lg border border-white/10 text-[11px] font-mono backdrop-blur-sm pointer-events-none">
          <div className="flex items-center gap-1.5">
            <span className={`w-3 h-1 rounded-full ${
              isExtremeVolatilityRegime ? 'bg-gradient-to-r from-amber-400 via-rose-500 to-purple-500' : 'bg-gradient-to-r from-cyan-400 to-emerald-400'
            }`} />
            <span className="text-slate-300">Expected Value (EV) Line</span>
          </div>
          {isExtremeVolatilityRegime && (
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-ping" />
              <span className="text-amber-300 font-bold">Pulsating High-Vol Nodes</span>
            </div>
          )}
          <div className="flex items-center gap-1.5">
            <span className={`w-3 h-2 rounded border ${
              isExtremeVolatilityRegime ? 'bg-amber-500/25 border-amber-500/40' : 'bg-cyan-500/25 border-cyan-500/40'
            }`} />
            <span className="text-slate-400">±1σ / ±2σ Volatility Cone</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-0.5 bg-rose-500" />
            <span className="text-rose-300">-20% Stop Boundary</span>
          </div>
        </div>

        {/* --- DEDICATED CUSTOM NODE TOOLTIP OVERLAY --- */}
        {hoveredNodeTooltip && (
          <div
            id="ev-node-custom-tooltip"
            className={`absolute z-30 pointer-events-none transform -translate-x-1/2 -translate-y-full -mt-3 p-3 rounded-xl shadow-2xl backdrop-blur-xl border text-xs font-mono transition-all duration-150 animate-in fade-in zoom-in-95 ${
              hoveredNodeTooltip.isExtreme
                ? 'bg-[#0f0714]/95 border-amber-500/70 text-amber-100 shadow-[0_0_25px_rgba(245,158,11,0.35)] ring-1 ring-amber-500/40'
                : 'bg-[#070d1e]/95 border-cyan-500/60 text-slate-100 shadow-[0_0_20px_rgba(0,240,255,0.25)] ring-1 ring-cyan-500/30'
            }`}
            style={{
              left: `${hoveredNodeTooltip.x}px`,
              top: `${hoveredNodeTooltip.y}px`,
              minWidth: '230px',
            }}
          >
            {/* Header / Timestamp */}
            <div className="flex items-center justify-between border-b border-white/10 pb-1.5 mb-2">
              <div className="flex items-center gap-1.5 font-bold">
                {hoveredNodeTooltip.isExtreme ? (
                  <Flame className="w-3.5 h-3.5 text-amber-400 animate-pulse" />
                ) : (
                  <Zap className="w-3.5 h-3.5 text-cyan-400" />
                )}
                <span className={hoveredNodeTooltip.isExtreme ? 'text-amber-300' : 'text-cyan-300'}>
                  Node Horizon: +{hoveredNodeTooltip.point.timeSec}s
                </span>
              </div>
              <span
                className={`text-[9px] px-1.5 py-0.5 rounded font-bold uppercase tracking-wider ${
                  hoveredNodeTooltip.isExtreme
                    ? 'bg-amber-500/25 text-amber-200 border border-amber-500/50'
                    : 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                }`}
              >
                {hoveredNodeTooltip.isExtreme ? 'Extreme Vol' : 'Calibrated'}
              </span>
            </div>

            {/* Exact PnL & Market Cap Metrics */}
            <div className="space-y-1 text-[11px]">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Expected Value PnL:</span>
                <span
                  className={`font-bold ${
                    hoveredNodeTooltip.point.pnlMeanPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {hoveredNodeTooltip.point.pnlMeanPct >= 0 ? '+' : ''}
                  {hoveredNodeTooltip.point.pnlMeanPct.toFixed(2)}%
                </span>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-slate-400">Projected Market Cap:</span>
                <span className="text-white font-bold">
                  ${hoveredNodeTooltip.point.marketCapUsd.toLocaleString()}
                </span>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-slate-400">P90 Bull Lift (+2σ):</span>
                <span className="text-sky-300 font-bold">
                  +{hoveredNodeTooltip.point.pnlP90Pct.toFixed(2)}% (${hoveredNodeTooltip.point.marketCapP90Usd.toLocaleString()})
                </span>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-slate-400">P10 Downside Risk (-2σ):</span>
                <span className="text-rose-400 font-bold">
                  {hoveredNodeTooltip.point.pnlP10Pct.toFixed(2)}% (${hoveredNodeTooltip.point.marketCapP10Usd.toLocaleString()})
                </span>
              </div>
            </div>

            {/* Volatility & Elasticity Breakdown */}
            <div className="mt-2 pt-1.5 border-t border-white/10 space-y-1 text-[10px]">
              <div className="flex items-center justify-between">
                <span className="text-slate-400 flex items-center gap-1">
                  <Waves className="w-3 h-3 text-purple-400" /> Instant Volatility (σ):
                </span>
                <span
                  className={`font-bold ${
                    hoveredNodeTooltip.point.isExtremeVol ? 'text-amber-300' : 'text-purple-300'
                  }`}
                >
                  σ = {hoveredNodeTooltip.point.instantVolPct}% {hoveredNodeTooltip.point.isExtremeVol && '🔥'}
                </span>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-slate-400">Net Return ({positionSizeSol} SOL):</span>
                <span
                  className={`font-bold ${
                    hoveredNodeTooltip.point.dispersionSolGain >= 0
                      ? 'text-emerald-400'
                      : 'text-rose-400'
                  }`}
                >
                  {hoveredNodeTooltip.point.dispersionSolGain >= 0 ? '+' : ''}
                  {hoveredNodeTooltip.point.dispersionSolGain} SOL ($
                  {(hoveredNodeTooltip.point.dispersionSolGain * solPriceUsd).toFixed(2)})
                </span>
              </div>
            </div>

            {/* Bottom arrow pin */}
            <div
              className={`absolute left-1/2 -bottom-1.5 -translate-x-1/2 w-3 h-3 rotate-45 border-r border-b ${
                hoveredNodeTooltip.isExtreme
                  ? 'bg-[#0f0714] border-amber-500/70'
                  : 'bg-[#070d1e] border-cyan-500/60'
              }`}
            />
          </div>
        )}

        {/* Live Hover Scrubber Overlay Card */}
        <div className={`absolute top-2 right-2 bg-[#070a13]/95 border rounded-lg p-2.5 shadow-2xl backdrop-blur-md text-xs font-mono space-y-1 max-w-[240px] ${
          isExtremeVolatilityRegime ? 'border-amber-500/50 ring-1 ring-amber-500/20' : 'border-cyan-500/40'
        }`}>
          <div className="flex items-center justify-between text-[11px] text-slate-400 border-b border-white/10 pb-1">
            <span className={`flex items-center gap-1 ${isExtremeVolatilityRegime ? 'text-amber-300' : 'text-cyan-300'}`}>
              <Clock className="w-3 h-3" /> t = +{activeDisplay.timeSec}s
            </span>
            <span className="text-[10px] text-slate-500">
              {hoveredPoint ? 'SCRUBBING' : 'TERMINAL EV'}
            </span>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-slate-400">Expected Value:</span>
            <strong className={`font-bold ${activeDisplay.pnlMeanPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
              {activeDisplay.pnlMeanPct >= 0 ? '+' : ''}{activeDisplay.pnlMeanPct}%
            </strong>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-slate-400">Projected MC:</span>
            <span className="text-white font-bold">${activeDisplay.marketCapUsd.toLocaleString()}</span>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-slate-400">P90 Bull Peak:</span>
            <span className={isExtremeVolatilityRegime ? 'text-amber-300 font-bold' : 'text-cyan-300 font-bold'}>
              +{activeDisplay.pnlP90Pct}%
            </span>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-slate-400">P10 Floor Risk:</span>
            <span className="text-rose-400 font-bold">{activeDisplay.pnlP10Pct}%</span>
          </div>

          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-400">Instant Volatility:</span>
            <span className={`font-bold ${activeDisplay.isExtremeVol ? 'text-amber-400 flex items-center gap-0.5' : 'text-slate-300'}`}>
              σ = {activeDisplay.instantVolPct}% {activeDisplay.isExtremeVol && '🔥'}
            </span>
          </div>

          <div className="pt-1 border-t border-white/5 text-[10px] text-slate-400 flex items-center justify-between">
            <span>Net Return ({positionSizeSol} SOL):</span>
            <span className={`font-bold ${expectedSolGain >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
              {expectedSolGain >= 0 ? '+' : ''}{expectedSolGain} SOL (${expectedUsdGain})
            </span>
          </div>
        </div>
      </div>

      {/* Projection Outcome Distribution & Mathematical Matrix */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs font-mono">
        {/* Scenario 1: Bullish Surge Target */}
        <div className="p-3 rounded-lg bg-sky-950/20 border border-sky-500/30 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-sky-300 font-bold">
              <Zap className="w-3.5 h-3.5 text-sky-400" /> P90 Alpha Surge ({targetMultiplier}x Target)
            </span>
            <span className="text-[10px] px-1.5 py-0.2 rounded bg-sky-500/10 text-sky-300 border border-sky-500/30 font-bold">
              +{terminalPoint.pnlP90Pct}%
            </span>
          </div>
          <div className="text-slate-300 flex items-center justify-between">
            <span className="text-slate-400">Target Market Cap:</span>
            <strong className="text-white">${terminalPoint.marketCapP90Usd.toLocaleString()}</strong>
          </div>
          <div className="text-slate-300 flex items-center justify-between">
            <span className="text-slate-400">Max Profit ({positionSizeSol} SOL):</span>
            <strong className="text-emerald-400">+{maxBullGainSol} SOL (+${maxBullGainUsd})</strong>
          </div>
        </div>

        {/* Scenario 2: Probability-Weighted Expected Path */}
        <div className="p-3 rounded-lg bg-emerald-950/20 border border-emerald-500/30 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-emerald-300 font-bold">
              <Target className="w-3.5 h-3.5 text-emerald-400" /> Expected Alpha Path (EV)
            </span>
            <span className={`text-[10px] px-1.5 py-0.2 rounded font-bold ${
              terminalPoint.pnlMeanPct >= 0
                ? 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/30'
                : 'bg-rose-500/10 text-rose-300 border border-rose-500/30'
            }`}>
              {terminalPoint.pnlMeanPct >= 0 ? '+' : ''}{terminalPoint.pnlMeanPct}%
            </span>
          </div>
          <div className="text-slate-300 flex items-center justify-between">
            <span className="text-slate-400">Expected Market Cap:</span>
            <strong className="text-white">${terminalPoint.marketCapUsd.toLocaleString()}</strong>
          </div>
          <div className="text-slate-300 flex items-center justify-between">
            <span className="text-slate-400">Expected Net:</span>
            <strong className={expectedSolGain >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
              {expectedSolGain >= 0 ? '+' : ''}{expectedSolGain} SOL ({expectedUsdGain >= 0 ? '+' : ''}${expectedUsdGain})
            </strong>
          </div>
        </div>

        {/* Scenario 3: Hard Stop / Downside Invalidation */}
        <div className="p-3 rounded-lg bg-rose-950/20 border border-rose-500/30 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-rose-300 font-bold">
              <ShieldAlert className="w-3.5 h-3.5 text-rose-400" /> P10 Invalidation Floor
            </span>
            <span className="text-[10px] px-1.5 py-0.2 rounded bg-rose-500/10 text-rose-300 border border-rose-500/30 font-bold">
              {terminalPoint.pnlP10Pct}%
            </span>
          </div>
          <div className="text-slate-300 flex items-center justify-between">
            <span className="text-slate-400">Floor Market Cap:</span>
            <strong className="text-white">${terminalPoint.marketCapP10Usd.toLocaleString()}</strong>
          </div>
          <div className="text-slate-300 flex items-center justify-between">
            <span className="text-slate-400">Max Risk Capital:</span>
            <strong className="text-rose-400">{maxDownsideLossSol} SOL (${maxDownsideLossUsd})</strong>
          </div>
        </div>
      </div>
    </div>
  );
};
