// The frame around every view: sample bar, navigation, disclaimer, progress and footer.
import { h, s, shortHash, extLink } from './ui.js';
import { state, link, pageName } from './core.js';

export const glyph = (size = 28) =>
  s(
    'svg',
    { class: 'glyph', viewBox: '0 0 32 32', width: size, height: size, 'aria-hidden': 'true' },
    s('circle', { cx: 16, cy: 16, r: 13.5, class: 'glyph-ring' }),
    s('circle', { cx: 16, cy: 16, r: 7.5, class: 'glyph-ring' }),
    s('path', { d: 'M16 16V2.5A13.5 13.5 0 0 1 27.7 9.25Z', class: 'glyph-wedge' }),
    s('circle', { cx: 16, cy: 16, r: 2, class: 'glyph-core' }),
    s('circle', { cx: 22.5, cy: 20.5, r: 2.2, class: 'glyph-blip' }),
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
export const provenance = (app) => h('div', { class: 'provenance' }, sampleBar(app), h('div', { class: 'provenance-line' }, disclaimer(app), attribution(app)));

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

export function chrome({ onRefresh, onJump }) {
  const { app, refresh, watch } = state.data;
  const nav = (href, label, id, badge) =>
    link(href, { class: pageName() === id ? 'active' : null, 'aria-current': pageName() === id ? 'page' : null }, label, badge ? h('span', { class: 'badge' }, badge) : null);
  return h(
    'div',
    { class: 'chrome' },
    sampleBar(app),
    h(
      'header',
      { class: 'topbar' },
      link('/', { class: 'brand', 'aria-label': 'Chain Health Radar, home' }, glyph(), h('span', null, 'Chain Health Radar')),
      h('nav', { 'aria-label': 'Main' }, nav('/', 'Radar', 'radar'), nav('/watch', 'Watchlist', 'watch', watch.length || null), nav('/methodology', 'Methodology', 'methodology')),
      h(
        'div',
        { class: 'top-actions' },
        state.data.snapshot && h('button', { type: 'button', class: 'ghost jump', id: 'jump-button', onclick: onJump, title: 'Jump to a segment (/ or ⌘K)' }, h('span', null, 'Jump to'), h('kbd', null, '/')),
        h('span', { class: 'chip cluster', title: 'Solana cluster used for attestations' }, h('i', { 'aria-hidden': 'true' }), app.cluster),
        refreshButton(onRefresh),
      ),
    ),
    h('div', { class: 'disclaimer-bar' }, disclaimer(app), attribution(app)),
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
