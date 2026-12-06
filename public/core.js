// State, routing and data shared by the views.
import { h, api } from './ui.js';

export const state = {
  data: null, // last /api/latest response
  intro: true, // entrance motion plays once
  attesting: false,
  changed: new Set(), // keys whose score moved in the last refresh
  fresh: null, // id of a snapshot that just arrived
};

/** Filled in by app.js, so views can ask for a redraw without importing it. */
export const hooks = { route: () => {}, load: async () => {}, render: () => {} };

export const INDICATORS = [
  ['value', 'Value'],
  ['activity', 'Activity'],
  ['concentration', 'Concentration'],
  ['depth', 'Depth'],
];

export const FLAG_NAMES = {
  drawdown: 'Market value is falling',
  relativeWeakness: 'Lagging the Solana benchmark',
  breadth: 'Declines are widespread',
  volumeTrend: 'Trading volume is fading',
  relativeTurnover: 'Turnover is low for Solana',
  dormantShare: 'Many tokens are dormant',
  liquidityHhi: 'Liquidity is concentrated',
  top3Share: 'Three tokens hold most liquidity',
  volumeHhi: 'Volume is concentrated',
  thinShare: 'The long tail is thin',
  depthRatio: 'Liquidity is shallow for the market cap',
  liquidityChange: 'Liquidity is leaving',
};
export const flagName = (id) => FLAG_NAMES[String(id).split(':')[1]] ?? String(id);

export const segmentKey = () => location.pathname.match(/^\/segment\/([A-Za-z0-9_-]+)/)?.[1] ?? null;
export function pageName() {
  const path = location.pathname.replace(/\/$/, '') || '/';
  if (path === '/watch') return 'watch';
  if (path === '/methodology') return 'methodology';
  if (path === '/' || /^\/segment\/[A-Za-z0-9_-]+$/.test(path)) return 'radar';
  return 'missing';
}

export function navigate(path) {
  if (path !== location.pathname) history.pushState({}, '', path);
  hooks.route();
}
export const openSegment = (key) => key !== 'benchmark' && navigate(`/segment/${key}`);

export const link = (href, attrs, ...children) =>
  h(
    'a',
    {
      ...attrs,
      href,
      onclick: (e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey) return;
        e.preventDefault();
        navigate(href);
      },
    },
    ...children,
  );

/* ---------- segment details, cached per snapshot ---------- */

const cache = new Map();
let cacheFor = null;

export function segmentDetail(key, { force = false } = {}) {
  const id = state.data?.snapshot?.id ?? null;
  if (id !== cacheFor) {
    cache.clear();
    cacheFor = id;
  }
  let entry = cache.get(key);
  if (!entry || force) {
    entry = { value: null };
    entry.promise = api(`/api/segment/${encodeURIComponent(key)}`).then(
      (value) => (entry.value = value),
      (err) => {
        cache.delete(key);
        throw err;
      },
    );
    cache.set(key, entry);
  }
  return entry.promise;
}
export const cachedDetail = (key) => (state.data?.snapshot?.id === cacheFor ? (cache.get(key)?.value ?? null) : null);
export const forgetDetails = () => cache.clear();
