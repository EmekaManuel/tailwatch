// Segment detail.
import { h, api, usd, count, pct, formatValue, dateTime, day, isNum, statusIcon, statusPill, statusFor, confidenceChip, trendChip, verdictBadge, toast } from './ui.js';
import { state, hooks, link, navigate, segmentKey, flagName } from './core.js';
import { spider, historyChart, concentrationBar, stressBar } from './charts.js';
import { attestationBadge, unwatch } from './actions.js';
import { attribution } from './shell.js';

const $ = (id) => document.getElementById(id);
state.table = { sort: 'marketCap', dir: -1, query: '', all: false };

/* ---------- segment drawer ---------- */

function watchPanel(detail) {
  const { segment, watch } = detail;
  if (segment.key === 'benchmark' || state.data.app.readOnly) return null;
  const input = h('textarea', { rows: watch ? 1 : 2, maxlength: 500, id: 'watch-note', placeholder: 'What are you checking, and why? (optional)' });
  if (watch) input.value = watch.note;
  const save = async () => {
    try {
      await api('/api/watch', { method: 'POST', body: { key: segment.key, note: input.value } });
      toast(watch ? 'Note saved' : `${segment.name} marked as investigating`, 'ok');
      await hooks.load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };
  return h(
    'section',
    { class: `panel watch-panel ${watch ? 'watching' : ''}` },
    watch
      ? h('div', { class: 'row spread' }, h('h3', null, '◉ Under investigation'), verdictBadge(watch.verdict))
      : h('h3', null, 'Investigate this segment'),
    watch && h('p', null, `Flagged ${day(watch.flaggedAt)} at `, h('b', null, watch.baselineScore), '. Now ', h('b', null, watch.currentScore ?? '–'), ` (${watch.change > 0 ? '+' : ''}${watch.change ?? '–'}), ${watch.daysSince} days on.`),
    h('label', { for: 'watch-note', class: 'sr-only' }, 'Investigation note'),
    input,
    h('div', { class: 'row' }, h('button', { class: watch ? '' : 'primary', id: 'watch-button', onclick: save }, watch ? 'Save note' : 'Mark as investigating'), watch && h('button', { class: 'ghost', onclick: () => unwatch(segment.key) }, 'Stop watching'), watch && link('/watch', { class: 'button' }, 'Watchlist →')),
  );
}

function flagCard(flag, open) {
  const e = flag.evidence;
  return h(
    'article',
    { class: 'flag-card' },
    h('div', { class: 'row spread' }, h('h4', null, '⚑ ', flag.title), h('span', { class: 'row' }, h('span', { class: 'tag' }, flag.indicatorLabel), confidenceChip(flag.confidence))),
    h('p', { class: 'observation' }, flag.observation),
    h(
      'div',
      { class: 'evidence' },
      h('span', null, 'Value ', h('b', { class: 'num' }, formatValue(e.value, e.unit))),
      e.benchmark !== null && h('span', null, 'Benchmark ', h('b', { class: 'num' }, formatValue(e.benchmark, e.unit))),
      h('span', null, 'Stress ', h('b', { class: 'num' }, e.stress.toFixed(2)), ` (ramp ${formatValue(e.lo, e.unit)} → ${formatValue(e.hi, e.unit)})`),
      h('span', null, 'Samples ', h('b', { class: 'num' }, e.sampleSize)),
    ),
    h(
      'details',
      { open: open || null },
      h('summary', null, 'Possible explanations and on-chain checks'),
      h('div', { class: 'two' }, h('div', null, h('h5', null, 'Could mean'), h('ul', null, flag.couldMean.map((x) => h('li', null, x)))), h('div', null, h('h5', null, 'Check on-chain'), h('ul', { class: 'checks' }, flag.checkOnChain.map((x) => h('li', null, x))))),
    ),
  );
}

function breakdown(segment, threshold) {
  return h(
    'section',
    { class: 'panel' },
    h('h3', null, 'Indicator breakdown'),
    Object.values(segment.indicators).map((indicator) =>
      h(
        'div',
        { class: 'indicator' },
        h('div', { class: 'indicator-head' }, statusIcon(statusFor(indicator.score), 15), h('h4', null, indicator.label), h('strong', { class: 'num' }, indicator.score ?? 'n/a'), h('span', { class: 'muted small' }, `${Math.round(indicator.coverage * 100)}% of weight available`)),
        indicator.components.map((c) =>
          h(
            'div',
            { class: `component ${c.available ? '' : 'dropped'}` },
            h('div', { class: 'component-name' }, h('b', null, c.label), h('span', { class: 'muted small' }, `weight ${c.weight}`)),
            h('div', { class: 'component-value' }, h('span', { class: 'num' }, formatValue(c.value, c.unit)), h('span', { class: 'muted small' }, c.benchmark === null ? ' ' : `bench ${formatValue(c.benchmark, c.unit)}`)),
            stressBar(c, threshold),
            h('p', { class: 'component-evidence' }, c.evidence),
          ),
        ),
      ),
    ),
  );
}

const COLUMNS = [
  ['name', 'Token', (t) => t.name],
  ['marketCap', 'Market cap', (t) => t.marketCap],
  ['change7d', '7d', (t) => t.change7d],
  ['change30d', '30d', (t) => t.change30d],
  ['volumeTrend', 'Vol. trend', (t) => t.volumeTrend],
  ['liquidity', 'On-chain liq.', (t) => t.liquidity],
  ['liquidityToMcap', 'Liq ÷ mcap', (t) => t.liquidityToMcap],
  ['trades24h', 'Trades 24h', (t) => t.trades24h],
];
const PAGE_SIZE = 25;

function tokenTable(segment) {
  const demo = state.data.app.mode === 'demo';
  const body = h('tbody');
  const more = h('div', { class: 'row' });
  const head = h('tr');
  function paint() {
    const { sort, dir, query, all } = state.table;
    const getter = COLUMNS.find((c) => c[0] === sort)[2];
    const q = query.trim().toLowerCase();
    const rows = segment.tokens
      .filter((t) => !q || t.name.toLowerCase().includes(q) || t.symbol.toLowerCase().includes(q))
      .sort((a, b) => {
        const x = getter(a);
        const y = getter(b);
        if (x === null || x === undefined) return 1;
        if (y === null || y === undefined) return -1;
        return typeof x === 'string' ? x.localeCompare(y) * dir : (x - y) * dir;
      });
    const change = (v) => h('td', { class: `num ${v > 0 ? 'up' : v < 0 ? 'down' : ''}` }, pct(v));
    body.replaceChildren(
      ...rows.slice(0, all ? rows.length : PAGE_SIZE).map((t) => {
        const label = [h('b', null, t.symbol), h('span', { class: 'muted' }, t.name)];
        return h(
          'tr',
          null,
          h(
            'td',
            { class: 'token' },
            demo
              ? h('span', { class: 'token-link', title: 'Sample token: no CoinGecko page' }, label)
              : h('a', { class: 'token-link', href: `https://www.coingecko.com/en/coins/${encodeURIComponent(t.id)}`, target: '_blank', rel: 'noopener noreferrer', title: 'Open on CoinGecko' }, label, h('span', { class: 'ext' }, '↗')),
            t.thin && h('span', { class: 'tag thin', title: 'Under $50k of on-chain liquidity' }, 'thin'),
            t.dormant && h('span', { class: 'tag dormant', title: 'No trade in the top pool, or under $1k on-chain volume, in 24h' }, 'dormant'),
          ),
          h('td', { class: 'num' }, usd(t.marketCap)),
          change(t.change7d),
          change(t.change30d),
          h('td', { class: 'num' }, isNum(t.volumeTrend) ? `${t.volumeTrend.toFixed(2)}×` : '–'),
          h('td', { class: 'num' }, usd(t.liquidity)),
          h('td', { class: 'num' }, isNum(t.liquidityToMcap) ? `${(t.liquidityToMcap * 100).toFixed(2)}%` : '–'),
          h('td', { class: 'num', title: isNum(t.traders24h) ? `${t.traders24h} unique traders in the top pool` : 'No pool data' }, count(t.trades24h)),
        );
      }),
    );
    if (!rows.length) body.append(h('tr', null, h('td', { class: 'muted', colspan: COLUMNS.length }, q ? 'No token matches that filter.' : 'No tokens in this segment.')));
    head.replaceChildren(
      ...COLUMNS.map(([key, label]) =>
        h(
          'th',
          { 'aria-sort': sort === key ? (dir > 0 ? 'ascending' : 'descending') : 'none' },
          h('button', { onclick: () => ((state.table.dir = sort === key ? -dir : key === 'name' ? 1 : -1), (state.table.sort = key), paint()) }, label, sort === key ? (dir > 0 ? ' ▲' : ' ▼') : ''),
        ),
      ),
    );
    more.replaceChildren(
      h('span', { class: 'muted small' }, `Showing ${Math.min(rows.length, all ? rows.length : PAGE_SIZE)} of ${rows.length} tokens. “Trades 24h” counts the top pool.`),
      rows.length > PAGE_SIZE ? h('button', { class: 'ghost', onclick: () => ((state.table.all = !all), paint()) }, all ? 'Show fewer' : 'Show all') : '',
    );
  }
  paint();
  const search = h('input', { type: 'search', placeholder: 'Filter tokens', 'aria-label': 'Filter tokens', oninput: (e) => ((state.table.query = e.target.value), paint()) });
  search.value = state.table.query;
  return h('section', { class: 'panel' }, h('div', { class: 'row spread' }, h('h3', null, 'Tokens'), h('span', { class: 'row' }, search, h('a', { class: 'button', href: `/api/export/${segment.key}.csv` }, 'Export CSV'))), h('div', { class: 'scroll-x' }, h('table', { class: 'tokens' }, h('thead', null, head), body)), more);
}

function drawerContent(detail) {
  const { segment, benchmark, snapshot, history: scores, watch } = detail;
  const app = detail.app;
  const titles = Object.fromEntries(segment.flags.map((f) => [f.component, f.title]));
  const flagTitle = (id) => titles[id.split(':')[1]] ?? flagName(id);
  return [
    h(
      'div',
      { class: 'drawer-head' },
      h('div', { class: 'row spread' }, h('div', { class: 'row' }, h('h2', { id: 'drawer-title' }, segment.name), statusPill(segment.status), confidenceChip(segment.confidence)), h('button', { class: 'ghost close', onclick: () => navigate('/'), 'aria-label': 'Close' }, '✕')),
      h('div', { class: 'row spread' }, h('div', { class: 'row' }, attribution(app), h('span', { class: 'muted small' }, 'Indicators, not proof of on-chain activity or project health.')), h('span', { class: 'muted small' }, `Snapshot ${dateTime(snapshot.createdAt)}`)),
    ),
    h(
      'div',
      { class: 'drawer-body' },
      h(
        'div',
        { class: 'summary' },
        h('div', { class: 'big' }, h('strong', { class: 'num-big' }, segment.score ?? '–'), h('span', null, '/100')),
        h('div', null, trendChip(segment.trend, { long: true }), h('p', { class: 'muted small' }, `${count(segment.tokenCount)} tokens · ${Math.round(segment.coverage.onchain * 100)}% with on-chain data · ${Math.round(segment.coverage.history * 100)}% of market cap with 30-day history`), h('p', { class: 'muted small' }, `Market cap ${usd(segment.totals.marketCap)} · 24h volume ${usd(segment.totals.volume24h)} · on-chain liquidity ${usd(segment.totals.liquidity)}`)),
        h('div', { class: 'row export' }, h('a', { class: 'button primary', href: `/api/brief/${segment.key}?format=html`, target: '_blank', rel: 'noopener' }, 'Export brief ↗'), h('a', { class: 'button', href: `/api/brief/${segment.key}?format=md&download=1` }, '.md')),
      ),
      watchPanel(detail),
      h(
        'div',
        { class: 'chart-row' },
        h('section', { class: 'panel' }, h('h3', null, 'Shape against the benchmark'), spider(segment, benchmark)),
        h('section', { class: 'panel' }, h('h3', null, 'Score history'), historyChart(scores, { watchedSince: watch?.flaggedAt ?? null, flagTitle })),
      ),
      h('section', { class: 'panel' }, h('h3', null, `Flags (${segment.flags.length})`, h('span', { class: 'muted small' }, ' indicators worth investigating')), segment.flags.length ? segment.flags.map((f, i) => flagCard(f, i === 0)) : h('p', { class: 'muted' }, 'No component has reached the flag threshold in this snapshot.')),
      breakdown(segment, 0.6),
      segment.concentration && h('section', { class: 'panel' }, h('h3', null, 'Liquidity concentration'), concentrationBar(segment.concentration)),
      segment.tokens && tokenTable(segment),
      h(
        'section',
        { class: 'panel quiet' },
        h('p', { class: 'muted small' }, `Categories: ${(segment.categories ?? []).map((c) => c.name).join(', ') || 'whole universe'}.`, segment.unresolved?.length ? ` Unresolved and skipped: ${segment.unresolved.join(', ')}.` : ''),
        attestationBadge(snapshot.attestation, snapshot.id),
      ),
    ),
  ];
}

let lastFocus = null;
export async function syncDrawer() {
  const key = segmentKey();
  const root = $('drawer-root');
  if (!key) {
    if (root.childElementCount) {
      root.replaceChildren();
      document.body.classList.remove('drawer-open');
      lastFocus?.focus?.();
    }
    state.drawer = null;
    return;
  }
  const fresh = state.drawer?.key !== key;
  if (fresh) {
    lastFocus = document.activeElement;
    state.drawer = { key };
    Object.assign(state.table, { sort: 'marketCap', dir: -1, query: '', all: false });
    root.replaceChildren(h('div', { class: 'scrim', onclick: () => navigate('/') }), h('aside', { class: 'drawer', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'drawer-title' }, h('p', { class: 'muted loading' }, 'Loading segment…')));
    document.body.classList.add('drawer-open');
  }
  try {
    const detail = await api(`/api/segment/${encodeURIComponent(key)}`);
    if (segmentKey() !== key) return;
    const panel = root.querySelector('.drawer');
    const scroll = panel.scrollTop;
    panel.replaceChildren(...drawerContent(detail).filter(Boolean));
    panel.scrollTop = fresh ? 0 : scroll;
    if (fresh) panel.querySelector('.close')?.focus({ preventScroll: true });
  } catch (err) {
    toast(err.message, 'error');
    navigate('/');
  }
}

