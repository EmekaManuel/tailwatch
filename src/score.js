// The health model. Pure functions: dataset in, indicators, flags and statuses out.
import { isNumber, ramp, sum, median, weightedMean, hhi, topShare, share, windowRatio, sumSeries, round } from './metrics.js';
import { UNIVERSE_RULES } from './collect.js';

/** Every threshold and weight in the model. The Methodology page renders this object. */
export const THRESHOLDS = {
  indicators: {
    value: {
      label: 'Value erosion',
      short: 'Value',
      meaning: "the segment's tokens are losing market value",
      weight: 0.3,
      components: {
        drawdown: { label: 'Absolute drawdown', metric: "Market-cap-weighted 30-day price change (one token's gain counts for at most +200%)", unit: 'pct', lo: 0, hi: -40, weight: 0.35 },
        relativeWeakness: { label: 'Relative weakness', metric: "Segment 30-day change minus the benchmark's", unit: 'pp', lo: 0, hi: -25, weight: 0.35, relative: true },
        breadth: { label: 'Breadth', metric: 'Share of tokens down more than 20% over 30 days', unit: 'share', lo: 0.25, hi: 0.75, weight: 0.3 },
      },
    },
    activity: {
      label: 'Activity drying up',
      short: 'Activity',
      meaning: 'trading activity is fading',
      weight: 0.3,
      components: {
        volumeTrend: { label: 'Volume trend', metric: 'Average daily volume, last 7 days ÷ days 8-30, largest tokens', unit: 'ratio', lo: 1.0, hi: 0.4, weight: 0.45 },
        relativeTurnover: { label: 'Relative turnover', metric: '(24h volume ÷ market cap) ÷ benchmark turnover', unit: 'ratio', lo: 1.0, hi: 0.3, weight: 0.25, relative: true },
        dormantShare: { label: 'Dormant share', metric: 'Share of tokens with no trade in 24h, or under $1k of on-chain volume', unit: 'share', lo: 0.1, hi: 0.5, weight: 0.3 },
      },
    },
    concentration: {
      label: 'Liquidity concentration',
      short: 'Concentration',
      meaning: 'liquidity is pooling in a few projects',
      weight: 0.2,
      components: {
        liquidityHhi: { label: 'Liquidity HHI', metric: 'Herfindahl index of on-chain liquidity across tokens', unit: 'index', lo: 0.15, hi: 0.5, weight: 0.5 },
        top3Share: { label: 'Top-3 liquidity share', metric: 'Share of liquidity held by the 3 largest tokens', unit: 'share', lo: 0.6, hi: 0.95, weight: 0.25 },
        volumeHhi: { label: 'Volume HHI', metric: 'Herfindahl index of 24h volume across tokens', unit: 'index', lo: 0.15, hi: 0.5, weight: 0.25 },
      },
    },
    depth: {
      label: 'Liquidity depth',
      short: 'Depth',
      meaning: 'the long tail is getting thin',
      weight: 0.2,
      components: {
        thinShare: { label: 'Thin-token share', metric: 'Share of tokens with on-chain liquidity under $50k', unit: 'share', lo: 0.2, hi: 0.7, weight: 0.35 },
        depthRatio: { label: 'Depth ratio', metric: 'Median of on-chain liquidity ÷ market cap', unit: 'share', lo: 0.02, hi: 0.002, weight: 0.35 },
        liquidityChange: { label: 'Liquidity change', metric: 'Total liquidity of matched tokens vs about 7 days ago', unit: 'change', lo: 0, hi: -0.4, weight: 0.3 },
      },
    },
  },
  status: [
    { label: 'Healthy', min: 70 },
    { label: 'Watch', min: 50 },
    { label: 'Weakening', min: 35 },
    { label: 'Stressed', min: 0 },
  ],
  flagStress: 0.6,
  lowSampleSize: 5,
  breadthDropPct: -20,
  maxTokenGainPct: 200,
  dormantVolumeUsd: 1000,
  thinLiquidityUsd: 50_000,
  volumeWindow: { recentDays: 7, totalDays: 30 },
  historyTopN: 8,
  confidence: {
    high: { tokens: 15, onchainCoverage: 0.6, historyCoverage: 0.5 },
    medium: { tokens: 8, onchainCoverage: 0.3 },
  },
  trend: { days: 7, toleranceDays: 3.5, points: 5 },
  watch: { points: 5 },
  universe: UNIVERSE_RULES,
};

export const INDICATOR_KEYS = Object.keys(THRESHOLDS.indicators);

export function statusFor(score) {
  if (!isNumber(score)) return 'No data';
  return THRESHOLDS.status.find((s) => score >= s.min).label;
}

export function confidenceFor({ tokens, onchainCoverage, historyCoverage }) {
  const { high, medium } = THRESHOLDS.confidence;
  if (tokens >= high.tokens && onchainCoverage >= high.onchainCoverage && historyCoverage >= high.historyCoverage) return 'High';
  if (tokens >= medium.tokens && onchainCoverage >= medium.onchainCoverage) return 'Medium';
  return 'Low';
}

export function trendFor(current, past, since = null) {
  if (!isNumber(current) || !isNumber(past)) return null;
  const delta = current - past;
  const { points } = THRESHOLDS.trend;
  const label = delta >= points ? 'Improving' : delta <= -points ? 'Worsening' : 'Stable';
  return { label, delta, since };
}

/** True when the token had no trade in its top pool, or under $1k of on-chain volume, in 24h. */
export function isDormant(onchain) {
  if (!onchain) return null;
  if (onchain.trades24h === 0) return true;
  if (isNumber(onchain.volume24h)) return onchain.volume24h < THRESHOLDS.dormantVolumeUsd;
  return isNumber(onchain.trades24h) ? false : null;
}

const hasUsableHistory = (t) => (t.history?.volumes?.length ?? 0) >= THRESHOLDS.volumeWindow.totalDays;
const byCapDesc = (a, b) => (b.marketCap ?? 0) - (a.marketCap ?? 0);

/** Raw metrics for any group of tokens, with the sample size behind each one. */
export function groupMetrics(tokens, { reference = null, historyTopN = THRESHOLDS.historyTopN } = {}) {
  const { recentDays, totalDays } = THRESHOLDS.volumeWindow;
  const priced = tokens.filter((t) => isNumber(t.change30d));
  const weighted = priced.filter((t) => t.marketCap > 0);
  const turnoverSet = tokens.filter((t) => t.marketCap > 0 && isNumber(t.volume24h));
  const capTotal = sum(turnoverSet.map((t) => t.marketCap));
  const onchain = tokens.filter((t) => t.onchain);
  const activityKnown = onchain.filter((t) => isDormant(t.onchain) !== null);
  const liquid = onchain.filter((t) => isNumber(t.onchain.liquidity));
  const pooled = liquid.filter((t) => t.onchain.liquidity > 0);
  const volumes = tokens.map((t) => t.volume24h).filter((v) => v > 0);
  const depthSet = liquid.filter((t) => t.marketCap > 0);

  const largest = [...tokens].sort(byCapDesc).slice(0, historyTopN);
  const withHistory = largest.filter(hasUsableHistory);
  const series = sumSeries(withHistory.map((t) => t.history.volumes), totalDays);

  const matched = reference ? liquid.filter((t) => isNumber(reference.liquidity?.[t.id])) : [];
  const then = sum(matched.map((t) => reference.liquidity[t.id]));
  const nowTotal = sum(matched.map((t) => t.onchain.liquidity));

  const totalCap = sum(tokens.map((t) => t.marketCap));
  const historyCap = sum(withHistory.map((t) => t.marketCap));

  const metric = (value, n) => ({ value: isNumber(value) ? value : null, n });
  return {
    drawdown: metric(weightedMean(weighted.map((t) => [Math.min(t.change30d, THRESHOLDS.maxTokenGainPct), t.marketCap])), weighted.length),
    breadth: metric(share(priced, (t) => t.change30d < THRESHOLDS.breadthDropPct), priced.length),
    volumeTrend: metric(series ? windowRatio(series, recentDays, totalDays) : null, withHistory.length),
    turnover: metric(capTotal > 0 ? sum(turnoverSet.map((t) => t.volume24h)) / capTotal : null, turnoverSet.length),
    dormantShare: metric(share(activityKnown, (t) => isDormant(t.onchain)), activityKnown.length),
    liquidityHhi: metric(hhi(pooled.map((t) => t.onchain.liquidity)), pooled.length),
    top3Share: metric(topShare(pooled.map((t) => t.onchain.liquidity), 3), pooled.length),
    volumeHhi: metric(hhi(volumes), volumes.length),
    thinShare: metric(share(liquid, (t) => t.onchain.liquidity < THRESHOLDS.thinLiquidityUsd), liquid.length),
    depthRatio: metric(median(depthSet.map((t) => t.onchain.liquidity / t.marketCap)), depthSet.length),
    liquidityChange: metric(then > 0 ? (nowTotal - then) / then : null, matched.length),
    coverage: {
      tokens: tokens.length,
      onchain: tokens.length ? onchain.length / tokens.length : 0,
      history: totalCap > 0 ? historyCap / totalCap : 0,
    },
    totals: {
      marketCap: totalCap,
      volume24h: sum(tokens.map((t) => t.volume24h)),
      liquidity: sum(liquid.map((t) => t.onchain.liquidity)),
    },
  };
}

export function formatValue(value, unit) {
  if (!isNumber(value)) return 'n/a';
  const signed = (x, d) => `${x > 0 ? '+' : ''}${x.toFixed(d)}`;
  switch (unit) {
    case 'pct':
      return `${signed(value, 1)}%`;
    case 'pp':
      return `${signed(value, 1)} pp`;
    case 'change':
      return `${signed(value * 100, 1)}%`;
    case 'share':
      return `${(value * 100).toFixed(Math.abs(value) < 0.1 ? 2 : 0)}%`;
    case 'ratio':
      return `${value.toFixed(2)}×`;
    default:
      return value.toFixed(2);
  }
}

const pc = (x, digits = 0) => `${(x * 100).toFixed(digits)}%`;
const smallPc = (x) => pc(x, x < 0.1 ? 2 : 0);
const versus = (benchmark, format) => (isNumber(benchmark) ? ` (Solana benchmark: ${format(benchmark)})` : '');
const aboveBelow = (ratio) => {
  const diff = Math.round(Math.abs(ratio - 1) * 100);
  if (diff === 0) return 'level with';
  return `${diff}% ${ratio < 1 ? 'below' : 'above'}`;
};

/** Plain-English description, neutral hypotheses and next checks for each component. */
export const FLAG_LIBRARY = {
  drawdown: {
    title: 'Market value is falling',
    describe: ({ name, value, benchmark }) =>
      `The market-cap-weighted 30-day price change for ${name} is ${formatValue(value, 'pct')}${versus(benchmark, (b) => formatValue(b, 'pct'))}.`,
    couldMean: [
      'A market-wide drawdown rather than anything specific to this segment',
      'Rotation of capital toward other sectors',
      'Token unlocks or new supply weighing on the largest names',
    ],
    checkOnChain: [
      'Compare holder counts and large-holder balances for the biggest tokens over the same 30 days',
      'Look for scheduled unlocks or large treasury transfers to exchanges',
      'Check whether the same move shows up for comparable tokens on other chains',
    ],
  },
  relativeWeakness: {
    title: 'Lagging the Solana benchmark',
    describe: ({ name, value, metrics, bench }) =>
      `${name} is ${Math.abs(value).toFixed(1)} percentage points ${value < 0 ? 'behind' : 'ahead of'} the Solana benchmark over 30 days ` +
      `(${formatValue(metrics.drawdown.value, 'pct')} against ${formatValue(bench.drawdown.value, 'pct')}).`,
    couldMean: [
      'Capital rotating from this segment to other parts of the ecosystem',
      'One large project in the segment unwinding and pulling the weighted average down',
      'A narrative that is cooling after earlier outperformance',
    ],
    checkOnChain: [
      'Re-run the comparison without the largest token to see whether the gap is broad',
      'Trace net flows from the top pools into other segments or into stablecoins',
      'Check team and treasury wallet movements for the weakest names',
    ],
  },
  breadth: {
    title: 'Declines are widespread',
    describe: ({ name, value, benchmark }) =>
      `${pc(value)} of ${name} tokens are down more than ${Math.abs(THRESHOLDS.breadthDropPct)}% over 30 days${versus(benchmark, (b) => pc(b))}.`,
    couldMean: [
      'A broad sector sell-off rather than a single-project problem',
      'A market-wide drawdown hitting smaller tokens hardest',
      'Speculative money leaving the long tail first',
    ],
    checkOnChain: [
      'Sample the worst performers for falling holder counts and daily transactions',
      'Check whether liquidity providers are withdrawing from their main pools',
      'Review recent project communications and developer activity for the larger decliners',
    ],
  },
  volumeTrend: {
    title: 'Trading volume is fading',
    describe: ({ name, value, n }) =>
      `7-day trading volume for the top ${n} ${name} tokens is ${aboveBelow(value)} their prior-3-week average.`,
    couldMean: [
      'Attention moving to other sectors',
      'A one-off event inflating volume earlier in the month',
      'Artificial or incentive-driven volume ending',
      'A market-wide slowdown in trading',
    ],
    checkOnChain: [
      'Compare unique wallets and transaction counts in the top pools, week on week',
      'Look for pool migrations between DEXes that could hide activity',
      'Check whether a liquidity or trading incentive programme recently ended',
    ],
  },
  relativeTurnover: {
    title: 'Turnover is low for Solana',
    describe: ({ name, value, metrics, bench }) =>
      `${name} turnover (24h volume ÷ market cap) is ${formatValue(value, 'ratio')} the Solana benchmark ` +
      `(${pc(metrics.turnover.value, 2)} against ${pc(bench.turnover.value, 2)}).`,
    couldMean: [
      'Holders are static and few new participants are arriving',
      'Trading has moved to venues that are not captured here',
      'The segment is dominated by assets that are held rather than traded',
    ],
    checkOnChain: [
      'Count unique traders in the top pools over several days, not just one',
      'Check centralised exchange listings and delistings for the largest tokens',
      'Look at transfer activity outside DEX swaps, such as staking or lending use',
    ],
  },
  dormantShare: {
    title: 'Many tokens are dormant',
    describe: ({ name, value, benchmark }) =>
      `${pc(value)} of ${name} tokens with on-chain data had no trade in their top pool, or under $1k of on-chain volume, in 24 hours${versus(benchmark, (b) => pc(b))}.`,
    couldMean: [
      'A long tail of launches that did not keep an audience',
      'Liquidity moved to pools or venues not yet indexed',
      'Assets that are permissioned or not meant to trade on DEXes',
    ],
    checkOnChain: [
      'Check last transaction dates for the mints and their main pools',
      'See whether the projects have migrated to new mints or contracts',
      'Look for any remaining team, social or developer activity',
    ],
  },
  liquidityHhi: {
    title: 'Liquidity is concentrated',
    describe: ({ name, value }) =>
      `On-chain liquidity in ${name} behaves as if only ${(1 / value).toFixed(1)} projects exist (HHI ${value.toFixed(2)}).`,
    couldMean: [
      'Liquidity consolidating into the strongest projects',
      'One protocol or token that structurally dwarfs the rest',
      'Smaller projects losing liquidity providers',
    ],
    checkOnChain: [
      'Identify who provides liquidity in the largest pools and how concentrated they are',
      'Check whether protocol-owned liquidity or incentives explain the leader',
      'Track whether smaller pools have had recent liquidity removals',
    ],
  },
  top3Share: {
    title: 'Three tokens hold most liquidity',
    describe: ({ name, value }) => `The 3 largest tokens hold ${pc(value)} of ${name} on-chain liquidity.`,
    couldMean: [
      'A natural winner-takes-most structure',
      'Smaller projects struggling to attract liquidity',
      'A small number of large liquidity providers shaping the segment',
    ],
    checkOnChain: [
      'Break the top pools down by liquidity provider wallet',
      'Compare this share with the previous few snapshots',
      'Check how much of the depth is paired against the same quote asset',
    ],
  },
  volumeHhi: {
    title: 'Volume is concentrated',
    describe: ({ name, value }) =>
      `24h volume in ${name} behaves as if only ${(1 / value).toFixed(1)} projects trade (HHI ${value.toFixed(2)}).`,
    couldMean: [
      'A temporary spike in one token on news or a listing',
      'Attention narrowing to a few leaders',
      'Repetitive or automated trading in a single market',
    ],
    checkOnChain: [
      'Check unique traders against volume for the busiest token',
      'Look for repeated round-trip trades between the same wallets',
      'Compare with a 7-day average to separate a spike from a pattern',
    ],
  },
  thinShare: {
    title: 'The long tail is thin',
    describe: ({ name, value, benchmark }) =>
      `${pc(value)} of ${name} tokens have under $${THRESHOLDS.thinLiquidityUsd / 1000}k of on-chain liquidity${versus(benchmark, (b) => pc(b))}.`,
    couldMean: [
      'Many early or small projects that never built depth',
      'Liquidity providers withdrawing from smaller markets',
      'Tokens that trade mainly on centralised venues or are issued without DEX pools',
    ],
    checkOnChain: [
      'Simulate a modest swap on the thinnest tokens to measure price impact',
      'Check recent liquidity removals in their main pools',
      'Confirm whether liquidity is locked and who controls it',
    ],
  },
  depthRatio: {
    title: 'Liquidity is shallow for the market cap',
    describe: ({ name, value, benchmark }) =>
      `The median ${name} token has on-chain liquidity worth ${smallPc(value)} of its market cap${versus(benchmark, smallPc)}.`,
    couldMean: [
      'Valuations that have run ahead of available depth',
      'Most trading happening off-chain or on centralised venues',
      'Liquidity providers pricing in higher risk',
    ],
    checkOnChain: [
      'Measure price impact for realistic trade sizes in the main pools',
      'Check how supply is distributed between large holders and pools',
      'Compare circulating supply figures with on-chain token supply',
    ],
  },
  liquidityChange: {
    title: 'Liquidity is leaving',
    describe: ({ name, value, n }) =>
      `On-chain liquidity across ${n} matched ${name} tokens is ${Math.abs(value * 100).toFixed(0)}% ${value < 0 ? 'lower' : 'higher'} than about 7 days ago.`,
    couldMean: [
      'Liquidity providers withdrawing or rotating elsewhere',
      'A price fall mechanically shrinking the value held in pools',
      'Migration to a new pool, DEX or token contract',
    ],
    checkOnChain: [
      'Inspect large liquidity removals in the top pools over the week',
      'Follow withdrawn funds to see whether they were redeployed on Solana',
      'Check announcements about pool or contract migrations',
    ],
  },
};

const CONFIDENCE_RANK = { Low: 0, Medium: 1, High: 2 };

function scoreComponent(key, spec, metrics, bench) {
  let value = metrics[key]?.value ?? null;
  let n = metrics[key]?.n ?? 0;
  if (key === 'relativeWeakness') {
    value = bench && isNumber(metrics.drawdown.value) && isNumber(bench.drawdown.value) ? metrics.drawdown.value - bench.drawdown.value : null;
    n = metrics.drawdown.n;
  } else if (key === 'relativeTurnover') {
    value = bench && isNumber(metrics.turnover.value) && bench.turnover.value > 0 ? metrics.turnover.value / bench.turnover.value : null;
    n = metrics.turnover.n;
  }
  const benchmark = bench && !spec.relative ? (bench[key]?.value ?? null) : null;
  return { key, value, benchmark, n, stress: ramp(value, spec.lo, spec.hi) };
}

/**
 * Scores one group of tokens. With `bench` null the group is the benchmark itself, so the two
 * components measured against the benchmark are dropped and the weights renormalised.
 */
export function scoreGroup({ key, name, tokens, bench = null, reference = null, historyTopN = THRESHOLDS.historyTopN }) {
  const metrics = groupMetrics(tokens, { reference, historyTopN });
  const indicators = {};
  const flags = [];
  const confidence = confidenceFor({
    tokens: tokens.length,
    onchainCoverage: metrics.coverage.onchain,
    historyCoverage: metrics.coverage.history,
  });

  for (const [indicatorKey, indicator] of Object.entries(THRESHOLDS.indicators)) {
    const components = Object.entries(indicator.components).map(([componentKey, spec]) => {
      const result = scoreComponent(componentKey, spec, metrics, bench);
      const available = result.stress !== null;
      const evidence = available
        ? FLAG_LIBRARY[componentKey].describe({ name, value: result.value, benchmark: result.benchmark, n: result.n, metrics, bench })
        : unavailableReason(componentKey, spec, bench, reference);
      return {
        key: componentKey,
        label: spec.label,
        metric: spec.metric,
        unit: spec.unit,
        weight: spec.weight,
        lo: spec.lo,
        hi: spec.hi,
        value: result.value,
        benchmark: result.benchmark,
        sampleSize: result.n,
        stress: result.stress,
        available,
        evidence,
      };
    });

    const stress = weightedMean(components.map((c) => [c.stress, c.weight]));
    const coverage = sum(components.filter((c) => c.available).map((c) => c.weight)) / sum(components.map((c) => c.weight));
    indicators[indicatorKey] = {
      key: indicatorKey,
      label: indicator.label,
      short: indicator.short,
      weight: indicator.weight,
      stress,
      score: stress === null ? null : Math.round(100 * (1 - stress)),
      coverage: round(coverage, 4),
      components,
    };

    for (const c of components) {
      if (!c.available || c.stress < THRESHOLDS.flagStress) continue;
      const library = FLAG_LIBRARY[c.key];
      const flagConfidence = c.sampleSize < THRESHOLDS.lowSampleSize && CONFIDENCE_RANK[confidence] > 0 ? 'Low' : confidence;
      flags.push({
        id: `${key}:${c.key}`,
        segmentKey: key,
        segmentName: name,
        indicator: indicatorKey,
        indicatorLabel: indicator.label,
        component: c.key,
        title: library.title,
        observation: c.evidence,
        couldMean: library.couldMean,
        checkOnChain: library.checkOnChain,
        confidence: flagConfidence,
        severity: c.stress,
        priority: c.stress * c.weight * indicator.weight,
        evidence: { value: c.value, benchmark: c.benchmark, unit: c.unit, stress: c.stress, sampleSize: c.sampleSize, lo: c.lo, hi: c.hi },
      });
    }
  }
  flags.sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id));

  const health = weightedMean(Object.values(indicators).map((i) => [i.score, i.weight]));
  const score = health === null ? null : Math.round(health);
  return {
    key,
    name,
    tokenCount: tokens.length,
    score,
    status: statusFor(score),
    confidence,
    coverage: { onchain: metrics.coverage.onchain, history: metrics.coverage.history },
    totals: metrics.totals,
    performance: performanceOf(tokens),
    indicators,
    flags,
    metrics,
  };
}

/** Recent price performance, and how much of the group is a single token. */
function performanceOf(tokens) {
  const priced = tokens.filter((t) => isNumber(t.change7d) && t.marketCap > 0);
  const largest = [...tokens].sort(byCapDesc)[0];
  const total = sum(tokens.map((t) => t.marketCap ?? 0));
  return {
    change7d: weightedMean(priced.map((t) => [Math.min(t.change7d, THRESHOLDS.maxTokenGainPct), t.marketCap])),
    samples7d: priced.length,
    leader: largest && total > 0 ? { symbol: largest.symbol, share: (largest.marketCap ?? 0) / total } : null,
  };
}

function unavailableReason(key, spec, bench, reference) {
  if (!bench && spec.relative) return 'Not used for the benchmark itself.';
  if (key === 'liquidityChange' && !reference) return 'Needs a snapshot from about 7 days ago. Dropped until history exists.';
  return 'Not enough data. Dropped, and its weight spread over the other components.';
}

export function concentrationOf(tokens, limit = 10) {
  const pooled = tokens
    .filter((t) => t.onchain?.liquidity > 0)
    .sort((a, b) => b.onchain.liquidity - a.onchain.liquidity);
  const total = sum(pooled.map((t) => t.onchain.liquidity));
  if (!(total > 0)) return null;
  const top = pooled.slice(0, limit).map((t) => ({ id: t.id, symbol: t.symbol, name: t.name, liquidity: t.onchain.liquidity, share: t.onchain.liquidity / total }));
  const rest = pooled.slice(limit);
  const restLiquidity = sum(rest.map((t) => t.onchain.liquidity));
  const index = hhi(pooled.map((t) => t.onchain.liquidity));
  return {
    totalLiquidity: total,
    tokensWithLiquidity: pooled.length,
    hhi: index,
    effectiveProjects: 1 / index,
    top,
    rest: { count: rest.length, liquidity: restLiquidity, share: restLiquidity / total },
  };
}

export function tokenRow(t) {
  const onchain = t.onchain;
  const liquidity = onchain?.liquidity ?? null;
  return {
    id: t.id,
    symbol: t.symbol,
    name: t.name,
    mint: t.mint,
    marketCap: t.marketCap,
    volume24h: t.volume24h,
    change7d: t.change7d,
    change30d: t.change30d,
    volumeTrend: hasUsableHistory(t) ? windowRatio(t.history.volumes, THRESHOLDS.volumeWindow.recentDays, THRESHOLDS.volumeWindow.totalDays) : null,
    liquidity,
    liquidityToMcap: isNumber(liquidity) && t.marketCap > 0 ? liquidity / t.marketCap : null,
    onchainVolume24h: onchain?.volume24h ?? null,
    trades24h: onchain?.trades24h ?? null,
    traders24h: onchain?.traders24h ?? null,
    topPool: onchain?.topPool ?? null,
    topPoolName: onchain?.topPoolName ?? null,
    thin: isNumber(liquidity) ? liquidity < THRESHOLDS.thinLiquidityUsd : null,
    dormant: isDormant(onchain),
  };
}

/** Scores the benchmark (the whole universe) and then every segment against it. */
export function scoreDataset(dataset, { reference = null } = {}) {
  const lookup = (ids) => ids.map((id) => dataset.tokens[id]).filter(Boolean);
  const benchmark = scoreGroup({
    key: 'benchmark',
    name: 'Solana universe',
    tokens: lookup(dataset.universeIds),
    reference,
    historyTopN: Number.POSITIVE_INFINITY,
  });

  const segments = dataset.segments.map((segment) => {
    const tokens = lookup(segment.tokenIds);
    const scored = scoreGroup({ key: segment.key, name: segment.name, tokens, bench: benchmark.metrics, reference });
    return {
      ...scored,
      categories: segment.categories,
      unresolved: segment.unresolved,
      concentration: concentrationOf(tokens),
      tokens: [...tokens].sort(byCapDesc).map(tokenRow),
    };
  });

  const statusCounts = Object.fromEntries([...THRESHOLDS.status.map((s) => s.label), 'No data'].map((label) => [label, 0]));
  for (const s of segments) statusCounts[s.status] += 1;

  return {
    benchmark,
    segments,
    ecosystem: {
      score: benchmark.score,
      status: benchmark.status,
      confidence: benchmark.confidence,
      tokenCount: benchmark.tokenCount,
      statusCounts,
    },
  };
}
