// The frame around every view: sample bar, navigation, disclaimer, progress and footer.
import { h, s, shortHash, extLink, isNum, relTime, statusIcon, STATUS } from './ui.js';
import { state, link, pageName, segmentKey } from './core.js';

export const glyph = (size = 28) =>
  s(
    'svg',
    { class: 'glyph', viewBox: '0 0 32 32', width: size, height: size, 'aria-hidden': 'true' },
    s('defs', null, s('linearGradient', { id: 'glyph-grad', x1: 0, y1: 0, x2: 1, y2: 1 }, s('stop', { offset: '0', 'stop-color': '#9945ff' }), s('stop', { offset: '1', 'stop-color': '#14f195' }))),
    s('rect', { x: 0.5, y: 0.5, width: 31, height: 31, rx: 9, class: 'glyph-tile' }),
    s('path', { d: 'M7 7.5C8 15.5 10.5 20.6 15 21.7c2.6.6 5 .8 8 .8', class: 'glyph-curve' }),
    s('circle', { cx: 23, cy: 22.5, r: 4.8, class: 'glyph-ping' }),
    s('circle', { cx: 23, cy: 22.5, r: 2.2, class: 'glyph-core' }),
  );

export const sampleBar = (app) =>
  app.mode === 'demo' ? h('div', { class: 'sample-bar', role: 'note' }, h('strong', null, app.sampleNotice), h('span', null, 'Synthetic tokens and numbers, for demonstration only')) : null;

/** CoinGecko attribution for real data. Sample data is never attributed to CoinGecko. */
export const attribution = (app) =>
  app.mode === 'demo'
    ? h('span', { class: 'chip sample' }, 'Sample data')
    : extLink('https://www.coingecko.com/en/api', app.attribution, { class: 'chip source' });

const disclaimer = (app) => h('p', { class: 'disclaimer', role: 'note' }, app.disclaimer);

/** What must travel with the data into every sheet and dialog. */
export const provenance = (app) => h('div', { class: 'provenance' }, h('div', { class: 'provenance-line' }, disclaimer(app), attribution(app)));

export function refreshButton(onRefresh) {
  const { app, refresh } = state.data;
  return h(
    'button',
    {
      type: 'button',
      class: 'primary',
      id: 'refresh-button',
      onclick: onRefresh,
      disabled: refresh.running || !app.canRefresh,
      'aria-busy': refresh.running ? 'true' : null,
      title: app.canRefresh ? 'Take a new snapshot (r)' : app.readOnly ? 'This instance is read-only' : 'Add a CoinGecko API key to refresh',
    },
    h('span', { class: 'btn-label' }, refresh.running ? 'Refreshing' : 'Refresh'),
    !refresh.running && h('kbd', { 'aria-hidden': 'true' }, 'r'),
  );
}

/** Line icons drawn on a 20px grid, 1.6 stroke, so every icon in the app shares one weight. */
const ICONS = {
  radar: 'M10 10 15.6 4.4M10 17.5a7.5 7.5 0 1 1 0-15 7.5 7.5 0 0 1 0 15ZM10 13.5a3.5 3.5 0 1 1 0-7',
  watch: 'M1.8 10S4.8 4.2 10 4.2 18.2 10 18.2 10 15.2 15.8 10 15.8 1.8 10 1.8 10ZM10 12.4a2.4 2.4 0 1 0 0-4.8 2.4 2.4 0 0 0 0 4.8Z',
  method: 'M4 3h9l3 3v11H4zM13 3v3h3M7 9.5h6M7 12.5h6M7 15.5h3.5',
  search: 'M9 15.2a6.2 6.2 0 1 0 0-12.4 6.2 6.2 0 0 0 0 12.4ZM13.5 13.5 17.5 17.5',
  refresh: 'M16.5 9.5A6.5 6.5 0 1 1 14.6 5M16.5 3v4h-4',
};
export const icon = (name, size = 18) =>
  s('svg', { class: 'icon', viewBox: '0 0 20 20', width: size, height: size, 'aria-hidden': 'true' }, s('path', { d: ICONS[name] }));

/** The floating pill: brand, pages, search and refresh. Every view shares it. */
export function chrome({ onRefresh, onJump }) {
  const { app, watch, refresh, snapshot } = state.data;
  const page = pageName();
  const open = segmentKey();
  const nav = (href, label, id, badge) =>
    link(href, { class: `nav-link ${page === id && !open ? 'active' : ''}`, 'aria-current': page === id && !open ? 'page' : null }, label, badge ? h('span', { class: 'badge' }, badge) : null);
  return h(
    'header',
    { class: 'chrome' },
    sampleBar(app),
    h(
      'div',
      { class: 'navbar' },
      link('/', { class: 'brand', 'aria-label': 'Tailwatch, home' }, glyph(26), h('span', { class: 'brand-text' }, 'Tailwatch')),
      h('nav', { class: 'nav-links', 'aria-label': 'Main' }, nav('/', 'Radar', 'radar'), nav('/watch', 'Watchlist', 'watch', watch.length || null), nav('/methodology', 'Methodology', 'methodology')),
      h(
        'div',
        { class: 'nav-actions' },
        snapshot && h('button', { type: 'button', class: 'search-btn', id: 'jump-button', onclick: onJump, title: 'Jump to a segment (/ or ⌘K)', 'aria-label': 'Jump to a segment' }, icon('search', 16), h('span', { class: 'search-label' }, 'Search'), h('kbd', null, '⌘K')),
        refreshButton(onRefresh),
      ),
    ),
    page !== 'radar' && h('p', { class: 'chrome-note' }, snapshot && [h('i', { class: 'live-dot', 'aria-hidden': 'true' }), 'Updated ', relTime(snapshot.createdAt), ' · '], app.disclaimer),
    progressBar(refresh),
  );
}

export function progressBar(job) {
  const share = job.total ? job.done / job.total : null;
  return h(
    'div',
    { class: `progress ${job.running ? '' : 'hidden'}`, id: 'progress', role: 'status' },
    job.running && [
      h('span', null, job.stage ?? 'Working', job.total ? h('span', { class: 'num' }, ` ${job.done}/${job.total}`) : '…'),
      h('div', { class: 'track' }, h('div', { class: `fill ${share === null ? 'indeterminate' : ''}`, style: share === null ? null : { width: `${Math.round(share * 100)}%` } })),
    ],
  );
}

export function footer() {
  const { app } = state.data;
  return h(
    'footer',
    null,
    h('div', null, attribution(app), disclaimer(app)),
    h(
      'div',
      { class: 'muted' },
      `Snapshot fingerprints are written to Solana ${app.cluster} with the SPL Memo program.`,
      app.attester && [' Attester ', extLink(app.attesterUrl, shortHash(app.attester), { class: 'mono' })],
    ),
    h('div', { class: 'shortcuts', 'aria-label': 'Keyboard shortcuts' }, [['/', 'jump to a segment'], ['j k', 'move through the heatmap'], ['↵', 'open'], ['esc', 'close'], ['r', 'refresh']].map(([key, what]) => h('span', null, h('kbd', null, key), ` ${what}`))),
  );
}
