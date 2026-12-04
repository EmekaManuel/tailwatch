// DOM helpers, formatting and shared marks. Data only ever reaches the page as text nodes.
const SVG_NS = 'http://www.w3.org/2000/svg';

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

export const isNum = (x) => typeof x === 'number' && Number.isFinite(x);

export function usd(x) {
  if (!isNum(x)) return '–';
  const abs = Math.abs(x);
  const [size, suffix] = [[1e9, 'B'], [1e6, 'M'], [1e3, 'k']].find(([n]) => abs >= n) ?? [1, ''];
  const v = x / size;
  return `$${size === 1 ? Math.round(v) : v.toFixed(Math.abs(v) >= 100 ? 0 : 1)}${suffix}`;
}

export const count = (x) => (isNum(x) ? x.toLocaleString('en-US') : '–');

export function pct(x, digits = 1) {
  if (!isNum(x)) return '–';
  const d = Math.abs(x) >= 1000 ? 0 : digits;
  return `${x > 0 ? '+' : ''}${x.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d })}%`;
}

export function formatValue(value, unit) {
  if (!isNum(value)) return '–';
  switch (unit) {
    case 'pct':
      return pct(value);
    case 'pp':
      return `${value > 0 ? '+' : ''}${value.toFixed(1)} pp`;
    case 'change':
      return pct(value * 100);
    case 'share':
      return `${(value * 100).toFixed(Math.abs(value) < 0.1 ? 2 : 0)}%`;
    case 'ratio':
      return `${value.toFixed(2)}×`;
    default:
      return value.toFixed(2);
  }
}

export const dateTime = (iso) =>
  iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '–';
export const day = (iso) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '–');

export function ago(iso) {
  if (!iso) return 'never';
  const seconds = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (seconds < 90) return 'just now';
  if (seconds < 3600) return `${Math.round(seconds / 60)} min ago`;
  if (seconds < 86_400) return `${Math.round(seconds / 3600)} h ago`;
  return `${Math.round(seconds / 86_400)} d ago`;
}

export const shortHash = (x, n = 8) => (x && x.length > n * 2 ? `${x.slice(0, n)}…${x.slice(-n)}` : (x ?? '–'));

export const STATUS = {
  Healthy: { cls: 'healthy', shape: 'M8 1.5a6.5 6.5 0 1 1 0 13a6.5 6.5 0 0 1 0-13z', mark: 'M5 8.2l2 2 4-4.2' },
  Watch: { cls: 'watch', shape: 'M8 1.5l6.5 6.5L8 14.5 1.5 8z', mark: 'M8 5v3.6M8 10.8v.2' },
  Weakening: { cls: 'weakening', shape: 'M1.2 3h13.6L8 14.8z', mark: 'M8 5.4v3.4M8 10.8v.2' },
  Stressed: { cls: 'stressed', shape: 'M5 1.5h6L14.5 5v6L11 14.5H5L1.5 11V5z', mark: 'M5.6 5.6l4.8 4.8M10.4 5.6l-4.8 4.8' },
  'No data': { cls: 'nodata', shape: 'M8 1.5a6.5 6.5 0 1 1 0 13a6.5 6.5 0 0 1 0-13z', mark: 'M5 8h6' },
};

/** Status is always shape + colour, with a text label beside it wherever there is room. */
export function statusIcon(status, size = 14) {
  const def = STATUS[status] ?? STATUS['No data'];
  return s(
    'svg',
    { class: `status-icon ${def.cls}`, viewBox: '0 0 16 16', width: size, height: size, role: 'img', 'aria-label': status },
    s('path', { d: def.shape, class: 'shape' }),
    s('path', { d: def.mark, class: 'mark' }),
  );
}

export const statusPill = (status) => h('span', { class: `pill ${(STATUS[status] ?? STATUS['No data']).cls}` }, statusIcon(status, 12), status);

let thresholds = [
  { label: 'Healthy', min: 70 },
  { label: 'Watch', min: 50 },
  { label: 'Weakening', min: 35 },
  { label: 'Stressed', min: 0 },
];
export const statusFor = (score) => (isNum(score) ? thresholds.find((t) => score >= t.min).label : 'No data');

export const confidenceChip = (level) =>
  h(
    'span',
    { class: `confidence ${level.toLowerCase()}`, title: `Confidence: ${level}. It reflects token count and data coverage.` },
    h('span', { class: 'bars', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')),
    `${level} confidence`,
  );

export function trendChip(trend, { long = false } = {}) {
  if (!trend) return h('span', { class: 'trend none', title: 'Needs a snapshot from about 7 days ago' }, '— no 7-day history');
  const arrow = trend.label === 'Improving' ? '▲' : trend.label === 'Worsening' ? '▼' : '▶';
  return h(
    'span',
    { class: `trend ${trend.label.toLowerCase()}`, title: `Compared with the snapshot of ${day(trend.since)}` },
    `${arrow} ${trend.label} ${trend.delta > 0 ? '+' : ''}${trend.delta}`,
    long ? ' vs 7 days ago' : ' · 7d',
  );
}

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

/** Same readout on hover and on keyboard focus. */
export function withTip(node, rows) {
  const content = () => (typeof rows === 'function' ? rows() : rows);
  node.addEventListener('pointermove', (e) => showTip(e.clientX, e.clientY, content()));
  node.addEventListener('pointerleave', hideTip);
  node.addEventListener('focus', () => {
    const box = node.getBoundingClientRect();
    showTip(box.left + box.width / 2, box.bottom, content());
  });
  node.addEventListener('blur', hideTip);
  return node;
}

export function toast(message, kind = 'info') {
  const node = h('div', { class: `toast ${kind}`, role: 'status' }, message);
  document.getElementById('toasts').append(node);
  setTimeout(() => node.remove(), kind === 'error' ? 9000 : 5000);
}

export async function api(path, { method = 'GET', body } = {}) {
  const response = await fetch(path, {
    method,
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(data.error ?? `Request failed (${response.status})`), { status: response.status });
  return data;
}
