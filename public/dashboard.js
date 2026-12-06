// The radar: page head, headline numbers, segment health chart, segments table, flags, alerts and the watch strip.
import { h, s, count, formatValue, isNum, relTime, statusIcon, statusFor, confidenceMeter, card, stateCard, skeleton, skeletonRows, dropdown, withTip, showTip, hideTip, copyText, signed, verdictBadge, reducedMotion, STATUS } from './ui.js';
import { state, INDICATORS, flagName, link, openSegment, segmentDetail, cachedDetail } from './core.js';
import { sparkline } from './charts.js';
import { startRefresh, attestationBadge } from './actions.js';

const byWorst = (segments) => [...segments].sort((a, b) => (a.score ?? 101) - (b.score ?? 101));
const flash = (key) => (state.changed.has(key) ? 'flash' : '');
const stagger = (i) => (state.intro ? { '--i': String(i) } : null);

/* ---------- states ---------- */

export function dashboardSkeleton() {
  return h(
    'div',
    { class: 'dash', 'aria-busy': 'true' },
    h('span', { class: 'sr-only', role: 'status' }, 'Loading the radar'),
    h('div', { class: 'hero hero-skeleton' }, skeleton('line'), skeleton('block'), skeleton('line')),
    h('section', { class: 'stats' }, [1, 2, 3, 4].map(() => h('div', { class: 'stat' }, skeleton('line'), skeleton('line')))),
    h('section', { class: 'panel health-panel' }, skeleton('block')),
    h('section', { class: 'card' }, skeletonRows(12, 6)),
  );
}

function emptyState() {
  const { app, refresh } = state.data;
  if (app.canRefresh) {
    return stateCard({
      title: 'No snapshot yet',
      body: 'A refresh reads the Solana universe, each segment, on-chain DEX data and 30 days of history. Expect about 180 API calls and a minute or so.',
      actions: h('button', { type: 'button', class: 'primary big', onclick: startRefresh, disabled: refresh.running, 'aria-busy': refresh.running ? 'true' : null }, refresh.running ? 'Refreshing' : 'Run the first refresh'),
    });
  }
  return stateCard({
    title: 'No snapshot yet',
    body: app.readOnly ? 'This read-only instance has no data to show yet.' : ['Add ', h('code', null, 'CG_API_KEY'), ' to ', h('code', null, '.env'), ' and restart, or run ', h('code', null, 'npm run demo'), ' to explore sample data.'],
  });
}

function refreshFailed() {
  const { app, refresh, snapshot } = state.data;
  if (!refresh.error || refresh.running) return null;
  return h(
    'div',
    { class: 'notice error', role: 'alert' },
    h('span', null, h('b', null, 'The last refresh failed. '), refresh.error, snapshot ? ' You are looking at the previous snapshot.' : ''),
    app.canRefresh && h('button', { type: 'button', class: 'small', onclick: startRefresh }, 'Retry'),
  );
}

/* ---------- header ---------- */

function exportMenu() {
  const { snapshot } = state.data;
  return dropdown('Export', [
    { label: 'Ecosystem brief', note: 'Printable report', href: '/api/brief/ecosystem?format=html', external: true },
    { label: 'Markdown', note: 'Download the brief as .md', href: '/api/brief/ecosystem?format=md&download=1' },
    { label: 'CSV', note: 'Every segment token', href: '/api/export/ecosystem.csv' },
    { label: 'Copy as post', note: 'Short summary with its caveat', onSelect: () => copyText(snapshot.share) },
  ]);
}

/** The segments worth opening first: anything below Watch, else the three weakest. */
function quietCorners(segments) {
  const worst = byWorst(segments).filter((g) => isNum(g.score));
  const low = worst.filter((g) => g.status === 'Stressed' || g.status === 'Weakening');
  return (low.length ? low : worst).slice(0, 3);
}

const clsOf = (status) => (STATUS[status] ?? STATUS['No data']).cls;
const isLow = (g) => g.status === 'Stressed' || g.status === 'Weakening';
const shortDate = (t) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const narrow = () => window.innerWidth < 720;

/** A status word with its shape. Only the two weak statuses carry colour; the rest stay quiet. */
const statusText = (status) => h('span', { class: `st ${clsOf(status)}` }, statusIcon(status, 10), h('span', null, status));

function deltaText(delta, { suffix = '' } = {}) {
  if (!isNum(delta)) return h('span', { class: 'delta none' }, '–');
  return h('span', { class: `delta num ${delta < 0 ? 'down' : delta > 0 ? 'up' : ''}` }, signed(delta), suffix);
}

/* ---------- page head and headline numbers ---------- */

/** The opening: the one number, what it means, and where to look first. */
function hero() {
  const { snapshot, app } = state.data;
  const e = snapshot.ecosystem;
  const low = byWorst(snapshot.segments).filter(isLow);
  const weakest = byWorst(snapshot.segments).find((g) => isNum(g.score));
  const n = snapshot.segments.length;
  const lede = low.length
    ? `${low.length} of ${n} parts of Solana are slipping: ${low.map((g) => g.name).join(' and ')}. The other ${n - low.length} are holding steady.`
    : `All ${n} parts of Solana are holding steady. Nothing is slipping right now.`;
  return h(
    'section',
    { class: `hero ${flash('benchmark')}`, 'aria-labelledby': 'overview-title' },
    h('p', { class: 'hero-eyebrow' }, h('i', { class: 'live-dot', 'aria-hidden': 'true' }), app.mode === 'demo' ? 'Sample data' : 'Live data', h('span', { class: 'dot-sep', 'aria-hidden': 'true' }), `${count(e.tokenCount)} Solana tokens`, h('span', { class: 'dot-sep', 'aria-hidden': 'true' }), 'Updated ', relTime(snapshot.createdAt)),
    h('h1', { id: 'overview-title' }, app.mode === 'demo' ? 'Sample ecosystem health' : 'Solana ecosystem health'),
    h('div', { class: `hero-score ${clsOf(e.status)}` }, h('strong', { class: 'num', id: 'hero-number' }, e.score ?? '–'), h('span', { class: 'hero-of' }, '/ 100'), h('span', { class: `status-pill ${clsOf(e.status)}` }, statusIcon(e.status, 10), e.status)),
    h('p', { class: 'hero-lede' }, lede),
    h(
      'div',
      { class: 'hero-actions' },
      weakest && h('button', { type: 'button', class: 'primary pill-btn', onclick: () => openSegment(weakest.key) }, `Open ${weakest.name}`, h('span', { 'aria-hidden': 'true', class: 'arrow' }, '→')),
      link('/methodology', { class: 'button glass pill-btn' }, 'How it is scored'),
      exportMenu(),
    ),
    h('p', { class: 'hero-note' }, app.disclaimer),
  );
}

function stat(label, value, note, attrs = {}) {
  return h('div', { class: 'stat', ...attrs }, h('span', { class: 'stat-label' }, label), h('div', { class: 'stat-value' }, value), note && h('div', { class: 'stat-note' }, note));
}

function stats() {
  const { snapshot } = state.data;
  const e = snapshot.ecosystem;
  const low = byWorst(snapshot.segments).filter(isLow);
  const delta = e.trend && isNum(e.trend.delta) ? e.trend.delta : null;
  return h(
    'section',
    { class: 'stats', 'aria-label': 'Headline numbers' },
    stat('Change this week', delta === null ? h('strong', { class: 'none' }, '–') : h('strong', { class: 'num' }, signed(delta)), delta === null ? 'No week-old snapshot yet' : h('span', { class: `chip-delta ${delta < 0 ? 'down' : delta > 0 ? 'up' : ''}` }, `since ${shortDate(e.trend.since)}`)),
    stat('Slipping', [h('strong', { class: 'num' }, low.length), h('span', { class: 'stat-of' }, `of ${snapshot.segments.length}`)], low.length ? low.map((g) => g.name).join(', ') : 'Nothing is slipping'),
    stat('Data quality', h('strong', null, e.confidence), `Based on ${count(e.tokenCount)} tokens`),
    h('div', { class: 'stat stat-attest' }, h('span', { class: 'stat-label' }, 'Proof on Solana'), h('div', { class: 'ov-attest' }, attestationBadge(snapshot.attestation, snapshot.id, { compact: true }))),
  );
}

/* ---------- how to read it: three steps, gone once someone says they have it ---------- */
const BANDS = [
  ['Stressed', 'Below 35'],
  ['Weakening', '35 to 49'],
  ['Watch', '50 to 69'],
  ['Healthy', '70 and up'],
];

/** The four score bands, side by side with their ranges, so the colours explain themselves. */
function scale() {
  return h(
    'div',
    { class: 'scale', role: 'img', 'aria-label': 'Score bands: Stressed below 35, Weakening 35 to 49, Watch 50 to 69, Healthy 70 and up' },
    BANDS.map(([name, range]) => h('div', { class: `scale-band ${clsOf(name)}` }, h('span', { class: 'scale-bar' }), h('span', { class: 'scale-name' }, statusIcon(name, 10), name), h('span', { class: 'scale-range' }, range))),
  );
}

const GUIDE_KEY = 'chr.guide.read';
function guide() {
  let read = false;
  try {
    read = localStorage.getItem(GUIDE_KEY) === '1';
  } catch {
    /* storage can be off; then the guide just stays */
  }
  if (read) return null;
  const step = (n, title, body, extra) => h('li', { class: 'guide-step' }, h('span', { class: 'guide-n', 'aria-hidden': 'true' }, n), h('h3', null, title), h('p', null, body), extra);
  const section = h(
    'section',
    { class: 'guide', 'aria-labelledby': 'guide-title' },
    h('div', { class: 'guide-head' }, h('h2', { id: 'guide-title' }, 'How to read this'), h('button', { type: 'button', class: 'small', onclick: () => { try { localStorage.setItem(GUIDE_KEY, '1'); } catch { /* ignore */ } section.remove(); } }, 'Got it')),
    h(
      'ol',
      { class: 'guide-steps' },
      step(1, 'Each part of Solana gets a score', 'From 0 to 100, based on prices, trading and liquidity, compared with Solana as a whole. Higher is healthier.'),
      step(2, 'The colour tells you where to look', 'Orange and red mean a part is slipping behind the rest.', scale()),
      step(3, 'Open one to see why', 'You get the reasons in plain words and the tokens behind them. Follow it to see whether it recovers.'),
    ),
  );
  return section;
}

/* ---------- segment health: history lines, or a ranking on day one ---------- */

function hoverKey(root, key) {
  root.classList.toggle('hovering', Boolean(key));
  for (const el of root.querySelectorAll('[data-key]')) el.classList.toggle('on', el.dataset.key === key);
}

/** Every segment's score over the window: weak lines in their status colour, the rest grey. */
function lineChart(series, bench, root) {
  const small = narrow();
  const W = small ? 360 : 760, H = small ? 230 : 300;
  const pad = { l: 30, r: 12, t: 12, b: 26 };
  const times = series.flatMap((x) => x.pts.map((p) => Date.parse(p.createdAt)));
  const t0 = Math.min(...times), t1 = Math.max(...times);
  const x = (t) => pad.l + ((t - t0) / Math.max(1, t1 - t0)) * (W - pad.l - pad.r);
  const y = (v) => pad.t + (1 - v / 100) * (H - pad.t - pad.b);
  const path = (pts) => pts.map((p, i) => `${i ? 'L' : 'M'}${x(Date.parse(p.createdAt)).toFixed(1)} ${y(p.score).toFixed(1)}`).join('');
  const order = [...series].sort((a, b) => Number(isLow(a.g)) - Number(isLow(b.g)));
  const right = W - pad.r;
  return s(
    'svg',
    { class: `lines ${state.intro && !reducedMotion() ? 'draw' : ''}`, viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `Score of each segment over the last ${Math.round((t1 - t0) / 864e5)} days` },
    [[35, 'Stressed below'], [50, 'Weakening below'], [70, 'Healthy above']].map(([v, name]) => [
      s('line', { x1: pad.l, x2: right, y1: y(v), y2: y(v), class: 'threshold' }),
      !small && s('text', { x: right, y: y(v) - 5, class: 'threshold-name', 'text-anchor': 'end' }, `${name} ${v}`),
    ]),
    [0, 100].map((v) => [s('line', { x1: pad.l, x2: right, y1: y(v), y2: y(v), class: 'grid' }), s('text', { x: pad.l - 8, y: y(v) + 4, class: 'tick', 'text-anchor': 'end' }, v)]),
    [35, 50, 70].map((v) => s('text', { x: pad.l - 8, y: y(v) + 4, class: 'tick', 'text-anchor': 'end' }, v)),
    [t0, t0 + (t1 - t0) / 2, t1].map((t, i) => s('text', { x: x(t), y: H - 6, class: 'tick', 'text-anchor': ['start', 'middle', 'end'][i] }, shortDate(t))),
    bench.length > 1 && s('path', { d: path(bench), class: 'bench-line' }),
    order.map(({ g, pts }) =>
      s(
        'g',
        { class: `line ${clsOf(g.status)} ${isLow(g) ? 'lit' : ''}`, 'data-key': g.key, onclick: () => openSegment(g.key), onpointerenter: () => hoverKey(root, g.key), onpointermove: (e) => showTip(e.clientX, e.clientY, [g.name, `Health ${g.score}, ${g.status}`, `${pts[0].score} → ${pts.at(-1).score} over the window`]), onpointerleave: () => (hoverKey(root, null), hideTip()) },
        s('path', { d: path(pts), class: 'stroke', pathLength: 1 }),
        s('path', { d: path(pts), class: 'hitline' }),
        s('circle', { cx: x(Date.parse(pts.at(-1).createdAt)), cy: y(pts.at(-1).score), r: isLow(g) ? 3.5 : 2.5, class: 'end' }),
      ),
    ),
  );
}

/** Day one: no history yet, so rank the segments by score against the status thresholds. */
function rankChart(segments) {
  const rows = byWorst(segments).filter((g) => isNum(g.score));
  return h(
    'ol',
    { class: 'rank', 'aria-label': 'Segments ranked by health, weakest first' },
    rows.map((g) =>
      h(
        'li',
        null,
        h(
          'button',
          { type: 'button', class: `rank-row ${clsOf(g.status)} ${isLow(g) ? 'lit' : ''}`, onclick: () => openSegment(g.key), 'aria-label': `${g.name}: ${g.score}, ${g.status}. Open segment.` },
          h('span', { class: 'rank-name' }, g.name),
          h('span', { class: 'rank-track', 'aria-hidden': 'true' }, h('span', { class: 'rank-fill', style: { width: `${g.score}%` } }), [35, 50, 70].map((v) => h('i', { style: { left: `${v}%` } }))),
          h('span', { class: 'rank-score num' }, g.score),
          statusText(g.status),
        ),
      ),
    ),
  );
}

/** The legend beside the lines: every segment worst first, with its score and week change. */
function legendTable(segments, root) {
  return h(
    'table',
    { class: 'legend-table' },
    h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Segment'), h('th', { scope: 'col', class: 'r' }, 'Health'), h('th', { scope: 'col', class: 'r' }, '7d'))),
    h(
      'tbody',
      null,
      byWorst(segments).map((g) =>
        h(
          'tr',
          { 'data-key': g.key, class: `${clsOf(g.status)} ${isLow(g) ? 'lit' : ''}`, onclick: () => openSegment(g.key), onpointerenter: () => hoverKey(root, g.key), onpointerleave: () => hoverKey(root, null) },
          h('th', { scope: 'row' }, h('span', { class: 'legend-name' }, h('i', { class: 'swatch-line', 'aria-hidden': 'true' }), link(`/segment/${g.key}`, { class: 'plain' }, g.name))),
          h('td', { class: 'r num' }, g.score ?? '–'),
          h('td', { class: 'r' }, deltaText(g.trend?.delta)),
        ),
      ),
    ),
  );
}

function healthPanel() {
  const { snapshot } = state.data;
  const series = snapshot.segments.map((g) => ({ g, pts: (g.sparkline ?? []).filter((p) => isNum(p.score)) })).filter((x) => x.pts.length > 1);
  const bench = (snapshot.benchmark?.sparkline ?? []).filter((p) => isNum(p.score));
  const root = h('div', { class: 'health-body' });
  const times = series.flatMap((x) => x.pts.map((p) => Date.parse(p.createdAt)));
  const days = times.length ? Math.round((Math.max(...times) - Math.min(...times)) / 864e5) : 0;
  const head = (hint) => h('div', { class: 'panel-head' }, h('div', { class: 'card-title' }, h('h2', { id: 'trend-title' }, 'How each part is doing'), h('span', { class: 'hint' }, hint)));
  // Lines need at least two days of history to say anything; before that, rank the segments.
  if (days < 2) {
    root.append(scale(), rankChart(snapshot.segments));
    return h('section', { class: 'panel health-panel day-one', 'aria-labelledby': 'trend-title' }, head('Weakest first. Click one to see why.'), root);
  }
  root.append(
    h('figure', { class: 'chart-lines' }, lineChart(series, bench, root), h('figcaption', { class: 'lines-key' }, h('span', null, h('i', { class: 'key-lit' }), 'Slipping'), h('span', null, h('i', { class: 'key-dim' }), 'Other segments'), bench.length > 1 && h('span', null, h('i', { class: 'key-bench' }), 'Solana benchmark'))),
    legendTable(snapshot.segments, root),
  );
  return h('section', { class: 'panel health-panel', 'aria-labelledby': 'trend-title' }, head(`The last ${days} days. Higher is healthier. Click a line to see why.`), root);
}

/** The flag that weighs most in each weak segment, as plain rows. */
function flagsPanel() {
  const corners = quietCorners(state.data.snapshot.segments);
  const low = corners.some(isLow);
  return card(
    { title: low ? 'Why they are slipping' : 'Weakest right now', hint: low ? 'The main reason for each, in one line' : 'Nothing is slipping; these are the lowest scores', class: 'flags-panel attention' },
    h(
      'ul',
      { class: 'flag-rows' },
      corners.map((g) =>
        h(
          'li',
          null,
          h(
            'button',
            { type: 'button', class: `flag-row attn ${clsOf(g.status)} ${flash(g.key)}`, onclick: () => openSegment(g.key), 'aria-label': `${g.name}: health ${g.score}, ${g.status}. ${g.topFlag?.observation ?? ''} Open segment.` },
            h('span', { class: 'flag-row-head' }, h('b', null, g.name), h('span', { class: 'flag-row-score' }, h('span', { class: 'num' }, g.score), statusText(g.status))),
            h('span', { class: 'flag-row-text' }, g.topFlag ? g.topFlag.observation : 'Nothing stands out yet.'),
          ),
        ),
      ),
    ),
  );
}

/* ---------- heatmap ---------- */

/** The component pushing an indicator down the most, once the segment detail has arrived. */
function driverLine(key, indicatorKey) {
  const detail = cachedDetail(key);
  if (!detail) {
    segmentDetail(key).catch(() => {});
    return 'Loading what drives it…';
  }
  const available = detail.segment.indicators[indicatorKey].components.filter((c) => c.available);
  const top = [...available].sort((a, b) => b.stress * b.weight - a.stress * a.weight)[0];
  if (!top) return 'No component has enough data';
  if (!top.stress) return 'No component is under stress';
  return `Driven most by ${top.label.toLowerCase()}: ${formatValue(top.value, top.unit)} (stress ${top.stress.toFixed(2)})`;
}

function heatCell(segment, name, indicator) {
  const status = statusFor(indicator.score);
  const cell = h(
    'td',
    {
      class: `heat ${STATUS[status].cls} ${status === 'Stressed' || status === 'Weakening' ? 'lit' : ''}`,
      id: `heat-${segment.key}-${indicator.key}`,
      role: 'gridcell',
      tabindex: -1,
      'aria-label': `${name}, ${indicator.label}: ${isNum(indicator.score) ? `${indicator.score}, ${status}` : 'not enough data'}`,
    },
    h('span', { class: 'cell' }, statusIcon(status, 9), h('span', { class: 'num' }, isNum(indicator.score) ? indicator.score : '–')),
  );
  return withTip(cell, () => [`${name}, ${indicator.label}`, isNum(indicator.score) ? `Score ${indicator.score}, ${status}` : 'Not enough data', driverLine(segment.key, indicator.key)]);
}

function heatRow(segment, index, { benchmark = false } = {}) {
  const name = benchmark ? 'Solana benchmark' : segment.name;
  const status = STATUS[segment.status] ?? STATUS['No data'];
  return h(
    'tr',
    { class: `${benchmark ? 'bench-row' : ''} ${flash(segment.key)}`, 'data-key': segment.key, onclick: () => openSegment(segment.key), style: stagger(index) },
    h('th', { scope: 'row', role: 'rowheader', tabindex: -1, id: `heat-${segment.key}` }, h('span', { class: 'name' }, name), segment.watched && h('span', { class: 'eye', title: 'On the watchlist' }, 'Watching')),
    h(
      'td',
      { class: `heat overall ${status.cls}`, id: `heat-${segment.key}-overall`, role: 'gridcell', tabindex: -1, 'aria-label': `${name}: ${segment.score} ${segment.status}, overall health` },
      h('span', { class: 'cell' }, h('strong', { class: 'num' }, segment.score ?? '–'), h('span', { class: 'bar', 'aria-hidden': 'true' }, h('span', { style: { width: `${segment.score ?? 0}%` } })), statusText(segment.status)),
    ),
    h('td', { class: 'r week' }, benchmark ? '' : deltaText(segment.trend?.delta)),
    INDICATORS.map(([key]) => heatCell(segment, name, segment.indicators.find((i) => i.key === key))),
    h('td', { class: 'conf' }, confidenceMeter(segment.confidence, { label: segment.confidence === 'Medium' ? 'Med' : segment.confidence, title: `${segment.confidence} confidence, ${segment.tokenCount} tokens` })),
    h('td', { class: 'spark-cell' }, benchmark ? null : sparkline(segment.sparkline ?? [], { width: 96, height: 28, label: `${name} score` })),
  );
}

const rowsOf = (table) => [...table.querySelectorAll('tbody tr')];

function focusCell(table, row, column) {
  const rows = rowsOf(table);
  const tr = rows[Math.max(0, Math.min(rows.length - 1, row))];
  const cells = [...tr.querySelectorAll('[tabindex]')];
  const cell = cells[Math.max(0, Math.min(cells.length - 1, column))];
  for (const other of table.querySelectorAll('[tabindex="0"]')) other.tabIndex = -1;
  cell.tabIndex = 0;
  cell.focus();
}

function gridKeys(event) {
  const cell = event.target.closest('[tabindex]');
  if (!cell || event.metaKey || event.ctrlKey || event.altKey) return;
  const table = event.currentTarget;
  const tr = cell.parentElement;
  const row = rowsOf(table).indexOf(tr);
  const column = [...tr.querySelectorAll('[tabindex]')].indexOf(cell);
  const moves = { ArrowDown: [1, 0], j: [1, 0], ArrowUp: [-1, 0], k: [-1, 0], ArrowRight: [0, 1], ArrowLeft: [0, -1], Home: [0, -9], End: [0, 9] };
  if (moves[event.key]) {
    event.preventDefault();
    event.stopPropagation();
    focusCell(table, row + moves[event.key][0], column + moves[event.key][1]);
  } else if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    openSegment(tr.dataset.key);
  }
}

/** j or k pressed outside the grid: step into it. */
export function enterHeatmap() {
  const table = document.querySelector('.heatmap table');
  if (!table) return false;
  focusCell(table, 0, 0);
  return true;
}

/** The four indicators in everyday words, with what each one measures. */
const PLAIN = {
  value: ['Prices', 'Are prices holding up, compared with Solana as a whole?'],
  activity: ['Trading', 'Are people still trading these tokens?'],
  concentration: ['Spread', 'Is trading spread across many projects, or relying on one or two?'],
  depth: ['Liquidity', 'Is there enough on-chain liquidity to trade without big price moves?'],
};

function heatmap() {
  const { snapshot } = state.data;
  const rows = [...byWorst(snapshot.segments).map((segment, i) => heatRow(segment, i)), heatRow(snapshot.benchmark, snapshot.segments.length, { benchmark: true })];
  const table = h(
    'table',
    { role: 'grid', 'aria-label': 'Health of each segment overall and on four indicators, weakest first', onkeydown: gridKeys, onfocusin: (e) => e.target.matches(':focus-visible') && e.target.scrollIntoView({ block: 'nearest', inline: 'nearest' }) },
    h(
      'thead',
      null,
      h('tr', null, h('th', { scope: 'col' }, 'Part of Solana'), h('th', { scope: 'col' }, 'Score'), h('th', { scope: 'col', class: 'r', title: 'Change in score over the last 7 days' }, 'This week'), INDICATORS.map(([key, label]) => h('th', { scope: 'col', class: `r col-${key}`, title: PLAIN[key]?.[1] ?? label }, PLAIN[key]?.[0] ?? label)), h('th', { scope: 'col', title: 'How much of the data needed for the score was available' }, 'Data'), h('th', { scope: 'col' }, '30 days')),
    ),
    h('tbody', null, rows),
  );
  rows[0].querySelector('th').tabIndex = 0;
  return card({ title: 'All parts in detail', hint: 'The score and the four things behind it, each 0 to 100. Higher is healthier. Hover a heading for what it means.', class: 'heatmap' }, h('div', { class: 'heat-scroll' }, table));
}

/* ---------- reading and alerts ---------- */

function reading() {
  const { snapshot } = state.data;
  if (!snapshot.insights.length) return null;
  return card(
    {
      title: 'What this snapshot says',
      class: 'reading',
      style: stagger(2),
      actions: h('button', { type: 'button', class: 'small', id: 'share-button', onclick: () => copyText(snapshot.share), title: snapshot.share }, 'Copy as post'),
    },
    h(
      'ul',
      null,
      snapshot.insights.map((i) => {
        const body = [h('b', null, i.title), h('span', null, i.text)];
        return h('li', null, i.segmentKey ? h('button', { type: 'button', class: 'insight', onclick: () => openSegment(i.segmentKey) }, body) : h('div', { class: 'insight' }, body));
      }),
    ),
  );
}

const EARLIER = 14; // snapshots before the latest to look back over

/** Alerts of the latest snapshot, then new flags and status changes recovered from each segment's history. */
function timelineEvents() {
  const { snapshot } = state.data;
  const events = snapshot.alerts.map((a) => ({ at: snapshot.createdAt, latest: true, key: a.segmentKey, name: a.segmentName, kind: a.type, direction: a.direction, title: a.type === 'new_flag' ? a.title : `${a.from} → ${a.to}`, text: a.text, confidence: a.confidence }));
  for (const segment of snapshot.segments) {
    const history = cachedDetail(segment.key)?.history;
    if (!history) continue;
    for (let i = Math.max(1, history.length - 1 - EARLIER); i < history.length - 1; i += 1) {
      const [past, now] = [history[i - 1], history[i]];
      const base = { at: now.createdAt, key: segment.key, name: segment.name };
      if (past.status !== now.status && now.status !== 'No data') events.push({ ...base, kind: 'status_change', direction: now.score < past.score ? 'worse' : 'better', title: `${past.status} → ${now.status}` });
      for (const id of now.newFlags) events.push({ ...base, kind: 'new_flag', direction: 'new', title: flagName(id) });
    }
  }
  return events.sort((a, b) => b.at.localeCompare(a.at) || (a.kind === 'status_change' ? -1 : 1));
}

function timelineItem(event, i) {
  const status = event.kind === 'status_change';
  const mark = status ? (event.direction === 'worse' ? '↓' : '↑') : '⚑';
  const arriving = event.latest && state.fresh === state.data.snapshot.id;
  return h(
    'li',
    { class: `event ${status ? event.direction : 'flag'} ${arriving ? 'arriving' : ''}`, style: arriving ? { '--i': String(i) } : null },
    h('span', { class: 'event-mark', 'aria-hidden': 'true' }, mark),
    h(
      'button',
      { type: 'button', class: 'event-body', onclick: () => openSegment(event.key) },
      h('span', { class: 'event-head' }, h('span', { class: 'label' }, status ? 'Status changed' : 'New flag'), relTime(event.at)),
      h('b', null, `${event.name}: ${event.title}`),
      event.text && h('span', { class: 'event-text' }, event.text),
      event.confidence && h('span', { class: 'event-conf' }, `Indicator · ${event.confidence.toLowerCase()} confidence`),
    ),
  );
}

let showAll = false;

function alerts() {
  const { snapshot } = state.data;
  const body = h('div', { class: 'timeline-wrap' });
  const paint = (loading) => {
    const events = timelineEvents();
    const shown = events.slice(0, showAll ? 60 : 5);
    body.replaceChildren(
      ...[
        !snapshot.alerts.length && h('p', { class: 'muted small' }, snapshot.previousId ? 'Nothing new in the latest snapshot.' : 'This is the first snapshot. Alerts appear from the next refresh.'),
        shown.length > 0 && h('ol', { class: 'timeline' }, shown.map(timelineItem)),
        loading && h('div', { class: 'stack-gap' }, skeleton('line'), skeleton('line')),
        events.length > 5 && h('button', { type: 'button', class: 'ghost small', onclick: () => ((showAll = !showAll), paint(false)) }, showAll ? 'Show fewer' : `Show earlier (${Math.min(events.length, 60) - 5} more)`),
      ].filter(Boolean),
    );
  };
  const pending = snapshot.snapshotCount > 2 && snapshot.segments.some((s_) => !cachedDetail(s_.key));
  paint(pending);
  if (pending) Promise.allSettled(snapshot.segments.map((segment) => segmentDetail(segment.key))).then(() => paint(false));
  return card({ title: 'What changed', hint: 'New flags and status changes', class: 'alerts', style: stagger(3) }, body);
}

/* ---------- watch strip and cards ---------- */

function watchStrip() {
  const { watch } = state.data;
  if (!watch.length) return null;
  return card(
    { title: 'Under watch', class: 'watch-strip', actions: link('/watch', { class: 'button small' }, 'Open watchlist') },
    h(
      'ul',
      null,
      watch.map((w) =>
        h(
          'li',
          null,
          link(
            `/segment/${w.key}`,
            { class: 'strip-item' },
            h('b', null, w.name),
            h('span', { class: 'num strip-delta' }, `${w.baselineScore ?? '–'} → ${w.currentScore ?? '–'}`, isNum(w.change) && h('small', null, ` ${signed(w.change)}`)),
            verdictBadge(w.verdict),
          ),
        ),
      ),
    ),
  );
}

function notices() {
  const { snapshot, app } = state.data;
  const labels = { stablecoins: 'stablecoins', 'wrapped-tokens': 'wrapped tokens', 'mostly-off-solana': 'mostly off-Solana tokens' };
  const excluded = Object.entries(snapshot.universe.excludedCounts ?? {}).map(([k, n]) => `${n} ${labels[k] ?? k}`).join(', ');
  const items = [
    snapshot.unresolved.length > 0 && app.mode !== 'demo' && !app.readOnly && h('div', { class: 'notice' }, h('span', null, h('b', null, 'Categories not found and skipped: '), snapshot.unresolved.map((u) => `“${u.match}” for ${u.segment}`).join('; '), '. Check config/segments.json.')),
    snapshot.warnings.length > 0 && h('details', { class: 'notice' }, h('summary', null, `${snapshot.warnings.length} data warning${snapshot.warnings.length === 1 ? '' : 's'} in this snapshot`), h('ul', null, snapshot.warnings.map((w) => h('li', null, w)))),
    excluded && h('div', { class: 'notice quiet' }, h('span', null, `Left out of the ${app.mode === 'demo' ? 'sample ' : ''}universe: ${excluded}. `, link('/methodology#universe', null, 'Why?'))),
  ].filter(Boolean);
  return items.length ? h('section', { class: 'notices', 'aria-label': 'Data notices' }, items) : null;
}

export function dashboard() {
  const { snapshot } = state.data;
  if (!snapshot) return [refreshFailed(), emptyState()];
  return h(
    'div',
    { class: 'dash' },
    refreshFailed(),
    hero(),
    stats(),
    guide(),
    healthPanel(),
    heatmap(),
    h('div', { class: 'dash-pair' }, flagsPanel(), alerts()),
    reading(),
    watchStrip(),
    notices(),
  );
}
