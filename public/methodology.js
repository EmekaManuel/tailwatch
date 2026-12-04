// How every number is produced.
import { h, api, usd, formatValue } from './ui.js';

/* ---------- methodology ---------- */

export async function methodologyPage() {
  const m = await api('/api/methodology');
  const t = m.thresholds;
  const fmt = (v, unit) => formatValue(v, unit);
  const bands = t.status.map((b, i) => `${b.label} ${i === 0 ? `${b.min}+` : b.min === 0 ? `below ${t.status[i - 1].min}` : `${b.min}–${t.status[i - 1].min - 1}`}`);
  const table = (head, rows) => h('div', { class: 'scroll-x' }, h('table', { class: 'doc' }, h('thead', null, h('tr', null, head.map((x) => h('th', null, x)))), h('tbody', null, rows.map((r) => h('tr', null, r.map((c) => h('td', null, c)))))));
  const excluded = m.universe?.excludedSample?.filter((e) => e.reason === 'mostly-off-solana').slice(0, 8) ?? [];
  return h(
    'article',
    { class: 'methodology' },
    h('h1', null, 'Methodology'),
    h('p', { class: 'statement' }, m.app.disclaimer, ' A flag is an indicator that may suggest where to look. It is not a finding about any project.'),
    h('h2', null, 'How a score is built'),
    h('p', null, 'Each component maps a raw metric to a stress value with a linear ramp: 0 at the first number, 1 at the second, clamped. An indicator is 100 × (1 − weighted stress). Components without data are dropped and their weight is spread over the rest; coverage is shown beside the indicator.'),
    Object.values(t.indicators).map((i) => [
      h('h3', null, `${i.label} · ${Math.round(i.weight * 100)}% of health`, h('span', { class: 'muted' }, ` — ${i.meaning}`)),
      table(['Component', 'Metric', 'Stress ramp (0 → 1)', 'Weight'], Object.values(i.components).map((c) => [c.label, c.metric, `${fmt(c.lo, c.unit)} → ${fmt(c.hi, c.unit)}`, c.weight])),
    ]),
    h('h2', null, 'Rolling up'),
    h(
      'ul',
      null,
      h('li', null, 'Segment health is the weighted mean of the available indicators.'),
      h('li', null, `Status: ${bands.join(', ')}.`),
      h('li', null, `Confidence: High with at least ${t.confidence.high.tokens} tokens, ${t.confidence.high.onchainCoverage * 100}% on-chain coverage and ${t.confidence.high.historyCoverage * 100}% of market cap with history. Medium with at least ${t.confidence.medium.tokens} tokens and ${t.confidence.medium.onchainCoverage * 100}% on-chain coverage. Otherwise Low.`),
      h('li', null, `Trend: change against the snapshot nearest to ${t.trend.days} days ago (within ${t.trend.toleranceDays} days), Improving or Worsening at ±${t.trend.points} points.`),
      h('li', null, `A flag fires when a component's stress is ${t.flagStress} or higher. An alert is a new flag or a status change since the previous snapshot.`),
      h('li', null, `Watchlist verdicts compare with the baseline score: ±${t.watch.points} points.`),
      h('li', null, `Constants: “thin” is under ${usd(t.thinLiquidityUsd)} on-chain liquidity; “dormant” is no trade in the top pool or under ${usd(t.dormantVolumeUsd)} on-chain volume in 24h; breadth counts falls beyond ${Math.abs(t.breadthDropPct)}%; one token's gain counts for at most +${t.maxTokenGainPct}% in the weighted change; the volume trend uses the ${t.historyTopN} largest tokens per segment.`),
      h('li', null, 'The benchmark is the whole Solana universe scored the same way, without the two components that compare against the benchmark. The ecosystem score is the benchmark’s score.'),
    ),
    h('h2', null, 'Data sources'),
    m.app.mode === 'demo' && h('p', { class: 'statement' }, `${m.app.sampleNotice}: this instance uses a synthetic generator and calls none of the endpoints below.`),
    table(
      ['CoinGecko API endpoint', 'Used for', 'Cached'],
      [
        ['/coins/categories/list', 'Resolving segment categories by id or exact name', '24 h'],
        ['/coins/markets?category=…', 'Universe and segment members: market cap, volume, 24h, 7d and 30d change', '10 min'],
        ['/coins/list?include_platform=true', 'Solana mint addresses', '24 h'],
        ['/onchain/networks/solana/tokens/multi/{mints}?include=top_pools', 'On-chain liquidity, volume, supply value and top-pool trade counts', '10 min'],
        ['/coins/{id}/market_chart?days=31&interval=daily', '30-day volume history for the largest tokens', '6 h'],
      ],
    ),
    h('p', null, m.app.autoRefreshMinutes ? `This instance refreshes every ${m.app.autoRefreshMinutes} minutes, and on demand.` : 'This instance refreshes on demand.', m.stats?.apiCalls ? ` The latest refresh used ${m.stats.apiCalls} API calls (${m.stats.cacheHits} served from cache).` : ''),
    h('h2', null, 'Universe and cleaning'),
    h('ul', null, h('li', null, 'The universe is the Solana ecosystem category, plus members of the segment categories that have a Solana mint.'), h('li', null, 'Stablecoins and wrapped tokens are left out: their volume would swamp the benchmark.'), h('li', null, `Tokens of ${usd(t.universe.bridgedMinMarketCap)} or more whose supply on Solana is worth under ${t.universe.bridgedMinSupplyShare * 100}% of their market cap are left out as mostly living on another chain.`, excluded.length ? ` Largest in this snapshot: ${excluded.map((e) => e.symbol).join(', ')}.` : '')),
    m.segments.length > 0 && table(['Segment', 'Categories matched', 'Unresolved (skipped)'], m.segments.map((x) => [x.name, x.categories.map((c) => c.id).join(', ') || '–', x.unresolved.join(', ') || '–'])),
    h('h2', null, 'Calibration notes'),
    h('ul', null, h('li', null, 'On the first live run against the CoinGecko API (4 Dec 2026), across about 2,900 tokens, roughly 70% were dormant, thin, or down more than 20% over 30 days. Those three components sit near full stress for most segments, so differences between segments come mainly from the other nine.'), h('li', null, 'The ramps are kept at their specified starting values so that scores stay comparable. Compare a segment with the benchmark row before reading a single number on its own.'), h('li', null, 'The +200% cap on one token’s gain was added after a $0.1M token reporting +2,872,366% turned a falling segment’s weighted change strongly positive.')),
    h('h2', null, 'Attestation on Solana'),
    h('p', null, 'After a refresh the snapshot is serialised with sorted keys and fixed decimals, hashed with SHA-256, and the hash is sent to the SPL Memo program as ', h('code', null, 'chr:v1:<snapshotId>:<sha256>'), '. Verify recomputes the hash from the stored file and compares it with the transaction. This shows what was flagged and when, and that the stored record has not been edited since. It says nothing about whether the market data itself was right.'),
    h('h2', null, 'Known limits'),
    h('ul', null, m.limits.map((x) => h('li', null, x))),
  );
}

