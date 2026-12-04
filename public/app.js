// Chain Health Radar front end: routing, views and actions. No framework, no build step.
import { h, s, api, usd, count, pct, formatValue, dateTime, day, ago, shortHash, isNum, statusIcon, statusPill, statusFor, confidenceChip, trendChip, withTip, hideTip, toast, STATUS } from './ui.js';
import { radarScope, sparkline, spider, historyChart, concentrationBar, stressBar, watchChart } from './charts.js';

const $ = (id) => document.getElementById(id);
const state = { data: null, drawer: null, table: { sort: 'marketCap', dir: -1, query: '', all: false }, verifying: false };

const INDICATORS = [
  ['value', 'Value'],
  ['activity', 'Activity'],
  ['concentration', 'Concentration'],
  ['depth', 'Depth'],
];

const segmentKey = () => location.pathname.match(/^\/segment\/([A-Za-z0-9_-]+)/)?.[1] ?? null;
const page = () => (location.pathname.startsWith('/watch') ? 'watch' : location.pathname.startsWith('/methodology') ? 'methodology' : 'radar');

function navigate(path) {
  if (path !== location.pathname) history.pushState({}, '', path);
  route();
}
const openSegment = (key) => navigate(`/segment/${key}`);

const link = (href, attrs, ...children) =>
  h('a', { ...attrs, href, onclick: (e) => !(e.metaKey || e.ctrlKey || e.shiftKey) && (e.preventDefault(), navigate(href)) }, ...children);

/* ---------- shared chrome ---------- */

function sourceChip(app) {
  return app.mode === 'demo'
    ? h('span', { class: 'chip sample' }, app.sampleNotice)
    : h('a', { class: 'chip source', href: 'https://www.coingecko.com/en/api', target: '_blank', rel: 'noopener noreferrer' }, app.attribution);
}

function brand() {
  return link(
    '/',
    { class: 'brand' },
    s('svg', { viewBox: '0 0 32 32', width: 30, height: 30, 'aria-hidden': 'true' }, s('circle', { cx: 16, cy: 16, r: 14, class: 'logo-ring' }), s('circle', { cx: 16, cy: 16, r: 8, class: 'logo-ring' }), s('path', { d: 'M16 16 L16 2 A14 14 0 0 1 28.1 9 Z', class: 'logo-wedge' }), s('circle', { cx: 22, cy: 20, r: 2.6, class: 'logo-blip' })),
    h('span', null, 'Chain Health ', h('b', null, 'Radar'), h('small', null, 'Solana ecosystem')),
  );
}

function header() {
  const { app, refresh, watch } = state.data;
  const nav = (href, label, id, badge) => link(href, { class: page() === id ? 'active' : '', 'aria-current': page() === id ? 'page' : null }, label, badge ? h('span', { class: 'badge' }, badge) : null);
  return h(
    'header',
    { class: 'topbar' },
    brand(),
    h('nav', null, nav('/', 'Radar', 'radar'), nav('/watch', 'Watchlist', 'watch', watch.length || null), nav('/methodology', 'Methodology', 'methodology')),
    h(
      'div',
      { class: 'top-actions' },
      sourceChip(app),
      h('button', { class: 'primary', id: 'refresh-button', onclick: startRefresh, disabled: refresh.running || !app.canRefresh, title: app.canRefresh ? 'Take a new snapshot' : 'Refresh is unavailable' }, refresh.running ? 'Refreshing…' : 'Refresh'),
    ),
  );
}

function banners() {
  const { app, refresh } = state.data;
  return [
    app.mode === 'demo' && h('div', { class: 'banner demo', role: 'alert' }, h('b', null, app.sampleNotice), ' · synthetic tokens and numbers for demonstration only.'),
    h('div', { class: 'banner disclaimer', role: 'note' }, app.disclaimer),
    h('div', { class: `progress ${refresh.running ? '' : 'hidden'}`, id: 'progress', role: 'status' }, progressContent(refresh)),
  ];
}

function progressContent(job) {
  const share = job.total ? job.done / job.total : null;
  return [
    h('span', null, job.stage ?? 'Working', job.total ? ` ${job.done}/${job.total}` : '…'),
    h('div', { class: 'track' }, h('div', { class: `fill ${share === null ? 'indeterminate' : ''}`, style: share === null ? null : { width: `${Math.round(share * 100)}%` } })),
  ];
}

function footer() {
  const { app } = state.data;
  return h(
    'footer',
    null,
    h('div', null, sourceChip(app), h('span', null, app.disclaimer)),
    h('div', { class: 'muted' }, `Snapshot fingerprints are written to Solana ${app.cluster} with the SPL Memo program.`, app.attester && [' Attester ', h('a', { href: app.attesterUrl, target: '_blank', rel: 'noopener noreferrer' }, shortHash(app.attester, 4))]),
  );
}

/* ---------- attestation ---------- */

function attestationBlock(attestation, snapshotId, { compact = false } = {}) {
  const attested = attestation.status === 'attested';
  const pending = !attested && attestation.pendingSignature;
  return h(
    'div',
    { class: `attestation ${attested ? 'ok' : 'warn'}` },
    h(
      'div',
      { class: 'attest-row' },
      attested
        ? h('a', { class: 'attest-badge', href: attestation.explorerUrl, target: '_blank', rel: 'noopener noreferrer', title: 'Open the transaction in Solana Explorer' }, `✓ Attested on Solana`, h('small', null, `${attestation.cluster} · view on Explorer ↗`))
        : h('span', { class: 'attest-badge', title: attestation.error ?? '' }, pending ? '◔ Confirmation pending' : '○ Unattested', h('small', null, 'not yet written to Solana')),
      attested || pending ? h('button', { onclick: () => verify(snapshotId) }, 'Verify') : null,
      !attested && !state.data.app.readOnly && state.data.app.attestEnabled && h('button', { onclick: attestNow, id: 'attest-button' }, 'Attest now'),
    ),
    attested && !compact && h('div', { class: 'hash', title: attestation.hash }, `SHA-256 ${shortHash(attestation.hash, 10)}`),
    !attested && attestation.error && !compact && h('p', { class: 'attest-error' }, attestation.error),
    !attested && attestation.needsFunding && !compact && state.data.app.attester && h(
      'p',
      { class: 'attest-fund' },
      h('a', { href: 'https://faucet.solana.com', target: '_blank', rel: 'noopener noreferrer' }, 'Open the Solana faucet ↗'),
      h('button', { class: 'ghost', onclick: () => navigator.clipboard?.writeText(state.data.app.attester).then(() => toast('Address copied')) }, `Copy ${shortHash(state.data.app.attester, 4)}`),
    ),
  );
}

async function attestNow(event) {
  const button = event.currentTarget;
  button.disabled = true;
  button.textContent = 'Sending…';
  try {
    const result = await api('/api/attest', { method: 'POST' });
    const first = result.results[0];
    if (first?.status === 'attested') toast('Snapshot fingerprint written to Solana', 'ok');
    else toast(first?.error ?? 'Still unattested. Try again shortly.', 'error');
  } catch (err) {
    toast(err.message, 'error');
  }
  await load();
}

async function verify(snapshotId) {
  showModal('Verifying against Solana…', h('p', { class: 'muted' }, 'Recomputing the fingerprint and reading the memo transaction.'));
  try {
    const report = await api(`/api/verify/${encodeURIComponent(snapshotId)}`);
    const row = (label, value) => value && [h('dt', null, label), h('dd', null, value)];
    showModal(
      'Verification',
      h('div', { class: `verdict-banner ${report.result.toLowerCase()}`, id: 'verify-result' }, h('strong', null, report.result === 'MATCH' ? '✓ MATCH' : report.result === 'MISMATCH' ? '✕ MISMATCH' : report.result), h('span', null, report.reason)),
      h(
        'dl',
        { class: 'facts' },
        row('Snapshot', report.snapshotId),
        row('Taken', dateTime(report.createdAt)),
        row('Fingerprint recomputed now', h('code', null, report.computedHash)),
        row('Fingerprint on Solana', report.onchainHash && h('code', null, report.onchainHash)),
        row('Memo', report.memo && h('code', null, report.memo)),
        row('Signed by', report.attester && h('code', null, report.attester)),
        row('Block time', report.blockTime && `${dateTime(report.blockTime)} (${report.secondsAfterSnapshot}s after the snapshot)`),
        row('Cluster', report.cluster),
      ),
      report.explorerUrl && h('p', null, h('a', { class: 'button', href: report.explorerUrl, target: '_blank', rel: 'noopener noreferrer' }, 'Open in Solana Explorer ↗')),
      h('p', { class: 'muted' }, 'Same check from a terminal: ', h('code', null, `npm run verify -- ${report.snapshotId}`)),
    );
  } catch (err) {
    showModal('Verification', h('p', null, err.message));
  }
}

function showModal(title, ...content) {
  const root = $('modal-root');
  const close = () => root.replaceChildren();
  root.replaceChildren(
    h('div', { class: 'scrim top', onclick: close }),
    h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, h('div', { class: 'modal-head' }, h('h2', null, title), h('button', { class: 'ghost', onclick: close, 'aria-label': 'Close' }, '✕')), content, h('div', { class: 'modal-foot' }, sourceChip(state.data.app))),
  );
  root.querySelector('button')?.focus();
}

/* ---------- refresh ---------- */

let polling = false;
async function startRefresh() {
  try {
    const { refresh } = await api('/api/refresh', { method: 'POST' });
    state.data.refresh = refresh;
    render();
    follow();
  } catch (err) {
    toast(err.message, 'error');
    if (err.status === 409) follow();
  }
}

async function follow() {
  if (polling) return;
  polling = true;
  try {
    for (;;) {
      const { refresh } = await api('/api/refresh');
      state.data.refresh = refresh;
      const bar = $('progress');
      if (bar) {
        bar.classList.toggle('hidden', !refresh.running);
        bar.replaceChildren(...progressContent(refresh));
      }
      if (!refresh.running) break;
      await new Promise((r) => setTimeout(r, 700));
    }
    const { error } = state.data.refresh;
    await load();
    if (error) toast(`Refresh failed: ${error}`, 'error');
    else {
      const snapshot = state.data.snapshot;
      toast(`New snapshot: ${snapshot.alerts.length} alert${snapshot.alerts.length === 1 ? '' : 's'}${snapshot.attestation.status === 'attested' ? ', attested on Solana' : ', not yet attested'}`, 'ok');
    }
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    polling = false;
  }
}

/* ---------- dashboard ---------- */

function emptyState() {
  const { app, refresh } = state.data;
  return h(
    'section',
    { class: 'card empty' },
    h('h1', null, 'No snapshot yet'),
    app.canRefresh
      ? [
          h('p', null, 'A refresh reads the Solana universe, the configured segments, on-chain DEX data and 30 days of history. Expect around 180 API calls and about a minute.'),
          h('button', { class: 'primary big', onclick: startRefresh, disabled: refresh.running }, refresh.running ? 'Refreshing…' : 'Run the first refresh'),
        ]
      : h('p', null, 'The server has no CoinGecko key. Set ', h('code', null, 'CG_API_KEY'), ' in ', h('code', null, '.env'), ' and restart, or run ', h('code', null, 'npm run demo'), ' to explore with sample data.'),
    refresh.error && h('p', { class: 'attest-error' }, `Last attempt failed: ${refresh.error}`),
  );
}

function hero() {
  const { snapshot, app } = state.data;
  const e = snapshot.ecosystem;
  const stats = snapshot.stats;
  return h(
    'section',
    { class: 'card hero' },
    h(
      'div',
      { class: 'hero-score' },
      h('h2', null, 'Ecosystem health'),
      h('div', { class: 'big' }, h('strong', { class: 'num-big' }, e.score ?? '–'), h('span', null, '/100')),
      h('div', { class: 'row' }, statusPill(e.status), confidenceChip(e.confidence)),
      h('div', { class: 'row' }, trendChip(e.trend), sparkline(snapshot.benchmark.sparkline, { width: 90, height: 24, label: 'Ecosystem score' })),
    ),
    h(
      'div',
      { class: 'hero-counts' },
      h('h2', null, 'Segments by status'),
      h(
        'div',
        { class: 'counts' },
        ['Stressed', 'Weakening', 'Watch', 'Healthy'].map((label) =>
          h('div', { class: `count ${STATUS[label].cls} ${e.statusCounts[label] ? '' : 'zero'}` }, statusIcon(label, 15), h('strong', null, e.statusCounts[label] ?? 0), h('span', null, label)),
        ),
      ),
      h('p', { class: 'muted small' }, `${count(e.tokenCount)} Solana tokens${app.mode === 'demo' ? ' (sample)' : ''}`, stats.apiCalls || stats.cacheHits ? ` · ${stats.apiCalls} API calls, ${stats.cacheHits} cached` : ''),
    ),
    h(
      'div',
      { class: 'hero-proof' },
      h('h2', null, 'Snapshot ', h('span', { class: 'muted' }, `· ${ago(snapshot.createdAt)}`)),
      h('p', { class: 'muted small', title: snapshot.id }, dateTime(snapshot.createdAt)),
      attestationBlock(snapshot.attestation, snapshot.id, { compact: true }),
      h(
        'div',
        { class: 'row links' },
        h('a', { class: 'button', href: '/api/brief/ecosystem?format=html', target: '_blank', rel: 'noopener' }, 'Ecosystem brief ↗'),
        h('a', { class: 'button', href: '/api/brief/ecosystem?format=md&download=1' }, '.md'),
        h('a', { class: 'button', href: '/api/export/ecosystem.csv' }, 'CSV'),
      ),
    ),
  );
}

const byWorst = (segments) => [...segments].sort((a, b) => (a.score ?? 101) - (b.score ?? 101));

function heatCell(indicator, name) {
  const status = statusFor(indicator.score);
  const cell = h(
    'td',
    { class: `heat ${STATUS[status].cls}` },
    h('div', null, statusIcon(status, 13), h('span', { class: 'num' }, isNum(indicator.score) ? indicator.score : 'n/a')),
  );
  return withTip(cell, [`${name} · ${indicator.label}`, isNum(indicator.score) ? `Score ${indicator.score} (${status})` : 'Not enough data', `${Math.round(indicator.coverage * 100)}% of component weight available`]);
}

function heatRow(segment, { benchmark = false } = {}) {
  const open = () => openSegment(segment.key);
  return h(
    'tr',
    { class: benchmark ? 'bench-row' : '', tabindex: 0, onclick: open, onkeydown: (e) => e.key === 'Enter' && open(), 'aria-label': `Open ${segment.name}` },
    h('th', { scope: 'row' }, h('span', { class: 'name' }, benchmark ? 'Solana benchmark' : segment.name), segment.watched && h('span', { class: 'eye', title: 'On the watchlist' }, '◉')),
    h('td', { class: 'health' }, h('div', null, statusIcon(segment.status, 15), h('strong', { class: 'num' }, segment.score ?? '–'), h('span', { class: 'status-word' }, segment.status))),
    INDICATORS.map(([key]) => heatCell(segment.indicators.find((i) => i.key === key), segment.name)),
    h('td', { class: 'conf' }, h('span', { class: `confidence ${segment.confidence.toLowerCase()}`, title: `${segment.confidence} confidence · ${segment.tokenCount} tokens` }, h('span', { class: 'bars' }, h('i'), h('i'), h('i')), segment.confidence === 'Medium' ? 'Med' : segment.confidence)),
  );
}

function heatmap() {
  const { snapshot } = state.data;
  return h(
    'section',
    { class: 'card heatmap' },
    h('div', { class: 'card-head' }, h('h2', null, 'Radar heatmap'), h('span', { class: 'muted small' }, 'Worst first · scores 0–100, higher is healthier · click a row')),
    h(
      'div',
      { class: 'scroll-x' },
      h(
        'table',
        null,
        h('thead', null, h('tr', null, h('th', null, 'Segment'), h('th', null, 'Health'), INDICATORS.map(([, label]) => h('th', null, label)), h('th', null, 'Confidence'))),
        h('tbody', null, byWorst(snapshot.segments).map((seg) => heatRow(seg)), heatRow(snapshot.benchmark, { benchmark: true })),
      ),
    ),
  );
}

function scopeCard() {
  return h(
    'section',
    { class: 'card scope-card' },
    h('div', { class: 'card-head' }, h('h2', null, 'Scope'), h('span', { class: 'muted small' }, 'further out = more stress')),
    radarScope(state.data.snapshot.segments, openSegment),
  );
}

function readoutCard() {
  const { snapshot } = state.data;
  if (!snapshot.insights.length) return null;
  const copy = () =>
    navigator.clipboard
      .writeText(snapshot.share)
      .then(() => toast('Post copied', 'ok'))
      .catch(() => showModal('Copy this post', h('p', null, snapshot.share)));
  return h(
    'section',
    { class: 'card readout' },
    h('div', { class: 'card-head' }, h('h2', null, 'What this snapshot says'), h('button', { class: 'ghost small', id: 'share-button', onclick: copy, title: snapshot.share }, 'Copy as post')),
    h(
      'ul',
      null,
      snapshot.insights.map((i) => {
        const body = [h('b', null, i.title), h('span', null, i.text)];
        return h('li', null, i.segmentKey ? h('button', { class: 'insight', onclick: () => openSegment(i.segmentKey) }, body) : h('div', { class: 'insight' }, body));
      }),
    ),
  );
}

function alertsCard() {
  const { snapshot } = state.data;
  const icon = (a) => (a.type === 'new_flag' ? h('span', { class: 'alert-icon flag', 'aria-label': 'New flag' }, '⚑') : h('span', { class: `alert-icon ${a.direction}`, 'aria-label': a.direction === 'worse' ? 'Status worse' : 'Status better' }, a.direction === 'worse' ? '▼' : '▲'));
  return h(
    'section',
    { class: 'card alerts' },
    h('div', { class: 'card-head' }, h('h2', null, 'Alerts'), h('span', { class: 'muted small' }, 'new flags and status changes since the last snapshot')),
    snapshot.alerts.length
      ? h(
          'ul',
          null,
          snapshot.alerts.map((a) =>
            h(
              'li',
              null,
              h(
                'button',
                { class: 'alert', onclick: () => a.segmentKey !== 'benchmark' && openSegment(a.segmentKey) },
                icon(a),
                h('span', null, h('b', null, a.type === 'new_flag' ? `${a.segmentName}: ${a.title}` : `${a.segmentName}: ${a.from} → ${a.to}`), h('span', { class: 'alert-text' }, a.text), a.confidence && h('span', { class: 'muted small' }, `Indicator · ${a.confidence} confidence`)),
              ),
            ),
          ),
        )
      : h('p', { class: 'muted' }, snapshot.previousId ? 'No new flags or status changes since the previous snapshot.' : 'First snapshot: alerts appear from the next refresh.'),
  );
}

function segmentCard(segment) {
  const open = () => openSegment(segment.key);
  const top = segment.topFlag;
  return h(
    'article',
    { class: `card segment ${STATUS[segment.status].cls}`, tabindex: 0, onclick: open, onkeydown: (e) => e.key === 'Enter' && open(), 'aria-label': `Open ${segment.name}` },
    h('div', { class: 'card-head' }, h('h3', null, segment.name), statusPill(segment.status)),
    h('div', { class: 'segment-score' }, h('strong', { class: 'num' }, segment.score ?? '–'), sparkline(segment.sparkline, { label: `${segment.name} score` })),
    h('div', { class: 'row' }, trendChip(segment.trend)),
    h('div', { class: 'row' }, confidenceChip(segment.confidence), h('span', { class: 'muted small' }, `${count(segment.tokenCount)} tokens`)),
    h('p', { class: `top-flag ${top ? '' : 'clear'}` }, top ? [h('span', { 'aria-hidden': 'true' }, '⚑ '), top.observation] : 'No component has reached the flag threshold.'),
    h('div', { class: 'row spread muted small' }, h('span', null, `${segment.flagCount} flag${segment.flagCount === 1 ? '' : 's'}`), segment.watched && h('span', { class: 'eye' }, '◉ watching')),
  );
}

function notices() {
  const { snapshot, app } = state.data;
  const excluded = snapshot.universe.excludedCounts ?? {};
  const labels = { stablecoins: 'stablecoins', 'wrapped-tokens': 'wrapped tokens', 'mostly-off-solana': 'mostly off-Solana tokens' };
  const excludedText = Object.entries(excluded).map(([k, n]) => `${n} ${labels[k] ?? k}`).join(', ');
  const items = [
    snapshot.unresolved.length > 0 &&
      h('div', { class: 'notice' }, h('b', null, 'Unresolved categories (skipped): '), snapshot.unresolved.map((u) => `“${u.match}” for ${u.segment}`).join('; '), '. Check config/segments.json.'),
    snapshot.warnings.length > 0 && h('details', { class: 'notice' }, h('summary', null, `${snapshot.warnings.length} data warning${snapshot.warnings.length === 1 ? '' : 's'} in this snapshot`), h('ul', null, snapshot.warnings.map((w) => h('li', null, w)))),
    excludedText && h('div', { class: 'notice quiet' }, `Left out of the ${app.mode === 'demo' ? 'sample ' : ''}universe: ${excludedText}. `, link('/methodology', null, 'Why?')),
  ].filter(Boolean);
  return items.length ? h('section', { class: 'notices' }, items) : null;
}

function watchTeaser() {
  const { watch } = state.data;
  if (!watch.length) return null;
  return h(
    'section',
    { class: 'card teaser' },
    h('div', { class: 'card-head' }, h('h2', null, 'Under investigation'), link('/watch', { class: 'button' }, 'Open watchlist →')),
    h('div', { class: 'teaser-row' }, watch.map((w) => link(`/segment/${w.key}`, { class: 'teaser-item' }, h('b', null, w.name), h('span', { class: 'num' }, `${w.baselineScore ?? '–'} → ${w.currentScore ?? '–'}`), verdictBadge(w.verdict), h('span', { class: 'muted small' }, `${w.daysSince} d since flagged`)))),
  );
}

function radarPage() {
  const { snapshot } = state.data;
  if (!snapshot) return emptyState();
  return [
    h('div', { class: 'overview' }, h('div', { class: 'col' }, hero(), heatmap()), h('div', { class: 'col side' }, readoutCard(), scopeCard(), alertsCard())),
    watchTeaser(),
    h('h2', { class: 'section-title' }, 'Segments'),
    h('div', { class: 'segment-grid' }, byWorst(snapshot.segments).map(segmentCard)),
    notices(),
  ];
}

/* ---------- watchlist ---------- */

function verdictBadge(verdict) {
  const [cls, arrow] = verdict === 'Improving' ? ['improving', '▲'] : verdict === 'Deteriorating' ? ['deteriorating', '▼'] : ['flat', '▶'];
  return h('span', { class: `verdict ${cls}` }, `${arrow} ${verdict}`);
}

async function unwatch(key) {
  try {
    await api(`/api/watch?key=${encodeURIComponent(key)}`, { method: 'DELETE' });
    toast('Removed from the watchlist');
  } catch (err) {
    toast(err.message, 'error');
  }
  await load();
}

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

function watchPage() {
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

/* ---------- segment drawer ---------- */

function watchPanel(detail) {
  const { segment, watch } = detail;
  if (segment.key === 'benchmark' || state.data.app.readOnly) return null;
  const input = h('textarea', { rows: watch ? 1 : 2, maxlength: 500, id: 'watch-note', placeholder: 'What are you checking, and why? (optional)' });
  if (watch) input.value = watch.note;
  const save = async () => {
    try {
      await api('/api/watch', { method: 'POST', body: { key: segment.key, note: input.value } });
      toast(watch ? 'Note saved' : `${segment.name} marked as investigating`, 'ok');
      await load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };
  return h(
    'section',
    { class: `panel watch-panel ${watch ? 'watching' : ''}` },
    watch
      ? h('div', { class: 'row spread' }, h('h3', null, '◉ Under investigation'), verdictBadge(watch.verdict))
      : h('h3', null, 'Investigate this segment'),
    watch && h('p', null, `Flagged ${day(watch.flaggedAt)} at `, h('b', null, watch.baselineScore), '. Now ', h('b', null, watch.currentScore ?? '–'), ` (${watch.change > 0 ? '+' : ''}${watch.change ?? '–'}), ${watch.daysSince} days on.`),
    h('label', { for: 'watch-note', class: 'sr-only' }, 'Investigation note'),
    input,
    h('div', { class: 'row' }, h('button', { class: watch ? '' : 'primary', id: 'watch-button', onclick: save }, watch ? 'Save note' : 'Mark as investigating'), watch && h('button', { class: 'ghost', onclick: () => unwatch(segment.key) }, 'Stop watching'), watch && link('/watch', { class: 'button' }, 'Watchlist →')),
  );
}

function flagCard(flag, open) {
  const e = flag.evidence;
  return h(
    'article',
    { class: 'flag-card' },
    h('div', { class: 'row spread' }, h('h4', null, '⚑ ', flag.title), h('span', { class: 'row' }, h('span', { class: 'tag' }, flag.indicatorLabel), confidenceChip(flag.confidence))),
    h('p', { class: 'observation' }, flag.observation),
    h(
      'div',
      { class: 'evidence' },
      h('span', null, 'Value ', h('b', { class: 'num' }, formatValue(e.value, e.unit))),
      e.benchmark !== null && h('span', null, 'Benchmark ', h('b', { class: 'num' }, formatValue(e.benchmark, e.unit))),
      h('span', null, 'Stress ', h('b', { class: 'num' }, e.stress.toFixed(2)), ` (ramp ${formatValue(e.lo, e.unit)} → ${formatValue(e.hi, e.unit)})`),
      h('span', null, 'Samples ', h('b', { class: 'num' }, e.sampleSize)),
    ),
    h(
      'details',
      { open: open || null },
      h('summary', null, 'Possible explanations and on-chain checks'),
      h('div', { class: 'two' }, h('div', null, h('h5', null, 'Could mean'), h('ul', null, flag.couldMean.map((x) => h('li', null, x)))), h('div', null, h('h5', null, 'Check on-chain'), h('ul', { class: 'checks' }, flag.checkOnChain.map((x) => h('li', null, x))))),
    ),
  );
}

function breakdown(segment, threshold) {
  return h(
    'section',
    { class: 'panel' },
    h('h3', null, 'Indicator breakdown'),
    Object.values(segment.indicators).map((indicator) =>
      h(
        'div',
        { class: 'indicator' },
        h('div', { class: 'indicator-head' }, statusIcon(statusFor(indicator.score), 15), h('h4', null, indicator.label), h('strong', { class: 'num' }, indicator.score ?? 'n/a'), h('span', { class: 'muted small' }, `${Math.round(indicator.coverage * 100)}% of weight available`)),
        indicator.components.map((c) =>
          h(
            'div',
            { class: `component ${c.available ? '' : 'dropped'}` },
            h('div', { class: 'component-name' }, h('b', null, c.label), h('span', { class: 'muted small' }, `weight ${c.weight}`)),
            h('div', { class: 'component-value' }, h('span', { class: 'num' }, formatValue(c.value, c.unit)), h('span', { class: 'muted small' }, c.benchmark === null ? ' ' : `bench ${formatValue(c.benchmark, c.unit)}`)),
            stressBar(c, threshold),
            h('p', { class: 'component-evidence' }, c.evidence),
          ),
        ),
      ),
    ),
  );
}

const COLUMNS = [
  ['name', 'Token', (t) => t.name],
  ['marketCap', 'Market cap', (t) => t.marketCap],
  ['change7d', '7d', (t) => t.change7d],
  ['change30d', '30d', (t) => t.change30d],
  ['volumeTrend', 'Vol. trend', (t) => t.volumeTrend],
  ['liquidity', 'On-chain liq.', (t) => t.liquidity],
  ['liquidityToMcap', 'Liq ÷ mcap', (t) => t.liquidityToMcap],
  ['trades24h', 'Trades 24h', (t) => t.trades24h],
];
const PAGE_SIZE = 25;

function tokenTable(segment) {
  const demo = state.data.app.mode === 'demo';
  const body = h('tbody');
  const more = h('div', { class: 'row' });
  const head = h('tr');
  function paint() {
    const { sort, dir, query, all } = state.table;
    const getter = COLUMNS.find((c) => c[0] === sort)[2];
    const q = query.trim().toLowerCase();
    const rows = segment.tokens
      .filter((t) => !q || t.name.toLowerCase().includes(q) || t.symbol.toLowerCase().includes(q))
      .sort((a, b) => {
        const x = getter(a);
        const y = getter(b);
        if (x === null || x === undefined) return 1;
        if (y === null || y === undefined) return -1;
        return typeof x === 'string' ? x.localeCompare(y) * dir : (x - y) * dir;
      });
    const change = (v) => h('td', { class: `num ${v > 0 ? 'up' : v < 0 ? 'down' : ''}` }, pct(v));
    body.replaceChildren(
      ...rows.slice(0, all ? rows.length : PAGE_SIZE).map((t) => {
        const label = [h('b', null, t.symbol), h('span', { class: 'muted' }, t.name)];
        return h(
          'tr',
          null,
          h(
            'td',
            { class: 'token' },
            demo
              ? h('span', { class: 'token-link', title: 'Sample token: no CoinGecko page' }, label)
              : h('a', { class: 'token-link', href: `https://www.coingecko.com/en/coins/${encodeURIComponent(t.id)}`, target: '_blank', rel: 'noopener noreferrer', title: 'Open on CoinGecko' }, label, h('span', { class: 'ext' }, '↗')),
            t.thin && h('span', { class: 'tag thin', title: 'Under $50k of on-chain liquidity' }, 'thin'),
            t.dormant && h('span', { class: 'tag dormant', title: 'No trade in the top pool, or under $1k on-chain volume, in 24h' }, 'dormant'),
          ),
          h('td', { class: 'num' }, usd(t.marketCap)),
          change(t.change7d),
          change(t.change30d),
          h('td', { class: 'num' }, isNum(t.volumeTrend) ? `${t.volumeTrend.toFixed(2)}×` : '–'),
          h('td', { class: 'num' }, usd(t.liquidity)),
          h('td', { class: 'num' }, isNum(t.liquidityToMcap) ? `${(t.liquidityToMcap * 100).toFixed(2)}%` : '–'),
          h('td', { class: 'num', title: isNum(t.traders24h) ? `${t.traders24h} unique traders in the top pool` : 'No pool data' }, count(t.trades24h)),
        );
      }),
    );
    if (!rows.length) body.append(h('tr', null, h('td', { class: 'muted', colspan: COLUMNS.length }, q ? 'No token matches that filter.' : 'No tokens in this segment.')));
    head.replaceChildren(
      ...COLUMNS.map(([key, label]) =>
        h(
          'th',
          { 'aria-sort': sort === key ? (dir > 0 ? 'ascending' : 'descending') : 'none' },
          h('button', { onclick: () => ((state.table.dir = sort === key ? -dir : key === 'name' ? 1 : -1), (state.table.sort = key), paint()) }, label, sort === key ? (dir > 0 ? ' ▲' : ' ▼') : ''),
        ),
      ),
    );
    more.replaceChildren(
      h('span', { class: 'muted small' }, `Showing ${Math.min(rows.length, all ? rows.length : PAGE_SIZE)} of ${rows.length} tokens. “Trades 24h” counts the top pool.`),
      rows.length > PAGE_SIZE ? h('button', { class: 'ghost', onclick: () => ((state.table.all = !all), paint()) }, all ? 'Show fewer' : 'Show all') : '',
    );
  }
  paint();
  const search = h('input', { type: 'search', placeholder: 'Filter tokens', 'aria-label': 'Filter tokens', oninput: (e) => ((state.table.query = e.target.value), paint()) });
  search.value = state.table.query;
  return h('section', { class: 'panel' }, h('div', { class: 'row spread' }, h('h3', null, 'Tokens'), h('span', { class: 'row' }, search, h('a', { class: 'button', href: `/api/export/${segment.key}.csv` }, 'Export CSV'))), h('div', { class: 'scroll-x' }, h('table', { class: 'tokens' }, h('thead', null, head), body)), more);
}

function drawerContent(detail) {
  const { segment, benchmark, snapshot, history: scores, watch } = detail;
  const app = detail.app;
  const titles = Object.fromEntries(segment.flags.map((f) => [f.component, f.title]));
  const flagTitle = (id) => titles[id.split(':')[1]] ?? FLAG_NAMES[id.split(':')[1]] ?? id;
  return [
    h(
      'div',
      { class: 'drawer-head' },
      h('div', { class: 'row spread' }, h('div', { class: 'row' }, h('h2', { id: 'drawer-title' }, segment.name), statusPill(segment.status), confidenceChip(segment.confidence)), h('button', { class: 'ghost close', onclick: () => navigate('/'), 'aria-label': 'Close' }, '✕')),
      h('div', { class: 'row spread' }, h('div', { class: 'row' }, sourceChip(app), h('span', { class: 'muted small' }, 'Indicators, not proof of on-chain activity or project health.')), h('span', { class: 'muted small' }, `Snapshot ${dateTime(snapshot.createdAt)}`)),
    ),
    h(
      'div',
      { class: 'drawer-body' },
      h(
        'div',
        { class: 'summary' },
        h('div', { class: 'big' }, h('strong', { class: 'num-big' }, segment.score ?? '–'), h('span', null, '/100')),
        h('div', null, trendChip(segment.trend, { long: true }), h('p', { class: 'muted small' }, `${count(segment.tokenCount)} tokens · ${Math.round(segment.coverage.onchain * 100)}% with on-chain data · ${Math.round(segment.coverage.history * 100)}% of market cap with 30-day history`), h('p', { class: 'muted small' }, `Market cap ${usd(segment.totals.marketCap)} · 24h volume ${usd(segment.totals.volume24h)} · on-chain liquidity ${usd(segment.totals.liquidity)}`)),
        h('div', { class: 'row export' }, h('a', { class: 'button primary', href: `/api/brief/${segment.key}?format=html`, target: '_blank', rel: 'noopener' }, 'Export brief ↗'), h('a', { class: 'button', href: `/api/brief/${segment.key}?format=md&download=1` }, '.md')),
      ),
      watchPanel(detail),
      h(
        'div',
        { class: 'chart-row' },
        h('section', { class: 'panel' }, h('h3', null, 'Shape against the benchmark'), spider(segment, benchmark)),
        h('section', { class: 'panel' }, h('h3', null, 'Score history'), historyChart(scores, { watchedSince: watch?.flaggedAt ?? null, flagTitle })),
      ),
      h('section', { class: 'panel' }, h('h3', null, `Flags (${segment.flags.length})`, h('span', { class: 'muted small' }, ' indicators worth investigating')), segment.flags.length ? segment.flags.map((f, i) => flagCard(f, i === 0)) : h('p', { class: 'muted' }, 'No component has reached the flag threshold in this snapshot.')),
      breakdown(segment, 0.6),
      segment.concentration && h('section', { class: 'panel' }, h('h3', null, 'Liquidity concentration'), concentrationBar(segment.concentration)),
      segment.tokens && tokenTable(segment),
      h(
        'section',
        { class: 'panel quiet' },
        h('p', { class: 'muted small' }, `Categories: ${(segment.categories ?? []).map((c) => c.name).join(', ') || 'whole universe'}.`, segment.unresolved?.length ? ` Unresolved and skipped: ${segment.unresolved.join(', ')}.` : ''),
        attestationBlock(snapshot.attestation, snapshot.id),
      ),
    ),
  ];
}

const FLAG_NAMES = {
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

let lastFocus = null;
async function syncDrawer() {
  const key = segmentKey();
  const root = $('drawer-root');
  if (!key) {
    if (root.childElementCount) {
      root.replaceChildren();
      document.body.classList.remove('drawer-open');
      lastFocus?.focus?.();
    }
    state.drawer = null;
    return;
  }
  const fresh = state.drawer?.key !== key;
  if (fresh) {
    lastFocus = document.activeElement;
    state.drawer = { key };
    Object.assign(state.table, { sort: 'marketCap', dir: -1, query: '', all: false });
    root.replaceChildren(h('div', { class: 'scrim', onclick: () => navigate('/') }), h('aside', { class: 'drawer', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'drawer-title' }, h('p', { class: 'muted loading' }, 'Loading segment…')));
    document.body.classList.add('drawer-open');
  }
  try {
    const detail = await api(`/api/segment/${encodeURIComponent(key)}`);
    if (segmentKey() !== key) return;
    const panel = root.querySelector('.drawer');
    const scroll = panel.scrollTop;
    panel.replaceChildren(...drawerContent(detail).filter(Boolean));
    panel.scrollTop = fresh ? 0 : scroll;
    if (fresh) panel.querySelector('.close')?.focus({ preventScroll: true });
  } catch (err) {
    toast(err.message, 'error');
    navigate('/');
  }
}

/* ---------- methodology ---------- */

async function methodologyPage() {
  const m = await api('/api/methodology');
  const t = m.thresholds;
  const fmt = (v, unit) => formatValue(v, unit);
  const bands = t.status.map((b, i) => `${b.label} ${i === 0 ? `${b.min}+` : b.min === 0 ? `below ${t.status[i - 1].min}` : `${b.min}–${t.status[i - 1].min - 1}`}`);
  const table = (head, rows) => h('div', { class: 'scroll-x' }, h('table', { class: 'doc' }, h('thead', null, h('tr', null, head.map((x) => h('th', null, x)))), h('tbody', null, rows.map((r) => h('tr', null, r.map((c) => h('td', null, c)))))));
  const excluded = m.universe?.excludedSample?.filter((e) => e.reason === 'mostly-off-solana').slice(0, 8) ?? [];
  return h(
    'article',
    { class: 'methodology' },
    h('h1', null, 'Methodology'),
    h('p', { class: 'statement' }, m.app.disclaimer, ' A flag is an indicator that may suggest where to look. It is not a finding about any project.'),
    h('h2', null, 'How a score is built'),
    h('p', null, 'Each component maps a raw metric to a stress value with a linear ramp: 0 at the first number, 1 at the second, clamped. An indicator is 100 × (1 − weighted stress). Components without data are dropped and their weight is spread over the rest; coverage is shown beside the indicator.'),
    Object.values(t.indicators).map((i) => [
      h('h3', null, `${i.label} · ${Math.round(i.weight * 100)}% of health`, h('span', { class: 'muted' }, ` — ${i.meaning}`)),
      table(['Component', 'Metric', 'Stress ramp (0 → 1)', 'Weight'], Object.values(i.components).map((c) => [c.label, c.metric, `${fmt(c.lo, c.unit)} → ${fmt(c.hi, c.unit)}`, c.weight])),
    ]),
    h('h2', null, 'Rolling up'),
    h(
      'ul',
      null,
      h('li', null, 'Segment health is the weighted mean of the available indicators.'),
      h('li', null, `Status: ${bands.join(', ')}.`),
      h('li', null, `Confidence: High with at least ${t.confidence.high.tokens} tokens, ${t.confidence.high.onchainCoverage * 100}% on-chain coverage and ${t.confidence.high.historyCoverage * 100}% of market cap with history. Medium with at least ${t.confidence.medium.tokens} tokens and ${t.confidence.medium.onchainCoverage * 100}% on-chain coverage. Otherwise Low.`),
      h('li', null, `Trend: change against the snapshot nearest to ${t.trend.days} days ago (within ${t.trend.toleranceDays} days), Improving or Worsening at ±${t.trend.points} points.`),
      h('li', null, `A flag fires when a component's stress is ${t.flagStress} or higher. An alert is a new flag or a status change since the previous snapshot.`),
      h('li', null, `Watchlist verdicts compare with the baseline score: ±${t.watch.points} points.`),
      h('li', null, `Constants: “thin” is under ${usd(t.thinLiquidityUsd)} on-chain liquidity; “dormant” is no trade in the top pool or under ${usd(t.dormantVolumeUsd)} on-chain volume in 24h; breadth counts falls beyond ${Math.abs(t.breadthDropPct)}%; one token's gain counts for at most +${t.maxTokenGainPct}% in the weighted change; the volume trend uses the ${t.historyTopN} largest tokens per segment.`),
      h('li', null, 'The benchmark is the whole Solana universe scored the same way, without the two components that compare against the benchmark. The ecosystem score is the benchmark’s score.'),
    ),
    h('h2', null, 'Data sources'),
    m.app.mode === 'demo' && h('p', { class: 'statement' }, `${m.app.sampleNotice}: this instance uses a synthetic generator and calls none of the endpoints below.`),
    table(
      ['CoinGecko API endpoint', 'Used for', 'Cached'],
      [
        ['/coins/categories/list', 'Resolving segment categories by id or exact name', '24 h'],
        ['/coins/markets?category=…', 'Universe and segment members: market cap, volume, 24h, 7d and 30d change', '10 min'],
        ['/coins/list?include_platform=true', 'Solana mint addresses', '24 h'],
        ['/onchain/networks/solana/tokens/multi/{mints}?include=top_pools', 'On-chain liquidity, volume, supply value and top-pool trade counts', '10 min'],
        ['/coins/{id}/market_chart?days=31&interval=daily', '30-day volume history for the largest tokens', '6 h'],
      ],
    ),
    h('p', null, m.app.autoRefreshMinutes ? `This instance refreshes every ${m.app.autoRefreshMinutes} minutes, and on demand.` : 'This instance refreshes on demand.', m.stats?.apiCalls ? ` The latest refresh used ${m.stats.apiCalls} API calls (${m.stats.cacheHits} served from cache).` : ''),
    h('h2', null, 'Universe and cleaning'),
    h('ul', null, h('li', null, 'The universe is the Solana ecosystem category, plus members of the segment categories that have a Solana mint.'), h('li', null, 'Stablecoins and wrapped tokens are left out: their volume would swamp the benchmark.'), h('li', null, `Tokens of ${usd(t.universe.bridgedMinMarketCap)} or more whose supply on Solana is worth under ${t.universe.bridgedMinSupplyShare * 100}% of their market cap are left out as mostly living on another chain.`, excluded.length ? ` Largest in this snapshot: ${excluded.map((e) => e.symbol).join(', ')}.` : '')),
    m.segments.length > 0 && table(['Segment', 'Categories matched', 'Unresolved (skipped)'], m.segments.map((x) => [x.name, x.categories.map((c) => c.id).join(', ') || '–', x.unresolved.join(', ') || '–'])),
    h('h2', null, 'Calibration notes'),
    h('ul', null, h('li', null, 'On the first live run against the CoinGecko API (4 Dec 2026), across about 2,900 tokens, roughly 70% were dormant, thin, or down more than 20% over 30 days. Those three components sit near full stress for most segments, so differences between segments come mainly from the other nine.'), h('li', null, 'The ramps are kept at their specified starting values so that scores stay comparable. Compare a segment with the benchmark row before reading a single number on its own.'), h('li', null, 'The +200% cap on one token’s gain was added after a $0.1M token reporting +2,872,366% turned a falling segment’s weighted change strongly positive.')),
    h('h2', null, 'Attestation on Solana'),
    h('p', null, 'After a refresh the snapshot is serialised with sorted keys and fixed decimals, hashed with SHA-256, and the hash is sent to the SPL Memo program as ', h('code', null, 'chr:v1:<snapshotId>:<sha256>'), '. Verify recomputes the hash from the stored file and compares it with the transaction. This shows what was flagged and when, and that the stored record has not been edited since. It says nothing about whether the market data itself was right.'),
    h('h2', null, 'Known limits'),
    h('ul', null, m.limits.map((x) => h('li', null, x))),
  );
}

/* ---------- render and route ---------- */

async function render() {
  hideTip();
  const main = h('main', { class: page() });
  const app = $('app');
  let content;
  if (page() === 'watch') content = watchPage();
  else if (page() === 'methodology') {
    try {
      content = await methodologyPage();
    } catch (err) {
      content = h('p', null, err.message);
    }
  } else content = radarPage();
  main.append(...[content].flat().filter(Boolean));
  const scroll = window.scrollY;
  app.replaceChildren(...[header(), ...banners(), main, footer()].filter(Boolean));
  window.scrollTo(0, scroll);
  document.title = `${page() === 'watch' ? 'Watchlist · ' : page() === 'methodology' ? 'Methodology · ' : ''}Chain Health Radar${state.data.app.mode === 'demo' ? ' (SAMPLE DATA)' : ''}`;
}

async function load() {
  state.data = await api('/api/latest');
  await render();
  await syncDrawer();
}

let currentPage = null;
async function route() {
  if (!state.data) return;
  const next = page();
  if (next !== currentPage) {
    currentPage = next;
    await render();
    window.scrollTo(0, 0);
  }
  await syncDrawer();
}

window.addEventListener('popstate', route);
window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if ($('modal-root').childElementCount) $('modal-root').replaceChildren();
  else if (segmentKey()) navigate('/');
});
window.addEventListener('scroll', hideTip, true);

// Pick up snapshots taken by the scheduler or the command line.
setInterval(async () => {
  if (polling || document.hidden || !state.data) return;
  try {
    const next = await api('/api/latest');
    if (next.refresh.running) {
      state.data.refresh = next.refresh;
      follow();
    } else if (next.snapshot?.id !== state.data.snapshot?.id && !['TEXTAREA', 'INPUT'].includes(document.activeElement?.tagName)) {
      state.data = next;
      await render();
      await syncDrawer();
    }
  } catch {
    /* server restarting */
  }
}, 30_000);

load()
  .then(() => {
    currentPage = page();
    if (state.data.refresh.running) follow();
  })
  .catch((err) => $('app').replaceChildren(h('main', null, h('section', { class: 'card empty' }, h('h1', null, 'Cannot reach the server'), h('p', null, err.message)))));
