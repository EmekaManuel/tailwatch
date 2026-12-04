// The radar: ecosystem header, heatmap, reading, alerts, watch strip and segment cards.
import { h, s, count, formatValue, isNum, relTime, usd, statusIcon, statusPill, statusFor, confidenceMeter, trendChip, scoreRing, card, stateCard, skeleton, skeletonRows, dropdown, withTip, showTip, hideTip, copyText, toast, signed, heatStyle, verdictBadge, STATUS, STATUS_ORDER } from './ui.js';
import { state, INDICATORS, flagName, link, openSegment, segmentDetail, cachedDetail } from './core.js';
import { radarSweep, sparkline } from './charts.js';
import { startRefresh, attestationBadge } from './actions.js';
import { attribution } from './shell.js';

const byWorst = (segments) => [...segments].sort((a, b) => (a.score ?? 101) - (b.score ?? 101));
const flash = (key) => (state.changed.has(key) ? 'flash' : '');
const stagger = (i) => (state.intro ? { '--i': String(i) } : null);

/* ---------- states ---------- */

export function dashboardSkeleton() {
  return h(
    'div',
    { class: 'dash', 'aria-busy': 'true' },
    h('span', { class: 'sr-only', role: 'status' }, 'Loading the radar'),
    h('section', { class: 'card overview-card' }, skeleton('circle'), h('div', { class: 'stack-gap' }, skeleton('line'), skeleton('line'), skeleton('line')), h('div', { class: 'status-counts' }, [1, 2, 3, 4].map(() => skeleton('block'))), skeleton('circle')),
    h('div', { class: 'dash-main' }, h('section', { class: 'card' }, skeletonRows(12, 6)), h('div', { class: 'dash-side' }, h('section', { class: 'card' }, skeletonRows(5, 1)))),
    h('div', { class: 'segment-grid' }, [1, 2, 3, 4].map(() => h('div', { class: 'card' }, skeleton('line'), skeleton('block')))),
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

function statusCounts() {
  const { statusCounts: counts } = state.data.snapshot.ecosystem;
  return h(
    'ul',
    { class: 'status-counts', 'aria-label': 'Segments by status' },
    STATUS_ORDER.map((label) =>
      h('li', { class: `status-count ${STATUS[label].cls} ${counts[label] ? '' : 'zero'}` }, h('strong', { class: 'num' }, counts[label] ?? 0), h('span', null, statusIcon(label, 10), label)),
    ),
  );
}

function exportMenu() {
  const { snapshot } = state.data;
  return dropdown('Export', [
    { label: 'Ecosystem brief', note: 'Printable report', href: '/api/brief/ecosystem?format=html', external: true },
    { label: 'Markdown', note: 'Download the brief as .md', href: '/api/brief/ecosystem?format=md&download=1' },
    { label: 'CSV', note: 'Every segment token', href: '/api/export/ecosystem.csv' },
    { label: 'Copy as post', note: 'Short summary with its caveat', onSelect: () => copyText(snapshot.share) },
  ]);
}

function overview() {
  const { snapshot, app } = state.data;
  const e = snapshot.ecosystem;
  return h(
    'section',
    { class: `card overview-card ${flash('benchmark')}`, style: stagger(0) },
    scoreRing(e.score, e.status, { size: 128, count: state.intro, label: 'Ecosystem health' }),
    h(
      'div',
      { class: 'overview-text' },
      h('h1', null, app.mode === 'demo' ? 'Sample ecosystem health' : 'Solana ecosystem health'),
      h('div', { class: 'row' }, statusPill(e.status), confidenceMeter(e.confidence)),
      h('div', { class: 'row' }, trendChip(e.trend, { long: true }), sparkline(snapshot.benchmark.sparkline, { width: 96, height: 24, label: 'Ecosystem score', draw: state.intro })),
      h('p', { class: 'overview-meta' }, h('span', { class: 'num' }, count(e.tokenCount)), app.mode === 'demo' ? ' sample tokens' : ' Solana tokens', ' · refreshed ', relTime(snapshot.createdAt)),
    ),
    statusCounts(),
    radarSweep(snapshot.segments, openSegment),
    h('div', { class: 'overview-foot' }, attestationBadge(snapshot.attestation, snapshot.id, { compact: true }), h('div', { class: 'row' }, attribution(app), exportMenu())),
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
      class: `heat ${STATUS[status].cls}`,
      id: `heat-${segment.key}-${indicator.key}`,
      role: 'gridcell',
      tabindex: -1,
      'aria-label': `${name}, ${indicator.label}: ${isNum(indicator.score) ? `${indicator.score}, ${status}` : 'not enough data'}`,
      style: heatStyle(indicator.score),
    },
    h('span', { class: 'cell' }, statusIcon(status, 8), h('span', { class: 'num' }, isNum(indicator.score) ? indicator.score : '–')),
  );
  return withTip(cell, () => [`${name} · ${indicator.label}`, isNum(indicator.score) ? `Score ${indicator.score} · ${status}` : 'Not enough data', driverLine(segment.key, indicator.key)]);
}

function heatRow(segment, index, { benchmark = false } = {}) {
  const name = benchmark ? 'Solana benchmark' : segment.name;
  const status = STATUS[segment.status] ?? STATUS['No data'];
  return h(
    'tr',
    { class: `${benchmark ? 'bench-row' : ''} ${flash(segment.key)}`, 'data-key': segment.key, onclick: () => openSegment(segment.key), style: stagger(index) },
    h('th', { scope: 'row', role: 'rowheader', tabindex: -1, id: `heat-${segment.key}` }, h('span', { class: 'name' }, name), segment.watched && h('span', { class: 'eye', title: 'On the watchlist' }, 'watching')),
    h(
      'td',
      { class: `heat overall ${status.cls}`, id: `heat-${segment.key}-overall`, role: 'gridcell', tabindex: -1, 'aria-label': `${name}: ${segment.score} ${segment.status}, overall health`, style: heatStyle(segment.score) },
      h('span', { class: 'cell' }, statusIcon(segment.status, 11), h('strong', { class: 'num' }, segment.score ?? '–'), ' ', h('span', { class: 'word' }, segment.status)),
    ),
    INDICATORS.map(([key]) => heatCell(segment, name, segment.indicators.find((i) => i.key === key))),
    h('td', { class: 'conf' }, confidenceMeter(segment.confidence, { label: segment.confidence === 'Medium' ? 'Med' : segment.confidence, title: `${segment.confidence} confidence · ${segment.tokenCount} tokens` })),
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

function heatmap() {
  const { snapshot } = state.data;
  const rows = [...byWorst(snapshot.segments).map((segment, i) => heatRow(segment, i)), heatRow(snapshot.benchmark, snapshot.segments.length, { benchmark: true })];
  const table = h(
    'table',
    { role: 'grid', 'aria-label': 'Health of each segment overall and on four indicators, weakest first', onkeydown: gridKeys, onfocusin: (e) => e.target.matches(':focus-visible') && e.target.scrollIntoView({ block: 'nearest', inline: 'nearest' }) },
    h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Segment'), h('th', { scope: 'col' }, 'Health'), INDICATORS.map(([key, label]) => h('th', { scope: 'col', class: `col-${key}` }, label)), h('th', { scope: 'col' }, 'Confidence'))),
    h('tbody', null, rows),
  );
  rows[0].querySelector('th').tabIndex = 0;
  return card({ title: 'Radar heatmap', hint: 'Weakest first · 0–100, higher is healthier', class: `heatmap ${state.intro ? 'reveal' : ''}`, style: stagger(1) }, h('div', { class: 'heat-scroll' }, table));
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
    const shown = events.slice(0, showAll ? 60 : 8);
    body.replaceChildren(
      ...[
        !snapshot.alerts.length && h('p', { class: 'muted small' }, snapshot.previousId ? 'Nothing new in the latest snapshot.' : 'This is the first snapshot. Alerts appear from the next refresh.'),
        shown.length > 0 && h('ol', { class: 'timeline' }, shown.map(timelineItem)),
        loading && h('div', { class: 'stack-gap' }, skeleton('line'), skeleton('line')),
        events.length > 8 && h('button', { type: 'button', class: 'ghost small', onclick: () => ((showAll = !showAll), paint(false)) }, showAll ? 'Show fewer' : `Show earlier (${Math.min(events.length, 60) - 8} more)`),
      ].filter(Boolean),
    );
  };
  const pending = snapshot.snapshotCount > 2 && snapshot.segments.some((s_) => !cachedDetail(s_.key));
  paint(pending);
  if (pending) Promise.allSettled(snapshot.segments.map((segment) => segmentDetail(segment.key))).then(() => paint(false));
  return card({ title: 'Alerts', hint: 'New flags and status changes', class: 'alerts', style: stagger(3) }, body);
}

/* ---------- watch strip and cards ---------- */

function watchStrip() {
  const { watch } = state.data;
  if (!watch.length) return null;
  return card(
    { title: 'Under watch', class: 'watch-strip', actions: link('/watch', { class: 'button small' }, 'Open watchlist →') },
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

function segmentCard(segment, i) {
  const top = segment.topFlag;
  const open = () => openSegment(segment.key);
  return h(
    'article',
    {
      class: `card segment ${(STATUS[segment.status] ?? STATUS['No data']).cls} ${flash(segment.key)}`,
      tabindex: 0,
      id: `card-${segment.key}`,
      onclick: open,
      onkeydown: (e) => e.key === 'Enter' && open(),
      'aria-label': `${segment.name}: health ${segment.score}, ${segment.status}. Open details.`,
      style: stagger(Math.min(i + 3, 12)),
    },
    h('div', { class: 'segment-head' }, h('h3', null, segment.name), statusPill(segment.status)),
    h('div', { class: 'segment-mid' }, scoreRing(segment.score, segment.status, { size: 72, count: state.intro, label: segment.name }), sparkline(segment.sparkline, { width: 150, height: 44, label: `${segment.name} score`, draw: state.intro })),
    h('div', { class: 'segment-meta' }, trendChip(segment.trend), confidenceMeter(segment.confidence)),
    h('p', { class: `top-flag ${top ? '' : 'clear'}`, title: top?.observation ?? null }, top ? [h('span', { 'aria-hidden': 'true' }, '⚑ '), top.observation] : 'No indicator has reached the flag threshold.'),
    h('div', { class: 'segment-foot' }, h('span', null, `${segment.flagCount} flag${segment.flagCount === 1 ? '' : 's'} · ${count(segment.tokenCount)} tokens · ${usd(segment.totals?.liquidity)} liquidity`), segment.watched && h('span', { class: 'tag' }, 'watching')),
  );
}

function notices() {
  const { snapshot, app } = state.data;
  const labels = { stablecoins: 'stablecoins', 'wrapped-tokens': 'wrapped tokens', 'mostly-off-solana': 'mostly off-Solana tokens' };
  const excluded = Object.entries(snapshot.universe.excludedCounts ?? {}).map(([k, n]) => `${n} ${labels[k] ?? k}`).join(', ');
  const items = [
    snapshot.unresolved.length > 0 && h('div', { class: 'notice' }, h('span', null, h('b', null, 'Categories not found and skipped: '), snapshot.unresolved.map((u) => `“${u.match}” for ${u.segment}`).join('; '), '. Check config/segments.json.')),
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
    overview(),
    h('div', { class: 'dash-main' }, h('div', { class: 'dash-col' }, heatmap(), watchStrip()), h('div', { class: 'dash-side' }, reading(), alerts())),
    h('h2', { class: 'section-title' }, 'Segments'),
    h('div', { class: 'segment-grid' }, byWorst(snapshot.segments).map(segmentCard)),
    notices(),
  );
}
