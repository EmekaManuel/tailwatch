// The segment sheet, deep linked at /segment/:key. It repaints in place, keeping the tab, scroll and focus.
import {
  h, usd, count, pct, signed, formatValue, dateTime, day, isNum, STATUS, statusIcon, statusPill, statusFor, confidenceChip,
  trendChip, verdictBadge, scoreRing, card, stat, stateCard, skeleton, skeletonRows, dropdown, extLink, setBusy, toast,
} from './ui.js';
import { state, link, navigate, segmentKey, segmentDetail, flagName } from './core.js';
import { openLayer, openDialog } from './overlay.js';
import { spider, historyChart, concentrationBar, stressBar } from './charts.js';
import { attestationBadge, saveWatch, unwatch } from './actions.js';
import { provenance } from './shell.js';

/** Components at or above this stress become flags. Mirrors the server's threshold. */
const FLAG_THRESHOLD = 0.6;
const PAGE_SIZE = 25;
const TABS = [
  ['overview', 'Overview'],
  ['flags', 'Flags'],
  ['indicators', 'Indicators'],
  ['tokens', 'Tokens'],
];

let sheet = null; // { key, layer, tab, folds, table, detail, intro }

const close = () => navigate('/');
const closeButton = () => h('button', { type: 'button', class: 'icon-btn close', id: 'sheet-close', 'aria-label': 'Close segment', title: 'Close (Esc)', onclick: close }, '✕');

/* ---------- header ---------- */

function noteDialog(segment, watch) {
  const input = h('textarea', { id: 'watch-note', rows: 4, maxlength: 500, placeholder: 'What are you checking, and why? (optional)', 'aria-label': 'Investigation note' });
  input.value = watch?.note ?? '';
  const problem = h('p', { class: 'form-error', role: 'alert' });
  const save = async () => {
    setBusy(submit, true, 'Saving');
    problem.textContent = '';
    try {
      await saveWatch(segment.key, input.value);
      dialog.close();
      toast(watch ? 'Note saved.' : `${segment.name} marked as investigating.`, 'ok');
    } catch (err) {
      setBusy(submit, false, 'Save');
      problem.textContent = `Not saved. ${err.message}`;
    }
  };
  const submit = h('button', { type: 'button', class: 'primary', id: 'watch-save', onclick: save }, h('span', { class: 'btn-label' }, 'Save'));
  input.addEventListener('keydown', (e) => (e.metaKey || e.ctrlKey) && e.key === 'Enter' && save());
  const dialog = openDialog(watch ? `Note on ${segment.name}` : `Mark ${segment.name} as investigating`, {
    cls: 'note',
    foot: provenance(state.data.app),
    body: [
      !watch && h('p', { class: 'muted' }, `Today’s score of ${segment.score} becomes the baseline, so later snapshots show whether the segment recovers.`),
      input,
      problem,
      h('div', { class: 'row end' }, h('button', { type: 'button', class: 'ghost', onclick: () => dialog.close() }, 'Cancel'), submit),
    ],
  });
  input.focus();
}

function sheetActions({ segment, watch }) {
  const { app } = state.data;
  const key = segment.key;
  return h(
    'div',
    { class: 'sheet-actions' },
    !app.readOnly &&
      key !== 'benchmark' &&
      h('button', { type: 'button', class: watch ? '' : 'primary', id: 'watch-button', onclick: () => noteDialog(segment, watch) }, watch ? 'Edit note' : 'Mark as investigating'),
    dropdown('Export', [
      { label: 'Segment brief', note: 'Printable report', href: `/api/brief/${key}?format=html`, external: true },
      { label: 'Markdown', note: 'Download the brief as .md', href: `/api/brief/${key}?format=md&download=1` },
      key !== 'benchmark' && { label: 'CSV', note: 'Every token in this segment', href: `/api/export/${key}.csv` },
    ]),
    closeButton(),
  );
}

function selectTab(id, { focus = true } = {}) {
  sheet.tab = id;
  paint(sheet.detail, { top: true });
  if (focus) document.getElementById(`tab-${id}`)?.focus({ preventScroll: true });
}

function tabList(segment) {
  const counts = { flags: segment.flags.length, tokens: segment.tokenCount };
  return h(
    'div',
    {
      class: 'tabs',
      role: 'tablist',
      'aria-label': 'Segment detail',
      onkeydown: (e) => {
        const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
        if (!step) return;
        e.preventDefault();
        const at = TABS.findIndex(([id]) => id === sheet.tab);
        selectTab(TABS[(at + step + TABS.length) % TABS.length][0]);
      },
    },
    TABS.map(([id, label]) =>
      h(
        'button',
        { type: 'button', role: 'tab', id: `tab-${id}`, 'aria-selected': String(sheet.tab === id), 'aria-controls': 'sheet-panel', tabindex: sheet.tab === id ? 0 : -1, onclick: () => selectTab(id) },
        label,
        id in counts && h('span', { class: 'badge' }, counts[id]),
      ),
    ),
  );
}

const header = (detail) =>
  h(
    'div',
    { class: 'sheet-head' },
    provenance(state.data.app),
    h(
      'div',
      { class: 'sheet-title' },
      h('h2', { id: 'sheet-title' }, detail.segment.name),
      statusPill(detail.segment.status),
      confidenceChip(detail.segment.confidence),
      sheetActions(detail),
    ),
    tabList(detail.segment),
  );

/* ---------- overview ---------- */

function summary({ segment, snapshot }) {
  const change = segment.performance?.change7d;
  const share = (x) => `${Math.round(x * 100)}%`;
  return card(
    { class: 'summary' },
    scoreRing(segment.score, segment.status, { size: 104, count: sheet.intro, label: `${segment.name} health` }),
    h(
      'div',
      { class: 'summary-text' },
      trendChip(segment.trend, { long: true }),
      h(
        'div',
        { class: 'stats' },
        isNum(change) && stat('7d price', h('strong', { class: `num ${change > 0 ? 'up' : change < 0 ? 'down' : ''}` }, pct(change)), 'cap-weighted'),
        stat('Market cap', h('strong', { class: 'num' }, usd(segment.totals.marketCap))),
        stat('24h volume', h('strong', { class: 'num' }, usd(segment.totals.volume24h))),
        stat('On-chain liquidity', h('strong', { class: 'num' }, usd(segment.totals.liquidity))),
      ),
      h('p', { class: 'hint' }, `${count(segment.tokenCount)} tokens · ${share(segment.coverage.onchain)} with on-chain data · ${share(segment.coverage.history)} of market cap with 30-day history · snapshot ${dateTime(snapshot.createdAt)}`),
    ),
  );
}

function watchCard({ segment, watch }) {
  if (!watch) return null;
  return h(
    'section',
    { class: 'card investigating' },
    h(
      'div',
      { class: 'card-head' },
      h('div', { class: 'row' }, h('h2', null, 'Under investigation'), verdictBadge(watch.verdict)),
      h('div', { class: 'row' }, !state.data.app.readOnly && h('button', { type: 'button', class: 'small danger', onclick: () => unwatch(segment.key) }, 'Stop watching'), link('/watch', { class: 'button small' }, 'Open watchlist →')),
    ),
    h(
      'p',
      null,
      `Flagged ${day(watch.flaggedAt)} at `,
      h('b', { class: 'num' }, watch.baselineScore),
      '. Now ',
      h('b', { class: 'num' }, watch.currentScore ?? '–'),
      isNum(watch.change) && h('span', { class: 'muted' }, ` (${signed(watch.change)})`),
      `, ${watch.daysSince} day${watch.daysSince === 1 ? '' : 's'} on.`,
    ),
    watch.note && h('blockquote', null, watch.note),
  );
}

function topFlags(segment) {
  if (!segment.flags.length) return null;
  const open = (flag) => {
    sheet.folds.add(`${flag.id}:could`);
    selectTab('flags', { focus: false });
    document.getElementById(`flag-${flag.component}`)?.scrollIntoView({ block: 'start' });
    document.getElementById(`flag-${flag.component}`)?.focus({ preventScroll: true });
  };
  return card(
    {
      title: 'Worth investigating first',
      class: 'top-flags',
      actions: h('button', { type: 'button', class: 'small', id: 'all-flags', onclick: () => selectTab('flags') }, `All ${segment.flags.length} flag${segment.flags.length === 1 ? '' : 's'} →`),
    },
    h(
      'ul',
      null,
      segment.flags.slice(0, 3).map((flag) =>
        h('li', null, h('button', { type: 'button', class: 'top-flag', id: `top-${flag.component}`, onclick: () => open(flag) }, h('b', null, flag.title), h('span', null, flag.observation))),
      ),
    ),
  );
}

function overview(detail) {
  const { segment, benchmark, history, watch } = detail;
  const titles = Object.fromEntries(segment.flags.map((f) => [f.component, f.title]));
  const flagTitle = (id) => titles[id.split(':')[1]] ?? flagName(id);
  return [
    summary(detail),
    watchCard(detail),
    h(
      'div',
      { class: `chart-row ${sheet.intro ? 'draw' : ''}` },
      card({ title: 'Shape against the benchmark' }, spider(segment, benchmark)),
      card({ title: 'Score history' }, historyChart(history, { watchedSince: watch?.flaggedAt ?? null, flagTitle })),
    ),
    segment.concentration && card({ title: 'Liquidity concentration' }, concentrationBar(segment.concentration)),
    topFlags(segment),
  ];
}

/* ---------- flags ---------- */

function fold(id, label, items, cls = '') {
  const node = h('details', { class: 'fold', open: sheet.folds.has(id) }, h('summary', { id: `fold-${id}` }, label), h('ul', { class: cls }, items.map((x) => h('li', null, x))));
  node.addEventListener('toggle', () => (node.open ? sheet.folds.add(id) : sheet.folds.delete(id)));
  return node;
}

function flagCard(flag) {
  const e = flag.evidence;
  const fact = (label, value) => h('div', null, h('dt', null, label), h('dd', { class: 'num' }, value));
  return h(
    'article',
    { class: 'card flag-card', id: `flag-${flag.component}`, tabindex: -1 },
    h('div', { class: 'row spread' }, h('h3', null, flag.title), h('div', { class: 'row' }, h('span', { class: 'tag' }, flag.indicatorLabel), confidenceChip(flag.confidence))),
    h('p', { class: 'observation' }, flag.observation),
    h(
      'dl',
      { class: 'evidence' },
      fact('Value', formatValue(e.value, e.unit)),
      e.benchmark !== null && fact('Benchmark', formatValue(e.benchmark, e.unit)),
      fact('Stress', e.stress.toFixed(2)),
      fact('Ramp', `${formatValue(e.lo, e.unit)} → ${formatValue(e.hi, e.unit)}`),
      fact('Samples', count(e.sampleSize)),
    ),
    h('div', { class: 'folds' }, fold(`${flag.id}:could`, 'Could mean', flag.couldMean), fold(`${flag.id}:check`, 'Check on-chain', flag.checkOnChain, 'checks')),
  );
}

const flags = ({ segment }) =>
  segment.flags.length
    ? [h('p', { class: 'hint' }, 'Each flag is an indicator that may suggest weakness. None of them is a conclusion on its own.'), ...segment.flags.map(flagCard)]
    : [stateCard({ title: 'No flags in this snapshot', body: 'No component has reached the flag threshold.' })];

/* ---------- indicators ---------- */

function component(c) {
  return h(
    'div',
    { class: `component ${c.available ? '' : 'dropped'}` },
    h('div', { class: 'component-name' }, h('b', null, c.label), h('span', { class: 'hint' }, `weight ${c.weight}`)),
    h('div', { class: 'component-value' }, h('strong', { class: 'num' }, formatValue(c.value, c.unit)), h('span', { class: 'hint' }, c.benchmark === null ? 'no benchmark' : ['benchmark ', h('span', { class: 'num' }, formatValue(c.benchmark, c.unit))])),
    stressBar(c, FLAG_THRESHOLD),
    h('p', { class: 'component-evidence' }, c.evidence),
  );
}

const indicators = ({ segment }) => [
  h('p', { class: 'hint' }, `Stress runs from 0 to 1. The tick at ${FLAG_THRESHOLD} is where a component becomes a flag. Scores are 100 × (1 − stress).`),
  ...Object.values(segment.indicators).map((indicator) => {
    const status = statusFor(indicator.score);
    return card(
      { class: `indicator ${STATUS[status].cls}` },
      h(
        'div',
        { class: 'indicator-head' },
        statusIcon(status, 14),
        h('h3', null, indicator.label),
        h('strong', { class: 'num' }, indicator.score ?? 'n/a'),
        h('span', { class: 'hint coverage' }, `${Math.round(indicator.coverage * 100)}% of weight available`),
      ),
      indicator.components.map(component),
    );
  }),
];

/* ---------- tokens ---------- */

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

function tokenRow(token) {
  const demo = state.data.app.mode === 'demo';
  const names = [h('b', null, token.symbol), h('span', null, token.name)];
  const change = (v) => h('td', { class: `num ${v > 0 ? 'up' : v < 0 ? 'down' : ''}` }, pct(v));
  const anchor = demo ? null : extLink(`https://www.coingecko.com/en/coins/${encodeURIComponent(token.id)}`, names, { class: 'token-name', title: 'Open on CoinGecko' });
  return h(
    'tr',
    anchor ? { class: 'linked', onclick: (e) => !e.target.closest('a') && anchor.click() } : { title: 'Sample token: it has no CoinGecko page' },
    h(
      'th',
      { scope: 'row' },
      h(
        'div',
        { class: 'token' },
        anchor ?? h('span', { class: 'token-name' }, names),
        token.thin && h('span', { class: 'tag thin', title: 'Under $50k of on-chain liquidity' }, 'thin'),
        token.dormant && h('span', { class: 'tag dormant', title: 'No trade in the top pool, or under $1k on-chain volume, in 24h' }, 'dormant'),
      ),
    ),
    h('td', { class: 'num' }, usd(token.marketCap)),
    change(token.change7d),
    change(token.change30d),
    h('td', { class: 'num' }, isNum(token.volumeTrend) ? `${token.volumeTrend.toFixed(2)}×` : '–'),
    h('td', { class: 'num' }, usd(token.liquidity)),
    h('td', { class: 'num' }, isNum(token.liquidityToMcap) ? `${(token.liquidityToMcap * 100).toFixed(2)}%` : '–'),
    h('td', { class: 'num', title: isNum(token.traders24h) ? `${count(token.traders24h)} unique traders in the top pool` : 'No pool data' }, count(token.trades24h)),
  );
}

function tokens({ segment }) {
  if (!segment.tokens) return [stateCard({ title: 'No token list', body: 'This view covers the whole universe.' })];
  const view = sheet.table;
  const head = h('tr');
  const body = h('tbody');
  const foot = h('div', { class: 'row spread' });
  const sortBy = (key) => {
    view.dir = view.sort === key ? -view.dir : key === 'name' ? 1 : -1;
    view.sort = key;
    fill();
    document.getElementById(`sort-${key}`)?.focus({ preventScroll: true });
  };
  function fill() {
    const read = COLUMNS.find(([key]) => key === view.sort)[2];
    const query = view.query.trim().toLowerCase();
    const rows = segment.tokens
      .filter((t) => !query || t.name.toLowerCase().includes(query) || t.symbol.toLowerCase().includes(query))
      .sort((a, b) => {
        const [x, y] = [read(a), read(b)];
        if (x === null || x === undefined) return 1;
        if (y === null || y === undefined) return -1;
        return typeof x === 'string' ? x.localeCompare(y) * view.dir : (x - y) * view.dir;
      });
    const shown = view.all ? rows : rows.slice(0, PAGE_SIZE);
    head.replaceChildren(
      ...COLUMNS.map(([key, label]) =>
        h(
          'th',
          { scope: 'col', 'aria-sort': view.sort === key ? (view.dir > 0 ? 'ascending' : 'descending') : 'none' },
          h('button', { type: 'button', id: `sort-${key}`, onclick: () => sortBy(key) }, label, h('span', { 'aria-hidden': 'true' }, view.sort === key ? (view.dir > 0 ? '↑' : '↓') : '')),
        ),
      ),
    );
    body.replaceChildren(...shown.map(tokenRow));
    if (!rows.length) body.append(h('tr', null, h('td', { class: 'muted', colspan: COLUMNS.length }, query ? 'No token matches that filter.' : 'No tokens in this segment.')));
    foot.replaceChildren(
      h('span', { class: 'hint' }, `Showing ${shown.length} of ${rows.length}. Trades count the top pool.`),
      rows.length > PAGE_SIZE ? h('button', { type: 'button', class: 'small', id: 'show-all', onclick: () => ((view.all = !view.all), fill()) }, view.all ? 'Show fewer' : 'Show all') : '',
    );
  }
  fill();
  const search = h('input', { type: 'search', id: 'token-search', placeholder: 'Filter tokens', 'aria-label': 'Filter tokens', oninput: (e) => ((view.query = e.target.value), fill()) });
  search.value = view.query;
  return [
    card(
      { title: 'Tokens', hint: 'Sortable by any column', class: 'token-card', actions: search },
      h('div', { class: 'table-scroll', tabindex: 0, role: 'region', 'aria-label': `${segment.name} tokens` }, h('table', { class: 'tokens' }, h('thead', null, head), body)),
      foot,
    ),
  ];
}

/* ---------- body ---------- */

const PANELS = { overview, flags, indicators, tokens };

function sources({ segment, snapshot }) {
  const latest = state.data.snapshot;
  const attestation = latest?.id === snapshot.id ? latest.attestation : snapshot.attestation;
  return h(
    'section',
    { class: 'sources' },
    h(
      'p',
      { class: 'hint' },
      `Categories: ${(segment.categories ?? []).map((c) => c.name).join(', ') || 'whole universe'}.`,
      segment.unresolved?.length ? ` Not found and skipped: ${segment.unresolved.join(', ')}.` : '',
    ),
    attestationBadge(attestation, snapshot.id),
  );
}

function paint(detail, { top = false } = {}) {
  const { panel } = sheet.layer;
  const scrolled = panel.querySelector('.sheet-body')?.scrollTop ?? 0;
  const focused = panel.contains(document.activeElement) ? document.activeElement.id : null;
  sheet.detail = detail;
  const body = h(
    'div',
    { class: `sheet-body ${sheet.intro ? 'intro' : ''}` },
    h('div', { class: 'sheet-panel', id: 'sheet-panel', role: 'tabpanel', 'aria-labelledby': `tab-${sheet.tab}` }, PANELS[sheet.tab](detail)),
    sources(detail),
  );
  panel.replaceChildren(header(detail), body);
  body.scrollTop = top ? 0 : scrolled;
  if (focused) document.getElementById(focused)?.focus({ preventScroll: true });
  else if (sheet.intro) panel.focus({ preventScroll: true });
  sheet.intro = false;
}

/** A sheet without data still carries its banners and a way out. */
function placeholder(content) {
  sheet.layer.panel.replaceChildren(
    h('div', { class: 'sheet-head' }, provenance(state.data.app), h('div', { class: 'sheet-title' }, h('h2', { id: 'sheet-title' }, state.data.snapshot?.segments.find((s) => s.key === sheet.key)?.name ?? 'Segment'), h('div', { class: 'sheet-actions' }, closeButton()))),
    h('div', { class: 'sheet-body' }, content),
  );
}

const loading = () =>
  h('div', { class: 'sheet-panel' }, h('span', { class: 'sr-only', role: 'status' }, 'Loading the segment'), card({ class: 'summary' }, skeleton('circle'), h('div', { class: 'summary-text' }, skeletonRows(3, 1))), h('div', { class: 'chart-row' }, card({}, skeleton('chart')), card({}, skeleton('chart'))), card({}, skeletonRows(4, 4)));

function failed(error) {
  const missing = error.status === 404;
  return stateCard({
    kind: 'error',
    title: missing ? 'There is no segment at this address' : 'This segment did not load',
    body: error.message,
    actions: [
      !missing && h('button', { type: 'button', class: 'primary', onclick: () => (placeholder(loading()), syncDrawer({ force: true })) }, 'Retry'),
      h('button', { type: 'button', onclick: close }, 'Back to the radar'),
    ],
  });
}

export async function syncDrawer({ force = false } = {}) {
  const key = segmentKey();
  if (!key) {
    sheet?.layer.close();
    sheet = null;
    return;
  }
  if (sheet?.key !== key) {
    const layer = sheet?.layer ?? openLayer({ kind: 'sheet', labelledby: 'sheet-title', onClose: close });
    sheet = { key, layer, tab: 'overview', folds: new Set(), table: { sort: 'marketCap', dir: -1, query: '', all: false }, detail: null, intro: true };
    placeholder(loading());
    layer.panel.focus({ preventScroll: true });
  }
  const current = sheet;
  try {
    const detail = await segmentDetail(key, { force });
    if (sheet === current && segmentKey() === key) paint(detail);
  } catch (err) {
    // Keep a loaded sheet on screen if only the update failed.
    if (sheet !== current) return;
    if (current.detail) toast(`Could not update this segment. ${err.message}`, 'error', { action: { label: 'Retry', run: () => syncDrawer({ force: true }) } });
    else placeholder(failed(err));
  }
}
