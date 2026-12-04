// The watchlist: whether what was flagged is getting better.
import { h, isNum, day, statusPill, verdictBadge } from './ui.js';
import { state, INDICATORS, link } from './core.js';
import { watchChart } from './charts.js';
import { unwatch } from './actions.js';

/* ---------- watchlist ---------- */

function watchCard(w) {
  const change = isNum(w.change) ? `${w.change > 0 ? '+' : ''}${w.change}` : '–';
  return h(
    'article',
    { class: `card watch-card ${w.verdict.toLowerCase().replace(' ', '-')}` },
    h('div', { class: 'card-head' }, h('h3', null, w.name), verdictBadge(w.verdict)),
    h(
      'div',
      { class: 'watch-numbers' },
      h('div', null, h('span', { class: 'label' }, 'Baseline'), h('strong', { class: 'num' }, w.baselineScore ?? '–'), statusPill(w.baselineStatus)),
      h('span', { class: 'arrow', 'aria-hidden': 'true' }, '→'),
      h('div', null, h('span', { class: 'label' }, 'Now'), h('strong', { class: 'num' }, w.currentScore ?? '–'), statusPill(w.currentStatus)),
      h('div', null, h('span', { class: 'label' }, 'Change'), h('strong', { class: 'num change' }, change), h('span', { class: 'muted small' }, 'points')),
      h('div', null, h('span', { class: 'label' }, 'Days flagged'), h('strong', { class: 'num' }, w.daysSince), h('span', { class: 'muted small' }, `since ${day(w.flaggedAt)}`)),
    ),
    watchChart(w.series, w.baselineScore),
    h(
      'div',
      { class: 'indicator-deltas' },
      INDICATORS.map(([key, label]) => {
        const before = w.baselineIndicators[key];
        const now = w.currentIndicators[key];
        const d = isNum(before) && isNum(now) ? now - before : null;
        return h('div', null, h('span', { class: 'label' }, label), h('span', { class: 'num' }, `${before ?? '–'} → ${now ?? '–'}`), h('span', { class: `delta ${d > 0 ? 'up' : d < 0 ? 'down' : ''}` }, d === null ? '' : `${d > 0 ? '▲ +' : d < 0 ? '▼ ' : '▶ '}${d}`));
      }),
    ),
    w.note && h('blockquote', null, w.note),
    h(
      'div',
      { class: 'row spread' },
      h('span', { class: 'muted small' }, w.baselineFlags.length ? `${w.clearedFlags} of ${w.baselineFlags.length} original flags cleared` : 'No flags when first marked', ` · ${w.openFlags} open now · ${w.confidence} confidence`),
      h('span', { class: 'row' }, link(`/segment/${w.key}`, { class: 'button' }, 'Investigate →'), !state.data.app.readOnly && h('button', { class: 'ghost', onclick: () => unwatch(w.key) }, 'Stop watching')),
    ),
  );
}

export function watchPage() {
  const { watch } = state.data;
  const tally = (v) => watch.filter((w) => w.verdict === v).length;
  const order = { Deteriorating: 0, 'No change': 1, Improving: 2 };
  return [
    h('div', { class: 'page-head' }, h('div', null, h('h1', null, 'Watchlist: is it getting better?'), h('p', { class: 'muted' }, 'Each segment you mark keeps its score at that moment as a baseline. A move of 5 points or more counts as improving or deteriorating.')), watch.length > 0 && h('div', { class: 'row' }, ['Improving', 'No change', 'Deteriorating'].map((v) => h('div', { class: 'tally' }, h('strong', { class: 'num' }, tally(v)), verdictBadge(v))))),
    watch.length
      ? h('div', { class: 'watch-grid' }, [...watch].sort((a, b) => order[a.verdict] - order[b.verdict]).map(watchCard))
      : h('section', { class: 'card empty' }, h('h2', null, 'Nothing under investigation yet'), h('p', null, 'Open a segment and choose “Mark as investigating”.'), link('/', { class: 'button' }, 'Go to the radar →')),
  ];
}

