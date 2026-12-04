import test from 'node:test';
import assert from 'node:assert/strict';
import { THRESHOLDS, FLAG_LIBRARY, INDICATOR_KEYS, scoreGroup, scoreDataset, groupMetrics, statusFor, confidenceFor, trendFor, isDormant, concentrationOf, tokenRow } from '../src/score.js';
import { token, flatVolumes, datasetOf } from './helpers.js';

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);
const comp = (group, indicator, key) => group.indicators[indicator].components.find((c) => c.key === key);
const many = (n, make) => Array.from({ length: n }, (_, i) => token(make(i)));

// A calm benchmark: flat prices, steady volume, turnover 0.1.
const calm = () => scoreGroup({ key: 'benchmark', name: 'Solana universe', tokens: many(20, () => ({ volumes: flatVolumes(10, 10) })) });

test('weights match the spec and sum to 1', () => {
  close(INDICATOR_KEYS.reduce((a, k) => a + THRESHOLDS.indicators[k].weight, 0), 1);
  for (const indicator of Object.values(THRESHOLDS.indicators)) {
    close(Object.values(indicator.components).reduce((a, c) => a + c.weight, 0), 1);
    for (const key of Object.keys(indicator.components)) assert.ok(FLAG_LIBRARY[key], `flag text for ${key}`);
  }
});

test('value: drawdown is market-cap weighted and ramps from 0% to -40%', () => {
  const g = scoreGroup({ key: 's', name: 'S', tokens: [token({ cap: 3e6, d30: -40 }), token({ cap: 1e6, d30: 0 })], bench: calm().metrics });
  close(comp(g, 'value', 'drawdown').value, -30);
  close(comp(g, 'value', 'drawdown').stress, 0.75);
});

test('value: one runaway gainer cannot swamp the weighted change', () => {
  const g = scoreGroup({ key: 's', name: 'S', tokens: [token({ cap: 9e6, d30: -50 }), token({ cap: 1e6, d30: 2_800_000 })] });
  close(comp(g, 'value', 'drawdown').value, 0.9 * -50 + 0.1 * THRESHOLDS.maxTokenGainPct);
});

test('value: relative weakness is measured in percentage points against the benchmark', () => {
  const bench = scoreGroup({ key: 'benchmark', name: 'B', tokens: many(4, () => ({ d30: -5 })) }).metrics;
  const g = scoreGroup({ key: 's', name: 'S', tokens: many(4, () => ({ d30: -17.5 })), bench });
  close(comp(g, 'value', 'relativeWeakness').value, -12.5);
  close(comp(g, 'value', 'relativeWeakness').stress, 0.5);
});

test('value: breadth counts tokens down more than 20%, strictly', () => {
  const g = scoreGroup({ key: 's', name: 'S', tokens: [token({ d30: -20 }), token({ d30: -21 }), token({ d30: 5 }), token({ d30: -90 })] });
  close(comp(g, 'value', 'breadth').value, 0.5);
  close(comp(g, 'value', 'breadth').stress, 0.5);
});

test('activity: volume trend sums the largest tokens and needs 30 days', () => {
  const tokens = [token({ cap: 5e6, volumes: flatVolumes(100, 70) }), token({ cap: 4e6, volumes: flatVolumes(100, 70) }), token({ cap: 3e6, volumes: [1, 2, 3] })];
  const g = scoreGroup({ key: 's', name: 'S', tokens });
  const c = comp(g, 'activity', 'volumeTrend');
  close(c.value, 0.7);
  close(c.stress, 0.5);
  assert.equal(c.sampleSize, 2);
  close(g.coverage.history, 9 / 12);
  const topOnly = groupMetrics(tokens, { historyTopN: 1 });
  assert.equal(topOnly.volumeTrend.n, 1);
});

test('activity: relative turnover compares with the benchmark and is dropped for the benchmark', () => {
  const bench = calm();
  assert.equal(comp(bench, 'activity', 'relativeTurnover').available, false);
  assert.equal(comp(bench, 'value', 'relativeWeakness').available, false);
  const g = scoreGroup({ key: 's', name: 'S', tokens: many(3, () => ({ cap: 1e6, vol: 65_000 })), bench: bench.metrics });
  close(comp(g, 'activity', 'relativeTurnover').value, 0.65);
  close(comp(g, 'activity', 'relativeTurnover').stress, 0.5);
});

test('activity: dormant means no trade in 24h or under $1k volume, among tokens with on-chain data', () => {
  assert.equal(isDormant({ trades24h: 0, volume24h: 5000 }), true);
  assert.equal(isDormant({ trades24h: 9, volume24h: 999 }), true);
  assert.equal(isDormant({ trades24h: 9, volume24h: 1000 }), false);
  assert.equal(isDormant({ trades24h: null, volume24h: 2000 }), false);
  assert.equal(isDormant({ trades24h: null, volume24h: null }), null);
  assert.equal(isDormant(null), null);
  const tokens = [token({ trades: 0 }), token({ onVol: 10 }), token({}), token({}), token({}), token({ onchain: null })];
  const c = comp(scoreGroup({ key: 's', name: 'S', tokens }), 'activity', 'dormantShare');
  close(c.value, 0.4);
  assert.equal(c.sampleSize, 5);
});

test('concentration: HHI, top-3 share, volume HHI and effective number of projects', () => {
  const tokens = [token({ liq: 600, vol: 1 }), token({ liq: 200, vol: 1 }), token({ liq: 100, vol: 1 }), token({ liq: 100, vol: 1 })];
  const g = scoreGroup({ key: 's', name: 'S', tokens });
  close(comp(g, 'concentration', 'liquidityHhi').value, 0.42);
  close(comp(g, 'concentration', 'top3Share').value, 0.9);
  close(comp(g, 'concentration', 'volumeHhi').value, 0.25);
  const bar = concentrationOf(tokens, 2);
  close(bar.effectiveProjects, 1 / 0.42);
  assert.equal(bar.top.length, 2);
  assert.equal(bar.rest.count, 2);
  close(bar.rest.share, 0.2);
});

test('depth: thin share, median depth ratio and liquidity change on matched tokens', () => {
  const tokens = [token({ cap: 1e6, liq: 10_000 }), token({ cap: 1e6, liq: 60_000 }), token({ cap: 1e6, liq: 2_000 })];
  const reference = { id: 'r', liquidity: { [tokens[0].id]: 20_000, [tokens[1].id]: 80_000, gone: 5e9 } };
  const g = scoreGroup({ key: 's', name: 'S', tokens, reference });
  close(comp(g, 'depth', 'thinShare').value, 2 / 3);
  close(comp(g, 'depth', 'depthRatio').value, 0.01);
  close(comp(g, 'depth', 'depthRatio').stress, (0.02 - 0.01) / 0.018);
  const change = comp(g, 'depth', 'liquidityChange');
  close(change.value, -0.3);
  close(change.stress, 0.75);
  assert.equal(change.sampleSize, 2);
});

test('missing components are dropped, weights renormalised and coverage reported', () => {
  const g = scoreGroup({ key: 's', name: 'S', tokens: many(4, () => ({ liq: 200_000, cap: 1e6 })) });
  const depth = g.indicators.depth;
  assert.equal(comp(g, 'depth', 'liquidityChange').available, false);
  assert.match(comp(g, 'depth', 'liquidityChange').evidence, /7 days ago/);
  close(depth.coverage, 0.7);
  assert.equal(depth.score, 100);
});

test('with no on-chain data at all, on-chain indicators are absent and health uses the rest', () => {
  const g = scoreGroup({ key: 's', name: 'S', tokens: many(5, () => ({ onchain: null, d30: -40, volumes: flatVolumes(100, 100) })) });
  assert.equal(g.indicators.depth.score, null);
  assert.equal(g.indicators.depth.coverage, 0);
  assert.equal(g.coverage.onchain, 0);
  assert.equal(g.confidence, 'Low');
  const expected = (g.indicators.value.score * 0.3 + g.indicators.activity.score * 0.3 + g.indicators.concentration.score * 0.2) / 0.8;
  assert.equal(g.score, Math.round(expected));
});

test('single-token segment: fully concentrated, low confidence', () => {
  const g = scoreGroup({ key: 's', name: 'S', tokens: [token({})] });
  close(comp(g, 'concentration', 'liquidityHhi').value, 1);
  assert.equal(g.indicators.concentration.score, 0);
  assert.equal(g.confidence, 'Low');
  assert.ok(g.flags.every((f) => f.confidence === 'Low'));
});

test('all-zero volume does not divide by zero', () => {
  const tokens = many(10, () => ({ vol: 0, onVol: 0, trades: 0, volumes: Array(31).fill(0) }));
  const g = scoreGroup({ key: 's', name: 'S', tokens, bench: calm().metrics });
  assert.equal(comp(g, 'activity', 'volumeTrend').available, false);
  assert.equal(comp(g, 'concentration', 'volumeHhi').available, false);
  close(comp(g, 'activity', 'relativeTurnover').value, 0);
  assert.equal(comp(g, 'activity', 'dormantShare').stress, 1);
  assert.equal(g.indicators.activity.score, 0);
  assert.ok(Number.isFinite(g.score));
});

test('an empty segment reports no data instead of a score', () => {
  const g = scoreGroup({ key: 's', name: 'S', tokens: [] });
  assert.equal(g.score, null);
  assert.equal(g.status, 'No data');
  assert.equal(g.flags.length, 0);
  assert.equal(concentrationOf([]), null);
});

test('status, confidence and trend boundaries', () => {
  assert.deepEqual([100, 70, 69, 50, 49, 35, 34, 0, null].map(statusFor), ['Healthy', 'Healthy', 'Watch', 'Watch', 'Weakening', 'Weakening', 'Stressed', 'Stressed', 'No data']);
  assert.equal(confidenceFor({ tokens: 15, onchainCoverage: 0.6, historyCoverage: 0.5 }), 'High');
  assert.equal(confidenceFor({ tokens: 15, onchainCoverage: 0.6, historyCoverage: 0.49 }), 'Medium');
  assert.equal(confidenceFor({ tokens: 8, onchainCoverage: 0.3, historyCoverage: 0 }), 'Medium');
  assert.equal(confidenceFor({ tokens: 7, onchainCoverage: 1, historyCoverage: 1 }), 'Low');
  assert.equal(confidenceFor({ tokens: 100, onchainCoverage: 0.29, historyCoverage: 1 }), 'Low');
  assert.equal(trendFor(60, 55).label, 'Improving');
  assert.equal(trendFor(60, 56).label, 'Stable');
  assert.equal(trendFor(50, 55).label, 'Worsening');
  assert.equal(trendFor(50, null), null);
});

test('flags fire at stress 0.6 and carry evidence, hypotheses, checks and confidence', () => {
  const tokens = many(16, () => ({ d30: -24, volumes: flatVolumes(100, 54), liq: 200_000 }));
  const g = scoreGroup({ key: 'depin', name: 'DePIN', tokens, bench: calm().metrics });
  const drawdown = g.flags.find((f) => f.id === 'depin:drawdown');
  assert.ok(drawdown, 'stress 0.6 fires');
  close(drawdown.severity, 0.6);
  const volume = g.flags.find((f) => f.id === 'depin:volumeTrend');
  assert.equal(volume.observation, '7-day trading volume for the top 8 DePIN tokens is 46% below their prior-3-week average.');
  assert.ok(volume.couldMean.length >= 3 && volume.checkOnChain.length >= 3);
  assert.equal(volume.confidence, 'High');
  assert.ok(!g.flags.some((f) => f.id === 'depin:dormantShare'));
  const priorities = g.flags.map((f) => f.priority);
  assert.deepEqual(priorities, [...priorities].sort((a, b) => b - a));
});

test('no flag below the threshold', () => {
  const g = scoreGroup({ key: 's', name: 'S', tokens: many(16, () => ({ d30: -23.9, liq: 200_000 })) });
  assert.ok(!g.flags.some((f) => f.component === 'drawdown'));
});

test('token rows mark thin and dormant tokens', () => {
  const row = tokenRow(token({ cap: 2e6, liq: 20_000, trades: 0, volumes: flatVolumes(10, 5) }));
  assert.equal(row.thin, true);
  assert.equal(row.dormant, true);
  close(row.liquidityToMcap, 0.01);
  close(row.volumeTrend, 0.5);
  const bare = tokenRow(token({ onchain: null }));
  assert.equal(bare.thin, null);
  assert.equal(bare.liquidity, null);
});

test('scoreDataset scores the benchmark, each segment against it, and counts statuses', () => {
  const dataset = datasetOf({
    good: many(16, () => ({ d30: 10, liq: 500_000, cap: 2e6, volumes: flatVolumes(10, 12) })),
    bad: many(16, () => ({ d30: -45, liq: 1_000, cap: 2e6, vol: 100, onVol: 0, trades: 0, volumes: flatVolumes(100, 20) })),
    none: [],
  });
  const out = scoreDataset(dataset);
  const [good, bad, none] = out.segments;
  assert.ok(good.score > bad.score);
  assert.equal(good.status, 'Healthy');
  assert.equal(bad.status, 'Stressed');
  assert.equal(none.status, 'No data');
  assert.equal(out.ecosystem.score, out.benchmark.score);
  assert.equal(out.ecosystem.statusCounts.Healthy, 1);
  assert.equal(out.ecosystem.statusCounts.Stressed, 1);
  assert.equal(out.ecosystem.statusCounts['No data'], 1);
  assert.equal(bad.tokens.length, 16);
});
