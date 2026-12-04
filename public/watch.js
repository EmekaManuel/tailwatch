// The watchlist: whether what was flagged is getting better.
import { h, isNum, day, signed, statusPill, confidenceChip, verdictBadge, stateCard, countUp } from './ui.js';
import { state, INDICATORS, link } from './core.js';
import { watchChart } from './charts.js';
import { noteDialog, confirmUnwatch } from './actions.js';

const BASE_NOTE = 'Each segment keeps its score from the moment you flagged it. A move of 5 points or more counts as improving or deteriorating.';
const ORDER = { Deteriorating: 0, 'No change': 1, Improving: 2 };
const slug = (verdict) => verdict.toLowerCase().replace(' ', '-');
const direction = (d) => (d > 0 ? 'up' : d < 0 ? 'down' : '');
const arrow = (d) => (d > 0 ? '↑' : d < 0 ? '↓' : '→');

/** Rows count from their baseline to today only the first time they are shown. */
const animated = new Set();

function move(w) {
  const now = h('strong', { class: 'num now' }, w.currentScore ?? '–');
  if (!animated.has(w.key)) {
    animated.add(w.key);
    countUp(now, w.currentScore, 800, w.baselineScore);
  }
  return h(
    'div',
    { class: 'watch-move' },
    h(
      'div',
      { class: 'watch-scores' },
      h('div', null, h('span', { class: 'label' }, 'Baseline'), h('strong', { class: 'num then' }, w.baselineScore ?? '–'), statusPill(w.baselineStatus)),
      h('span', { class: 'to', 'aria-hidden': 'true' }, '→'),
      h('div', null, h('span', { class: 'label' }, 'Now'), now, statusPill(w.currentStatus)),
    ),
    h(
      'p',
      null,
      isNum(w.change) && h('b', { class: `num ${direction(w.change)}` }, `${arrow(w.change)} ${signed(w.change)} point${Math.abs(w.change) === 1 ? '' : 's'}`),
      h('span', { class: 'hint' }, `${w.daysSince} day${w.daysSince === 1 ? '' : 's'} under watch, since ${day(w.flaggedAt)}`),
    ),
  );
}

function indicatorMoves(w) {
  return h(
    'ul',
    { class: 'watch-indicators', 'aria-label': 'Change by indicator' },
    INDICATORS.map(([key, label]) => {
      const before = w.baselineIndicators[key];
      const now = w.currentIndicators[key];
      const d = isNum(before) && isNum(now) ? now - before : null;
      return h(
        'li',
        null,
        h('span', { class: 'hint' }, label),
        h('span', { class: 'num' }, `${before ?? '–'} → ${now ?? '–'}`),
        h('b', { class: `num ${direction(d)}` }, d === null ? '–' : `${arrow(d)} ${signed(d)}`),
      );
    }),
  );
}

/** Drawn close to its displayed size, so labels keep their type size. */
function chartWidth() {
  const page = Math.min(window.innerWidth, 1280);
  return Math.max(300, page - (window.innerWidth > 860 ? 462 : 74));
}

function watchRow(w, index) {
  const readOnly = state.data.app.readOnly;
  const flags = w.baselineFlags.length ? `${w.clearedFlags} of ${w.baselineFlags.length} original flags cleared` : 'No flags when first marked';
  return h(
    'article',
    { class: `card watch-row ${slug(w.verdict)}`, style: { '--i': String(index) }, 'aria-labelledby': `watch-${w.key}` },
    h(
      'div',
      { class: 'watch-head' },
      h('h2', { id: `watch-${w.key}` }, link(`/segment/${w.key}`, null, w.name)),
      confidenceChip(w.confidence),
      verdictBadge(w.verdict, { big: true }),
    ),
    h('div', { class: 'watch-main' }, move(w), watchChart(w.series, w.baselineScore, chartWidth())),
    indicatorMoves(w),
    w.note && h('blockquote', null, w.note),
    h(
      'div',
      { class: 'watch-foot' },
      h('span', { class: 'hint' }, `${flags} · ${w.openFlags} open now`),
      h(
        'div',
        { class: 'row' },
        !readOnly && h('button', { type: 'button', class: 'small danger', id: `unwatch-${w.key}`, onclick: () => confirmUnwatch(w) }, 'Stop watching'),
        !readOnly && h('button', { type: 'button', class: 'small', id: `note-${w.key}`, onclick: () => noteDialog({ key: w.key, name: w.name, score: w.currentScore }, w) }, w.note ? 'Edit note' : 'Add note'),
        link(`/segment/${w.key}`, { class: 'button small primary' }, 'Investigate →'),
      ),
    ),
  );
}

function empty() {
  const weakest = [...(state.data.snapshot?.segments ?? [])].filter((s) => isNum(s.score)).sort((a, b) => a.score - b.score)[0];
  return stateCard({
    title: 'Nothing under watch yet.',
    body: 'Flag a segment to track whether it recovers.',
    actions: [weakest && link(`/segment/${weakest.key}`, { class: 'button primary' }, `Open the weakest: ${weakest.name} →`), link('/', { class: 'button' }, 'Go to the radar')],
  });
}

export function watchPage() {
  const { watch } = state.data;
  const tally = (verdict) => watch.filter((w) => w.verdict === verdict).length;
  return [
    h(
      'div',
      { class: 'page-head' },
      h('div', null, h('h1', null, 'Is it getting better?'), h('p', { class: 'muted' }, BASE_NOTE)),
      watch.length > 0 &&
        h(
          'ul',
          { class: 'tallies', 'aria-label': 'Watched segments by verdict' },
          Object.keys(ORDER).map((verdict) => h('li', { class: tally(verdict) ? '' : 'zero' }, h('strong', { class: 'num' }, tally(verdict)), verdictBadge(verdict))),
        ),
    ),
    watch.length ? h('div', { class: 'watch-list' }, [...watch].sort((a, b) => ORDER[a.verdict] - ORDER[b.verdict]).map(watchRow)) : empty(),
  ];
}
