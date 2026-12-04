// How every number is produced. Thresholds are read from the server, so this page cannot drift from the scoring.
import { h, api, usd, count, formatValue, statusPill, confidenceMeter, extLink } from './ui.js';

const SECTIONS = [
  ['scores', 'How a score is built'],
  ['indicators', 'Indicators and ramps'],
  ['thresholds', 'Thresholds'],
  ['sources', 'Data sources'],
  ['universe', 'Universe and cleaning'],
  ['calibration', 'Calibration notes'],
  ['attestation', 'Attestation on Solana'],
  ['limits', 'Known limits'],
];

const ENDPOINTS = [
  ['/coins/categories/list', 'Resolving segment categories by id or exact name', '24 h'],
  ['/coins/markets?category=…', 'Universe and segment members: market cap, volume, 24h, 7d and 30d change', '10 min'],
  ['/coins/list?include_platform=true', 'Solana mint addresses', '24 h'],
  ['/onchain/networks/solana/tokens/multi/{mints}?include=top_pools', 'On-chain liquidity, volume, supply value and top-pool trade counts', '10 min'],
  ['/coins/{id}/market_chart?days=31&interval=daily', '30-day volume history for the largest tokens', '6 h'],
];

const section = (id, ...body) => h('section', { id, class: 'doc-section', 'aria-labelledby': `${id}-title` }, h('h2', { id: `${id}-title` }, SECTIONS.find(([key]) => key === id)[1]), ...body);

const table = (head, rows, label) =>
  h(
    'div',
    { class: 'doc-table', tabindex: 0, role: 'region', 'aria-label': label },
    h('table', { class: 'doc' }, h('thead', null, h('tr', null, head.map((x) => h('th', { scope: 'col' }, x)))), h('tbody', null, rows.map((row) => h('tr', null, row.map((cell) => h('td', null, cell)))))),
  );

const formula = (lines) => h('pre', { class: 'formula', tabindex: 0 }, h('code', null, lines.join('\n')));
const mono = (text) => h('span', { class: 'num' }, text);
const bullets = (items) => h('ul', null, items.filter(Boolean).map((item) => h('li', null, item)));

function scores() {
  return section(
    'scores',
    h('p', null, 'Each component maps a raw metric to a stress value on a straight ramp. Indicators and health are weighted means of whatever has data.'),
    formula([
      'stress    = clamp((value − lo) ÷ (hi − lo), 0, 1)',
      'indicator = 100 × (1 − Σ(weight × stress) ÷ Σ weight)',
      'health    = Σ(indicator weight × indicator) ÷ Σ indicator weight',
    ]),
    h('p', null, 'lo is the value with no stress and hi the value with full stress, so lo is the larger number where less is worse. A component without data is dropped and its weight is spread over the rest. Each indicator shows how much of its weight had data.'),
    h('p', null, 'The benchmark is the whole Solana universe scored the same way, without the two components that compare against the benchmark. The ecosystem score is the benchmark’s score.'),
  );
}

function indicators(t) {
  return section(
    'indicators',
    Object.values(t.indicators).map((indicator) =>
      h(
        'div',
        { class: 'card doc-card' },
        h('div', { class: 'row spread' }, h('h3', null, indicator.label), h('span', { class: 'tag' }, `${Math.round(indicator.weight * 100)}% of health`)),
        h('p', { class: 'muted' }, indicator.meaning),
        table(
          ['Component', 'Metric', 'No stress → full stress', 'Weight'],
          Object.values(indicator.components).map((c) => [c.label, c.metric, mono(`${formatValue(c.lo, c.unit)} → ${formatValue(c.hi, c.unit)}`), mono(c.weight)]),
          `${indicator.label} components`,
        ),
      ),
    ),
  );
}

function thresholds(t) {
  const { status, confidence, trend, watch } = t;
  const range = (band, i) => (i === 0 ? `${band.min} – 100` : `${band.min} – ${status[i - 1].min - 1}`);
  const percent = (x) => `${x * 100}%`;
  return section(
    'thresholds',
    h(
      'div',
      { class: 'doc-pair' },
      table(['Status', 'Health score'], status.map((band, i) => [statusPill(band.label), mono(range(band, i))]), 'Status bands'),
      table(
        ['Confidence', 'Tokens', 'On-chain coverage', 'History coverage'],
        [
          [confidenceMeter('High'), mono(`≥ ${confidence.high.tokens}`), mono(`≥ ${percent(confidence.high.onchainCoverage)}`), mono(`≥ ${percent(confidence.high.historyCoverage)}`)],
          [confidenceMeter('Medium'), mono(`≥ ${confidence.medium.tokens}`), mono(`≥ ${percent(confidence.medium.onchainCoverage)}`), mono('any')],
          [confidenceMeter('Low'), mono('otherwise'), mono('–'), mono('–')],
        ],
        'Confidence levels',
      ),
    ),
    table(
      ['Rule', 'Value'],
      [
        ['A component becomes a flag at this stress or higher', mono(`≥ ${t.flagStress}`)],
        ['An alert is a new flag or a status change since the previous snapshot', mono('every refresh')],
        [`Trend: Improving or Worsening against the snapshot nearest ${trend.days} days ago (within ${trend.toleranceDays} days)`, mono(`± ${trend.points} points`)],
        ['Watchlist verdict against the baseline score', mono(`± ${watch.points} points`)],
        ['A token is “thin” under this much on-chain liquidity', mono(usd(t.thinLiquidityUsd))],
        ['A token is “dormant” with no trade in its top pool, or under this on-chain volume, in 24h', mono(usd(t.dormantVolumeUsd))],
        ['Breadth counts tokens that fell further than this over 30 days', mono(formatValue(t.breadthDropPct, 'pct'))],
        ['One token’s gain counts for at most this much in the weighted change', mono(`+${count(t.maxTokenGainPct)}%`)],
        ['Volume trend uses this many of the largest tokens per segment', mono(t.historyTopN)],
      ],
      'Other thresholds',
    ),
    h('p', null, '“Effective projects” is how many equal holders would produce the same concentration:'),
    formula(['effective projects = 1 ÷ Σ(share of segment liquidity)²']),
  );
}

function sources(m) {
  return section(
    'sources',
    m.app.mode === 'demo' && h('p', { class: 'statement sample' }, `${m.app.sampleNotice}: this instance uses a synthetic generator and calls none of the endpoints below.`),
    table(['CoinGecko API endpoint', 'Used for', 'Cached'], ENDPOINTS.map(([path, use, cached]) => [h('code', null, path), use, mono(cached)]), 'Endpoints'),
    h(
      'p',
      null,
      m.app.autoRefreshMinutes ? `This instance refreshes every ${m.app.autoRefreshMinutes} minutes, and on demand.` : 'This instance refreshes on demand.',
      m.stats?.apiCalls ? ` The latest refresh used ${count(m.stats.apiCalls)} API calls (${count(m.stats.cacheHits)} served from cache).` : '',
    ),
    h('p', null, extLink('https://docs.coingecko.com/', 'CoinGecko API documentation')),
  );
}

function universe(m) {
  const t = m.thresholds;
  const excluded = m.universe?.excludedSample?.filter((e) => e.reason === 'mostly-off-solana').slice(0, 8) ?? [];
  return section(
    'universe',
    bullets([
      'The universe is the Solana ecosystem category, plus members of the segment categories that have a Solana mint.',
      'Stablecoins and wrapped tokens are left out: their volume would swamp the benchmark.',
      `Tokens of ${usd(t.universe.bridgedMinMarketCap)} or more whose supply on Solana is worth under ${t.universe.bridgedMinSupplyShare * 100}% of their market cap are left out as mostly living on another chain.${excluded.length ? ` Largest in this snapshot: ${excluded.map((e) => e.symbol).join(', ')}.` : ''}`,
    ]),
    m.segments.length > 0 &&
      table(['Segment', 'Categories matched', 'Not found (skipped)'], m.segments.map((x) => [x.name, x.categories.map((c) => c.id).join(', ') || '–', x.unresolved.join(', ') || '–']), 'Segments and their categories'),
  );
}

const calibration = () =>
  section(
    'calibration',
    bullets([
      'On the first live run against the CoinGecko API (4 Dec 2026), across about 2,900 tokens, roughly 70% were dormant, thin, or down more than 20% over 30 days. Those three components sit near full stress for most segments, so differences between segments come mainly from the other nine.',
      'The ramps are kept at their specified starting values so that scores stay comparable. Compare a segment with the benchmark row before reading a single number on its own.',
      'The +200% cap on one token’s gain was added after a $0.1M token reporting +2,872,366% turned a falling segment’s weighted change strongly positive.',
    ]),
  );

const attestation = () =>
  section(
    'attestation',
    h('p', null, 'After a refresh the snapshot is serialised with sorted keys and fixed decimals, hashed, and the hash is sent to the SPL Memo program.'),
    formula(['memo = "chr:v1:" + snapshotId + ":" + sha256(canonical JSON)', 'check: npm run verify -- <snapshotId>']),
    h('p', null, 'Verify recomputes the hash from the stored file and compares it with the transaction. This shows what was flagged and when, and that the stored record has not been edited since. It says nothing about whether the market data itself was right.'),
  );

/** Marks the section being read in the table of contents. */
function follow(links, parts) {
  const visible = new Set();
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) entry.isIntersecting ? visible.add(entry.target.id) : visible.delete(entry.target.id);
      const current = SECTIONS.find(([id]) => visible.has(id))?.[0];
      if (!current) return;
      for (const a of links) a.toggleAttribute('aria-current', a.hash === `#${current}`);
    },
    { rootMargin: '-140px 0px -55% 0px' },
  );
  for (const part of parts) observer.observe(part);
}

export async function methodologyPage() {
  const m = await api('/api/methodology');
  const links = SECTIONS.map(([id, title]) => h('a', { href: `#${id}`, id: `toc-${id}` }, title));
  const parts = [scores(), indicators(m.thresholds), thresholds(m.thresholds), sources(m), universe(m), calibration(), attestation(), section('limits', bullets(m.limits))];
  follow(links, parts);
  return h(
    'div',
    { class: 'method' },
    h('nav', { class: 'toc', 'aria-label': 'On this page' }, h('span', { class: 'label' }, 'On this page'), links),
    h(
      'article',
      { class: 'method-body' },
      h('h1', null, 'Methodology'),
      h('p', { class: 'statement' }, m.app.disclaimer, ' A flag is an indicator that may suggest where to look. It is not a finding about any project.'),
      parts,
    ),
  );
}
