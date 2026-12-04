// Shared render functions and formatting. Data only ever reaches the page as text nodes.
const SVG_NS = 'http://www.w3.org/2000/svg';
const MINUS = '−';

function apply(node, attrs, children) {
  for (const [name, value] of Object.entries(attrs ?? {})) {
    if (value === null || value === undefined || value === false) continue;
    if (name.startsWith('on')) node.addEventListener(name.slice(2).toLowerCase(), value);
    else if (name === 'style' && typeof value === 'object') {
      for (const [k, v] of Object.entries(value)) node.style.setProperty(k, v);
    } else node.setAttribute(name, value === true ? '' : value);
  }
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

export const h = (tag, attrs, ...children) => apply(document.createElement(tag), attrs, children);
export const s = (tag, attrs, ...children) => apply(document.createElementNS(SVG_NS, tag), attrs, children);

/* ---------- formatting ---------- */

export const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const trueMinus = (text) => text.replace(/^-/, MINUS);

export function usd(x) {
  if (!isNum(x)) return '–';
  const abs = Math.abs(x);
  const [size, suffix] = [[1e9, 'B'], [1e6, 'M'], [1e3, 'K']].find(([n]) => abs >= n) ?? [1, ''];
  const v = abs / size;
  return `${x < 0 ? MINUS : ''}$${size === 1 ? Math.round(v) : v.toFixed(v >= 100 ? 0 : 1)}${suffix}`;
}

export const count = (x) => (isNum(x) ? x.toLocaleString('en-US') : '–');
export const signed = (x) => (isNum(x) ? `${x > 0 ? '+' : x < 0 ? MINUS : '±'}${Math.abs(x)}` : '–');

export function pct(x, digits = 2) {
  if (!isNum(x)) return '–';
  const d = Math.abs(x) >= 1000 ? 0 : digits;
  const text = Math.abs(x).toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });
  // A move too small to show carries no sign.
  return `${!/[1-9]/.test(text) ? '' : x > 0 ? '+' : MINUS}${text}%`;
}

export function formatValue(value, unit) {
  if (!isNum(value)) return '–';
  switch (unit) {
    case 'pct':
      return pct(value, 1);
    case 'pp':
      return `${value > 0 ? '+' : ''}${trueMinus(value.toFixed(1))} pp`;
    case 'change':
      return pct(value * 100, 1);
    case 'share':
      return `${(value * 100).toFixed(Math.abs(value) < 0.1 ? 2 : 0)}%`;
    case 'ratio':
      return `${value.toFixed(2)}×`;
    default:
      return trueMinus(value.toFixed(2));
  }
}

export const dateTime = (iso) =>
  iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '–';
export const day = (iso) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '–');

export function ago(iso) {
  if (!iso) return 'never';
  const seconds = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86_400)}d ago`;
}

/** Relative time that stays current, with the exact time on hover. */
export const relTime = (iso) => h('time', { datetime: iso, title: dateTime(iso), 'data-relative': '' }, ago(iso));
export const tickTimes = (root = document) => {
  for (const node of root.querySelectorAll('time[data-relative]')) node.textContent = ago(node.getAttribute('datetime'));
};

export const shortHash = (x, n = 4) => (x && x.length > n * 2 + 1 ? `${x.slice(0, n)}…${x.slice(-n)}` : (x ?? '–'));

/* ---------- status, confidence, trend ---------- */

// Four different silhouettes, so status reads without colour.
export const STATUS = {
  Healthy: { cls: 'healthy', glyph: () => [s('circle', { cx: 8, cy: 8, r: 6 })] },
  Watch: { cls: 'watch', glyph: () => [s('circle', { cx: 8, cy: 8, r: 5.25, class: 'outline' }), s('path', { d: 'M8 2.75a5.25 5.25 0 0 1 0 10.5z' })] },
  Weakening: { cls: 'weakening', glyph: () => [s('path', { d: 'M8 1.8 14.6 13.6H1.4z' })] },
  Stressed: { cls: 'stressed', glyph: () => [s('rect', { x: 2.4, y: 2.4, width: 11.2, height: 11.2, rx: 1.4 })] },
  'No data': { cls: 'nodata', glyph: () => [s('circle', { cx: 8, cy: 8, r: 5.25, class: 'outline dashed' })] },
};
export const STATUS_ORDER = ['Stressed', 'Weakening', 'Watch', 'Healthy'];

export function statusIcon(status, size = 12) {
  const def = STATUS[status] ?? STATUS['No data'];
  return s('svg', { class: `status-icon ${def.cls}`, viewBox: '0 0 16 16', width: size, height: size, role: 'img', 'aria-label': status }, def.glyph());
}

export const statusPill = (status) =>
  h('span', { class: `pill ${(STATUS[status] ?? STATUS['No data']).cls}` }, statusIcon(status, 10), h('span', null, status));

const BANDS = [[70, 'Healthy'], [50, 'Watch'], [35, 'Weakening'], [0, 'Stressed']];
export const statusFor = (score) => (isNum(score) ? BANDS.find(([min]) => score >= min)[1] : 'No data');
export const statusClass = (score) => STATUS[statusFor(score)].cls;

// Continuous 0-100 ramp through the four status hues, mixed in OKLab so steps look even.
const RAMP = [[0, 'stressed'], [24, 'stressed'], [42, 'weakening'], [60, 'watch'], [78, 'healthy'], [100, 'healthy']];
export function heatColor(score) {
  if (!isNum(score)) return 'var(--nodata)';
  const i = Math.max(1, RAMP.findIndex(([at]) => score <= at));
  const [[from, a], [to, b]] = [RAMP[i - 1], RAMP[i]];
  const t = to === from ? 1 : (score - from) / (to - from);
  return `color-mix(in oklab, var(--${b}) ${Math.round(t * 100)}%, var(--${a}))`;
}
/** Custom properties for a heat cell: weaker scores are tinted more strongly. */
export const heatStyle = (score) => ({ '--heat': heatColor(score), '--heat-fill': `${isNum(score) ? Math.round(34 - score * 0.2) : 8}%` });

const DOTS = { High: 3, Medium: 2, Low: 1 };
export const confidenceMeter = (level, { label = level, title = null } = {}) =>
  h(
    'span',
    { class: 'confidence', title: title ?? `${level} confidence. It reflects token count and data coverage.` },
    h('span', { class: 'dots', 'aria-hidden': 'true' }, [1, 2, 3].map((n) => h('i', { class: n <= DOTS[level] ? 'on' : null }))),
    h('span', null, label),
    !label.includes('confidence') && h('span', { class: 'sr-only' }, ' confidence'),
  );
export const confidenceChip = (level) => confidenceMeter(level, { label: `${level} confidence` });

const TREND = { Improving: '↑', Stable: '→', Worsening: '↓' };
export function trendChip(trend, { long = false } = {}) {
  if (!trend) return h('span', { class: 'trend none', title: 'Needs a snapshot from about 7 days ago' }, 'No 7-day history yet');
  return h(
    'span',
    { class: `trend ${trend.label.toLowerCase()}`, title: `Compared with the snapshot of ${day(trend.since)}` },
    h('span', { 'aria-hidden': 'true' }, TREND[trend.label]),
    ` ${trend.label} `,
    h('b', { class: 'num' }, signed(trend.delta)),
    h('span', { class: 'muted' }, long ? ' vs 7 days ago' : ' 7d'),
  );
}

const VERDICT_ARROW = { Improving: '↑', 'No change': '→', Deteriorating: '↓' };
export const verdictBadge = (verdict, { big = false } = {}) =>
  h('span', { class: `verdict ${verdict.toLowerCase().replace(' ', '-')} ${big ? 'big' : ''}` }, h('span', { 'aria-hidden': 'true' }, VERDICT_ARROW[verdict] ?? '→'), ` ${verdict}`);

/* ---------- motion ---------- */

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function countUp(node, to, duration = 600, from = 0) {
  if (!isNum(to) || reducedMotion()) return;
  const start = performance.now();
  node.textContent = String(from);
  const frame = (now) => {
    const t = Math.min(1, (now - start) / duration);
    node.textContent = String(Math.round(from + (to - from) * (1 - (1 - t) ** 3)));
    if (t < 1) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  // Frames pause in hidden tabs: never leave a wrong number behind.
  setTimeout(() => (node.textContent = String(to)), duration + 80);
}

/** A big score with a thin 0-100 arc. `count` animates it from zero. */
export function scoreRing(score, status, { size = 120, count: animate = false, label = 'Health score' } = {}) {
  const r = 52;
  const sweep = 0.75; // three quarters of a circle, open at the bottom
  const length = 2 * Math.PI * r;
  const value = isNum(score) ? score : 0;
  const number = h('strong', { class: 'num' }, score ?? '–');
  if (animate) countUp(number, score);
  const arc = (cls, share) =>
    s('circle', { class: cls, cx: 60, cy: 60, r, 'stroke-dasharray': `${length * sweep * share} ${length}`, transform: 'rotate(135 60 60)' });
  return h(
    'div',
    { class: `ring ${(STATUS[status] ?? STATUS['No data']).cls} ${animate ? 'animate' : ''}`, style: { '--size': `${size}px` }, role: 'img', 'aria-label': `${label}: ${score ?? 'not available'} of 100, ${status}` },
    s('svg', { viewBox: '0 0 120 120', 'aria-hidden': 'true' }, arc('ring-track', 1), value > 0 && arc('ring-value', value / 100)),
    h('div', { class: 'ring-label', 'aria-hidden': 'true' }, number, h('span', null, '/100')),
  );
}

/* ---------- building blocks ---------- */

export const extLink = (href, label, attrs = {}) =>
  h('a', { ...attrs, href, target: '_blank', rel: 'noopener noreferrer' }, label, h('span', { class: 'ext', 'aria-hidden': 'true' }, ' ↗'));

export function card({ title, hint, actions, class: cls = '', level = 'h2', ...attrs } = {}, ...body) {
  return h(
    'section',
    { ...attrs, class: `card ${cls}` },
    title && h('div', { class: 'card-head' }, h('div', { class: 'card-title' }, h(level, null, title), hint && h('span', { class: 'hint' }, hint)), actions),
    ...body,
  );
}

export const stat = (label, value, note = null) =>
  h('div', { class: 'stat' }, h('span', { class: 'label' }, label), value, note && h('span', { class: 'stat-note' }, note));

export const stateCard = ({ kind = 'empty', title, body, actions }) =>
  h(
    'section',
    { class: `card state ${kind}`, role: kind === 'error' ? 'alert' : null },
    s(
      'svg',
      { class: 'state-art', viewBox: '0 0 64 64', width: 56, height: 56, 'aria-hidden': 'true' },
      [28, 19, 10].map((r) => s('circle', { cx: 32, cy: 32, r })),
      s('path', { d: kind === 'error' ? 'M32 20v14M32 42v1' : 'M32 32 52 13' }),
    ),
    h('h2', null, title),
    body && h('p', null, body),
    actions && h('div', { class: 'row' }, actions),
  );

/** Placeholder blocks shaped like the content that is coming. */
export const skeleton = (cls = '', style = null) => h('span', { class: `skel ${cls}`, style, 'aria-hidden': 'true' });
export const skeletonRows = (rows, cells) =>
  Array.from({ length: rows }, () => h('div', { class: 'skel-row', style: { '--cells': String(cells) } }, Array.from({ length: cells }, () => skeleton())));

export function setBusy(button, busy, label = null) {
  button.disabled = busy;
  button.setAttribute('aria-busy', String(busy));
  if (label) button.querySelector('.btn-label')?.replaceChildren(label);
}

export function copyButton(text, what) {
  return h(
    'button',
    {
      type: 'button',
      class: 'icon-btn copy',
      'aria-label': `Copy ${what}`,
      title: `Copy ${what}`,
      onclick: (e) => {
        e.stopPropagation();
        copyText(text);
      },
    },
    s('svg', { viewBox: '0 0 16 16', width: 13, height: 13, 'aria-hidden': 'true' }, s('rect', { x: 5, y: 5, width: 9, height: 9, rx: 2 }), s('path', { d: 'M11 5V3.5A1.5 1.5 0 0 0 9.5 2h-6A1.5 1.5 0 0 0 2 3.5v6A1.5 1.5 0 0 0 3.5 11H5' })),
  );
}

export function copyText(text) {
  return Promise.resolve(navigator.clipboard?.writeText(text))
    .then(() => toast('Copied', 'ok'))
    .catch(() => toast(`Could not copy. Select it by hand: ${text}`, 'error'));
}

/** A small menu of links or actions. */
export function dropdown(label, items, { cls = '' } = {}) {
  const list = h(
    'div',
    { class: 'menu-list', role: 'menu', hidden: true },
    items.filter(Boolean).map((item) =>
      item.href
        ? h('a', { role: 'menuitem', href: item.href, target: item.external ? '_blank' : null, rel: item.external ? 'noopener' : null, onclick: () => close() }, h('span', null, item.label), item.note && h('small', null, item.note))
        : h('button', { type: 'button', role: 'menuitem', onclick: () => (close(), item.onSelect()) }, h('span', null, item.label), item.note && h('small', null, item.note)),
    ),
  );
  const trigger = h('button', { type: 'button', class: cls, 'aria-haspopup': 'menu', 'aria-expanded': 'false', onclick: () => (list.hidden ? open() : close()) }, label, h('span', { class: 'caret', 'aria-hidden': 'true' }, '▾'));
  const root = h('div', { class: 'menu' }, trigger, list);
  const outside = (e) => !root.contains(e.target) && close();
  function open() {
    list.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    document.addEventListener('pointerdown', outside);
    list.firstElementChild?.focus();
  }
  function close() {
    list.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', outside);
  }
  root.addEventListener('keydown', (e) => {
    if (list.hidden) return;
    const entries = [...list.children];
    const at = entries.indexOf(document.activeElement);
    if (e.key === 'Escape') {
      e.stopPropagation();
      close();
      trigger.focus();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      entries[(at + (e.key === 'ArrowDown' ? 1 : -1) + entries.length) % entries.length]?.focus();
    }
  });
  root.addEventListener('focusout', (e) => !root.contains(e.relatedTarget) && e.relatedTarget && close());
  return root;
}

/* ---------- tooltip and toast ---------- */

const tip = () => document.getElementById('tooltip');

export function hideTip() {
  tip().hidden = true;
}

export function showTip(x, y, rows) {
  const node = tip();
  node.replaceChildren(...rows.filter(Boolean).map((row, i) => h('div', { class: i === 0 ? 'tip-title' : 'tip-row' }, row)));
  node.hidden = false;
  const { width, height } = node.getBoundingClientRect();
  node.style.left = `${Math.max(8, Math.min(x + 14, window.innerWidth - width - 8))}px`;
  node.style.top = `${y + height + 24 > window.innerHeight ? y - height - 12 : y + 16}px`;
}

/** The same readout on hover and on keyboard focus. */
export function withTip(node, rows) {
  const content = () => (typeof rows === 'function' ? rows() : rows);
  node.addEventListener('pointermove', (e) => e.pointerType !== 'touch' && showTip(e.clientX, e.clientY, content()));
  node.addEventListener('pointerleave', hideTip);
  node.addEventListener('focus', () => {
    if (!node.matches(':focus-visible')) return;
    const box = node.getBoundingClientRect();
    showTip(box.left + box.width / 2, box.bottom, content());
  });
  node.addEventListener('blur', hideTip);
  return node;
}

export function toast(message, kind = 'info', { action = null } = {}) {
  const dismiss = () => node.remove();
  const node = h(
    'div',
    { class: `toast ${kind}`, role: kind === 'error' ? 'alert' : 'status' },
    h('span', { class: 'toast-mark', 'aria-hidden': 'true' }, kind === 'ok' ? '✓' : kind === 'error' ? '!' : 'i'),
    h('span', null, message),
    action && h('button', { type: 'button', onclick: () => (dismiss(), action.run()) }, action.label),
    h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Dismiss', onclick: dismiss }, '✕'),
  );
  document.getElementById('toasts').append(node);
  // Errors stay until dismissed, so a retry is never lost.
  if (kind !== 'error') setTimeout(dismiss, 4500);
  return node;
}

/* ---------- requests ---------- */

export async function api(path, { method = 'GET', body } = {}) {
  let response;
  try {
    response = await fetch(path, {
      method,
      headers: body ? { 'content-type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw Object.assign(new Error('The server is not responding. Check that it is still running.'), { status: 0 });
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(data.error ?? `Request failed (${response.status})`), { status: response.status });
  return data;
}
