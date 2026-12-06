// Chain Health Radar front end: boot, routing and keyboard. No framework, no build step.
import { h, api, isNum, statusIcon, tickTimes, hideTip, stateCard, reducedMotion } from './ui.js';
import { state, hooks, navigate, openSegment, segmentKey, pageName } from './core.js';
import { openDialog, layerOpen, dialogOpen } from './overlay.js';
import { chrome, footer, progressBar } from './shell.js';
import { startRefresh, follow, isRefreshing } from './actions.js';
import { dashboard, dashboardSkeleton, enterHeatmap } from './dashboard.js';
import { watchPage } from './watch.js';
import { methodologyPage } from './methodology.js';
import { syncDrawer } from './drawer.js';

const app = document.getElementById('app');

function title() {
  const key = segmentKey();
  const segment = key && state.data.snapshot?.segments.find((s) => s.key === key);
  const view = segment?.name ?? { watch: 'Watchlist', methodology: 'Methodology', radar: null, missing: 'Not found' }[pageName()];
  document.title = `${view ? `${view} · ` : ''}Chain Health Radar${state.data.app.mode === 'demo' ? ' (SAMPLE DATA)' : ''}`;
}

/** The nebula behind the radar: it plays only there, and never for people who asked for less motion. */
function backdrop(page) {
  const video = document.getElementById('backdrop-video');
  if (!video) return;
  if (page === 'radar' && !reducedMotion() && !document.hidden) video.play().catch(() => {});
  else video.pause();
}

async function render() {
  if (!state.data) return;
  hideTip();
  const page = pageName();
  let content;
  if (page === 'watch') content = watchPage();
  else if (page === 'methodology') {
    try {
      content = await methodologyPage();
    } catch (err) {
      content = stateCard({ kind: 'error', title: 'Methodology did not load', body: err.message, actions: h('button', { type: 'button', class: 'primary', onclick: render }, 'Retry') });
    }
  } else if (page === 'missing') {
    content = stateCard({ kind: 'empty', title: 'There is no page at this address', body: `Nothing lives at ${location.pathname}. The radar, watchlist and methodology are in the bar at the top.`, actions: h('button', { type: 'button', class: 'primary', onclick: () => navigate('/') }, 'Back to the radar') });
  } else content = dashboard();

  const intro = state.intro && page === 'radar' && Boolean(state.data.snapshot);
  const main = h('main', { id: 'main', class: `view-${page} ${intro ? 'intro' : ''}` }, [content].flat().filter(Boolean));
  // Re-rendering must not move the page or drop the keyboard.
  const { scrollY } = window;
  const focused = app.contains(document.activeElement) ? document.activeElement.id : null;
  document.body.dataset.page = page;
  backdrop(page);
  app.replaceChildren(chrome({ onRefresh: startRefresh, onJump: jump }), main, footer());
  window.scrollTo(0, scrollY);
  if (focused) document.getElementById(focused)?.focus({ preventScroll: true });
  if (page === 'radar' && state.data.snapshot) state.intro = false;
  state.changed = new Set();
  state.fresh = null;
  title();
}

async function load({ beforeRender = null } = {}) {
  state.data = await api('/api/latest');
  beforeRender?.();
  await render();
  await syncDrawer();
}

let currentPage = null;
async function route() {
  if (!state.data) return;
  const next = pageName();
  if (next !== currentPage) {
    currentPage = next;
    await render();
    window.scrollTo(0, 0);
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }
  document.querySelector('.chrome')?.replaceWith(chrome({ onRefresh: startRefresh, onJump: jump }));
  await syncDrawer();
  title();
}

Object.assign(hooks, { render, load, route });

/* ---------- jump to a segment ---------- */

function jump() {
  const { snapshot } = state.data ?? {};
  if (!snapshot || layerOpen()) return;
  const targets = [
    ...[...snapshot.segments].sort((a, b) => (a.score ?? 101) - (b.score ?? 101)).map((s) => ({ label: s.name, segment: s, go: () => openSegment(s.key) })),
    { label: 'Watchlist', go: () => navigate('/watch') },
    { label: 'Methodology', go: () => navigate('/methodology') },
  ];
  let matches = targets;
  let active = 0;
  const list = h('ul', { class: 'jump-list', role: 'listbox', id: 'jump-list', 'aria-label': 'Matches' });
  const input = h('input', { type: 'text', placeholder: 'Segment or page', role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'jump-list', 'aria-label': 'Jump to a segment or page', autocomplete: 'off' });
  const dialog = openDialog('Jump to', { cls: 'jump', body: [input, list] });
  const choose = (target) => {
    dialog.close();
    target.go();
  };
  const paint = () => {
    list.replaceChildren(
      ...(matches.length
        ? matches.map((t, i) =>
            h(
              'li',
              { role: 'option', id: `jump-${i}`, 'aria-selected': String(i === active), onclick: () => choose(t), onpointermove: () => i !== active && ((active = i), paint()) },
              t.segment ? [statusIcon(t.segment.status, 10), h('span', null, t.label), h('span', { class: 'muted' }, t.segment.status), h('b', { class: 'num' }, isNum(t.segment.score) ? t.segment.score : '–')] : [h('span', { class: 'jump-page' }, '→'), h('span', null, t.label)],
            ),
          )
        : [h('li', { class: 'muted' }, 'Nothing matches.')]),
    );
    input.setAttribute('aria-activedescendant', matches.length ? `jump-${active}` : '');
    list.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  };
  input.addEventListener('input', () => {
    const query = input.value.trim().toLowerCase();
    matches = targets.filter((t) => t.label.toLowerCase().includes(query));
    active = 0;
    paint();
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      active = (active + (e.key === 'ArrowDown' ? 1 : -1) + matches.length) % Math.max(1, matches.length);
      paint();
    } else if (e.key === 'Enter' && matches[active]) {
      e.preventDefault();
      choose(matches[active]);
    }
  });
  paint();
  input.focus();
}

/* ---------- global events ---------- */

window.addEventListener('popstate', route);
window.addEventListener('scroll', hideTip, true);
window.addEventListener('keydown', (e) => {
  if (e.defaultPrevented || !state.data) return;
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    return jump();
  }
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (layerOpen() || segmentKey() || e.target.closest?.('input, textarea, select, [contenteditable]')) return;
  if (e.key === '/') {
    e.preventDefault();
    jump();
  } else if (e.key === 'r') startRefresh();
  else if ((e.key === 'j' || e.key === 'k') && pageName() === 'radar' && enterHeatmap()) e.preventDefault();
});

// Keep relative times current, and pick up snapshots taken by the scheduler or the command line.
setInterval(async () => {
  tickTimes();
  if (isRefreshing() || document.hidden || !state.data) return;
  try {
    const next = await api('/api/latest');
    if (next.refresh.running) {
      state.data.refresh = next.refresh;
      follow();
    } else if (next.snapshot?.id !== state.data.snapshot?.id && !dialogOpen() && !['TEXTAREA', 'INPUT'].includes(document.activeElement?.tagName)) {
      state.data = next;
      state.fresh = next.snapshot?.id ?? null;
      await render();
      await syncDrawer();
    }
  } catch {
    /* the server may be restarting */
  }
}, 30_000);

document.addEventListener('visibilitychange', () => backdrop(pageName()));
window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => backdrop(pageName()));

async function boot() {
  app.querySelector('main')?.replaceChildren(dashboardSkeleton());
  try {
    await load();
    currentPage = pageName();
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
    if (state.data.refresh.running) follow();
  } catch (err) {
    app.replaceChildren(h('main', null, stateCard({ kind: 'error', title: 'Cannot reach the server', body: err.message, actions: h('button', { type: 'button', class: 'primary', onclick: () => location.reload() }, 'Retry') })));
  }
}
boot();
