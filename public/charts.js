// Hand-rolled SVG charts: radar scope, sparkline, spider, score history, concentration bar.
import { h, s, isNum, usd, day, dateTime, statusFor, STATUS, showTip, hideTip, withTip } from './ui.js';

const polar = (cx, cy, r, angle) => [cx + r * Math.sin(angle), cy - r * Math.cos(angle)];
const points = (list) => list.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' ');
const clsFor = (score) => STATUS[statusFor(score)].cls;

const SHORT = { 'Pump.fun launches': 'Pump.fun', 'AI & agents': 'AI & agents', 'Liquid staking': 'Liquid stake', Infrastructure: 'Infra' };

/** One blip per segment. Distance from the centre is stress: 100 minus the health score. */
export function radarScope(segments, onOpen) {
  const width = 400;
  const height = 300;
  const cx = width / 2;
  const cy = height / 2;
  const R = 112;
  const radius = (score) => R * (0.14 + 0.86 * ((100 - score) / 100));
  const step = (Math.PI * 2) / Math.max(1, segments.length);

  const rings = [70, 50, 35].map((score) => s('circle', { cx, cy, r: radius(score), class: 'ring' }));
  const sweep = s(
    'g',
    { class: 'sweep' },
    s('path', { d: `M${cx} ${cy} L${polar(cx, cy, R, -0.7).join(' ')} A${R} ${R} 0 0 1 ${polar(cx, cy, R, 0).join(' ')} Z`, class: 'sweep-wedge' }),
    s('line', { x1: cx, y1: cy, x2: cx, y2: cy - R, class: 'sweep-line' }),
  );

  const spokes = [];
  const blips = [];
  segments.forEach((segment, i) => {
    const angle = i * step + step / 2;
    const [ex, ey] = polar(cx, cy, R, angle);
    spokes.push(s('line', { x1: cx, y1: cy, x2: ex, y2: ey, class: 'spoke' }));
    const [lx, ly] = polar(cx, cy, R + 13, angle);
    const side = Math.sin(angle);
    spokes.push(
      s(
        'text',
        { x: lx, y: ly + 4 - Math.cos(angle) * 2, class: 'scope-label', 'text-anchor': side > 0.25 ? 'start' : side < -0.25 ? 'end' : 'middle' },
        SHORT[segment.name] ?? segment.name,
      ),
    );
    if (!isNum(segment.score)) return;
    const [x, y] = polar(cx, cy, radius(segment.score), angle);
    const blip = s(
      'g',
      {
        class: `blip ${clsFor(segment.score)} ${segment.score < 50 ? 'pulse' : ''}`,
        tabindex: 0,
        role: 'button',
        'aria-label': `${segment.name}: ${segment.score}, ${segment.status}`,
        onclick: () => onOpen(segment.key),
        onkeydown: (e) => e.key === 'Enter' && onOpen(segment.key),
      },
      s('circle', { cx: x, cy: y, r: 13, class: 'hit' }),
      segment.score < 50 && s('circle', { cx: x, cy: y, r: 6, class: 'halo' }),
      s('circle', { cx: x, cy: y, r: 5.5, class: 'dot' }),
    );
    blips.push(withTip(blip, [segment.name, `Health ${segment.score} · ${segment.status}`, `${segment.confidence} confidence`]));
  });

  return s(
    'svg',
    { class: 'scope', viewBox: `0 0 ${width} ${height}`, role: 'group', 'aria-label': 'Radar scope: segments further from the centre are under more stress' },
    s('circle', { cx, cy, r: R, class: 'scope-face' }),
    rings,
    spokes,
    sweep,
    blips,
    s('circle', { cx, cy, r: 2.5, class: 'scope-centre' }),
  );
}

export function sparkline(series, { width = 132, height = 36, label = 'Score history' } = {}) {
  const data = series.filter((p) => isNum(p.score));
  if (data.length < 2) return h('span', { class: 'spark-empty' }, 'history starts here');
  const scores = data.map((p) => p.score);
  const lo = Math.max(0, Math.min(...scores) - 6);
  const hi = Math.min(100, Math.max(...scores) + 6);
  const x = (i) => 3 + (i / (data.length - 1)) * (width - 8);
  const y = (v) => height - 4 - ((v - lo) / Math.max(1, hi - lo)) * (height - 8);
  const line = data.map((p, i) => [x(i), y(p.score)]);
  const last = data.at(-1);
  return withTip(
    s(
      'svg',
      { class: 'spark', viewBox: `0 0 ${width} ${height}`, width, height, role: 'img', 'aria-label': `${label}: from ${data[0].score} to ${last.score}` },
      s('polygon', { points: points([[line[0][0], height - 2], ...line, [line.at(-1)[0], height - 2]]), class: 'spark-area' }),
      s('polyline', { points: points(line), class: 'spark-line' }),
      s('circle', { cx: line.at(-1)[0], cy: line.at(-1)[1], r: 3.5, class: `spark-end ${clsFor(last.score)}` }),
    ),
    [label, `${day(data[0].createdAt)}: ${data[0].score}`, `${day(last.createdAt)}: ${last.score}`],
  );
}

/** Score since a segment was flagged, against the baseline taken at that moment. */
export function watchChart(series, baseline) {
  const data = series.filter((p) => isNum(p.score));
  if (data.length < 2 || !isNum(baseline)) return h('p', { class: 'muted small watch-chart-empty' }, 'The line since flagging appears after the next snapshot.');
  const width = 380;
  const height = 100;
  const pad = { l: 5, r: 78, t: 12, b: 17 };
  const scores = [...data.map((p) => p.score), baseline];
  const lo = Math.max(0, Math.min(...scores) - 8);
  const hi = Math.min(100, Math.max(...scores) + 8);
  const t0 = Date.parse(data[0].createdAt);
  const span = Math.max(1, Date.parse(data.at(-1).createdAt) - t0);
  const x = (iso) => pad.l + ((Date.parse(iso) - t0) / span) * (width - pad.l - pad.r);
  const y = (v) => pad.t + (1 - (v - lo) / Math.max(1, hi - lo)) * (height - pad.t - pad.b);
  const line = data.map((p) => [x(p.createdAt), y(p.score)]);
  const last = data.at(-1);
  const endY = line.at(-1)[1];
  const baseY = y(baseline);
  const crowded = Math.abs(endY - baseY) < 13;
  const marks = data.map((p, i) => withTip(s('circle', { cx: line[i][0], cy: line[i][1], r: 10, class: 'hit', tabindex: i === data.length - 1 ? 0 : -1 }), [dateTime(p.createdAt), `Score ${p.score} · ${p.status}`, `Baseline ${baseline}`]));
  return s(
    'svg',
    { viewBox: `0 0 ${width} ${height}`, class: 'watch-chart', role: 'img', 'aria-label': `Score since flagged: baseline ${baseline}, now ${last.score}` },
    s('line', { x1: pad.l, x2: width - pad.r, y1: baseY, y2: baseY, class: 'baseline-ref' }),
    s('text', { x: width - pad.r + 8, y: baseY + (crowded ? (endY > baseY ? -4 : 12) : 4), class: 'tick' }, `baseline ${baseline}`),
    s('polyline', { points: points(line), class: 'series-line' }),
    s('circle', { cx: line.at(-1)[0], cy: endY, r: 4.5, class: 'series-dot ringed' }),
    s('text', { x: width - pad.r + 8, y: endY + (crowded ? (endY > baseY ? 12 : -4) : 4), class: 'tick strong' }, `now ${last.score}`),
    s('text', { x: pad.l, y: height - 3, class: 'tick' }, `flagged ${day(data[0].createdAt)}`),
    s('text', { x: width - pad.r, y: height - 3, class: 'tick', 'text-anchor': 'end' }, day(last.createdAt)),
    marks,
  );
}

export function spider(segment, benchmark) {
  const width = 380;
  const height = 270;
  const cx = width / 2;
  const cy = height / 2 + 2;
  const R = 92;
  const axes = Object.values(segment.indicators);
  const step = (Math.PI * 2) / axes.length;
  const at = (i, score) => polar(cx, cy, (R * score) / 100, i * step);
  const shape = (indicators) => axes.map((a, i) => at(i, indicators[a.key]?.score ?? 0));

  const grid = [25, 50, 75, 100].map((level) => s('polygon', { points: points(axes.map((_, i) => at(i, level))), class: 'web' }));
  const labels = axes.map((a, i) => {
    const [x, y] = polar(cx, cy, R + 16, i * step);
    const side = Math.sin(i * step);
    const anchor = side > 0.3 ? 'start' : side < -0.3 ? 'end' : 'middle';
    const dy = Math.cos(i * step) > 0.3 ? -10 : Math.cos(i * step) < -0.3 ? 10 : -2;
    return s(
      'text',
      { x, y: y + dy, 'text-anchor': anchor, class: 'axis-label' },
      s('tspan', { x }, a.short),
      s('tspan', { x, dy: 14, class: 'axis-value' }, isNum(a.score) ? String(a.score) : 'n/a'),
    );
  });
  const markers = axes.map((a, i) => {
    const mine = a.score;
    const theirs = benchmark.indicators[a.key]?.score;
    const [x, y] = at(i, mine ?? 0);
    const group = s(
      'g',
      { tabindex: 0, class: 'vertex' },
      s('circle', { cx: x, cy: y, r: 13, class: 'hit' }),
      isNum(mine) && s('circle', { cx: x, cy: y, r: 4, class: 'series-dot' }),
    );
    return withTip(group, [a.label, `${segment.name}: ${mine ?? 'n/a'}`, `Solana benchmark: ${theirs ?? 'n/a'}`]);
  });

  return h(
    'figure',
    { class: 'chart' },
    s(
      'svg',
      { viewBox: `0 0 ${width} ${height}`, class: 'spider', role: 'img', 'aria-label': `Indicator scores for ${segment.name} against the Solana benchmark. Higher is healthier.` },
      grid,
      axes.map((_, i) => s('line', { x1: cx, y1: cy, x2: at(i, 100)[0], y2: at(i, 100)[1], class: 'web' })),
      s('polygon', { points: points(shape(benchmark.indicators)), class: 'bench-shape' }),
      s('polygon', { points: points(shape(segment.indicators)), class: 'series-shape' }),
      labels,
      markers,
    ),
    h('figcaption', { class: 'legend' }, h('span', null, h('i', { class: 'key series' }), segment.name), h('span', null, h('i', { class: 'key bench' }), 'Solana benchmark'), h('span', { class: 'muted' }, 'outer edge = 100 (healthier)')),
  );
}

export function historyChart(history, { watchedSince = null, flagTitle = (id) => id } = {}) {
  const data = history.filter((p) => isNum(p.score));
  if (data.length < 2) {
    return h('p', { class: 'muted' }, 'Score history appears after the second snapshot.');
  }
  const width = 640;
  const height = 220;
  const pad = { l: 28, r: 74, t: 16, b: 24 };
  const times = data.map((p) => Date.parse(p.createdAt));
  const t0 = times[0];
  const span = Math.max(1, times.at(-1) - t0);
  const x = (t) => pad.l + ((t - t0) / span) * (width - pad.l - pad.r);
  const y = (v) => pad.t + (1 - v / 100) * (height - pad.t - pad.b);
  const line = data.map((p, i) => [x(times[i]), y(p.score)]);

  const bands = [
    { label: 'Healthy 70+', at: 70, mid: 85 },
    { label: 'Watch 50+', at: 50, mid: 60 },
    { label: 'Weakening 35+', at: 35, mid: 42.5 },
    { label: 'Stressed', at: 0, mid: 18 },
  ];
  const ticks = Math.min(5, data.length);
  const xLabels = Array.from({ length: ticks }, (_, k) => {
    const t = t0 + (span * k) / (ticks - 1);
    return s('text', { x: x(t), y: height - 6, class: 'tick', 'text-anchor': k === 0 ? 'start' : k === ticks - 1 ? 'end' : 'middle' }, day(new Date(t).toISOString()));
  });

  const marks = data
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => p.newFlags.length)
    .map(({ p, i }) => {
      const [px, py] = line[i];
      const top = Math.max(pad.t - 8, py - 17);
      return s('path', { d: `M${px - 5} ${top} h10 l-5 8 z`, class: 'flag-mark', 'aria-hidden': 'true' });
    });

  const watchX = watchedSince && Date.parse(watchedSince) >= t0 ? x(Date.parse(watchedSince)) : null;
  const cross = s('line', { y1: pad.t, y2: height - pad.b, class: 'crosshair', visibility: 'hidden' });
  const dot = s('circle', { r: 4.5, class: 'series-dot ringed', visibility: 'hidden' });

  const svg = s(
    'svg',
    { viewBox: `0 0 ${width} ${height}`, class: 'history', tabindex: 0, role: 'img', 'aria-label': `Health score history from ${data[0].score} to ${data.at(-1).score}. Use arrow keys to step through snapshots.` },
    bands.map((b) => [
      b.at > 0 && s('line', { x1: pad.l, x2: width - pad.r, y1: y(b.at), y2: y(b.at), class: 'grid' }),
      s('text', { x: width - pad.r + 8, y: y(b.mid) + 3, class: 'tick' }, b.label),
    ]),
    [0, 50, 100].map((v) => s('text', { x: pad.l - 6, y: y(v) + 3, class: 'tick', 'text-anchor': 'end' }, String(v))),
    s('line', { x1: pad.l, x2: width - pad.r, y1: y(0), y2: y(0), class: 'baseline' }),
    xLabels,
    watchX !== null && [
      s('line', { x1: watchX, x2: watchX, y1: pad.t, y2: y(0), class: 'watch-line' }),
      s('text', { x: watchX + 4, y: y(0) - 6, class: 'tick watch-text' }, 'flagged'),
    ],
    s('polygon', { points: points([[line[0][0], y(0)], ...line, [line.at(-1)[0], y(0)]]), class: 'series-area' }),
    s('polyline', { points: points(line), class: 'series-line' }),
    marks,
    s('circle', { cx: line.at(-1)[0], cy: line.at(-1)[1], r: 4.5, class: 'series-dot ringed' }),
    cross,
    dot,
  );

  let index = data.length - 1;
  function point(i, clientX, clientY) {
    index = Math.max(0, Math.min(data.length - 1, i));
    const [px, py] = line[index];
    for (const [node, attrs] of [[cross, { x1: px, x2: px }], [dot, { cx: px, cy: py }]]) {
      for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
      node.setAttribute('visibility', 'visible');
    }
    const p = data[index];
    const box = svg.getBoundingClientRect();
    showTip(clientX ?? box.left + (px / width) * box.width, clientY ?? box.top + (py / height) * box.height, [
      dateTime(p.createdAt),
      `Score ${p.score} · ${p.status}`,
      ...p.newFlags.slice(0, 4).map((id) => `New flag: ${flagTitle(id)}`),
      p.newFlags.length > 4 && `+${p.newFlags.length - 4} more new flags`,
      p.attested && 'Attested on Solana',
    ]);
  }
  const leave = () => {
    cross.setAttribute('visibility', 'hidden');
    dot.setAttribute('visibility', 'hidden');
    hideTip();
  };
  svg.addEventListener('pointermove', (e) => {
    const box = svg.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * width;
    let best = 0;
    line.forEach(([lx], i) => Math.abs(lx - px) < Math.abs(line[best][0] - px) && (best = i));
    point(best, e.clientX, e.clientY);
  });
  svg.addEventListener('pointerleave', leave);
  svg.addEventListener('blur', leave);
  svg.addEventListener('focus', () => point(index));
  svg.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    point(index + (e.key === 'ArrowLeft' ? -1 : 1));
  });

  return h(
    'figure',
    { class: 'chart' },
    svg,
    h('figcaption', { class: 'legend' }, h('span', null, h('i', { class: 'key series' }), 'Health score'), h('span', null, h('i', { class: 'key flag' }), 'new flag'), watchX !== null && h('span', null, h('i', { class: 'key watched' }), 'flagged for investigation')),
    h(
      'details',
      { class: 'table-view' },
      h('summary', null, 'View as table'),
      h(
        'table',
        null,
        h('thead', null, h('tr', null, h('th', null, 'Snapshot'), h('th', null, 'Score'), h('th', null, 'Status'), h('th', null, 'New flags'))),
        h('tbody', null, [...data].reverse().map((p) => h('tr', null, h('td', null, dateTime(p.createdAt)), h('td', { class: 'num' }, p.score), h('td', null, p.status), h('td', null, p.newFlags.map(flagTitle).join(', ') || '–')))),
      ),
    ),
  );
}

export function concentrationBar(concentration) {
  const parts = [
    ...concentration.top.map((t, i) => ({ label: t.symbol, name: t.name, share: t.share, liquidity: t.liquidity, cls: `c${i}` })),
    ...(concentration.rest.count ? [{ label: 'rest', name: `${concentration.rest.count} other tokens`, share: concentration.rest.share, liquidity: concentration.rest.liquidity, cls: 'rest' }] : []),
  ];
  const percent = (x) => `${(x * 100).toFixed(x < 0.095 ? 1 : 0)}%`;
  return h(
    'div',
    { class: 'concentration' },
    h(
      'div',
      { class: 'effective' },
      h('strong', null, concentration.effectiveProjects.toFixed(1)),
      h('span', null, 'effective projects. Liquidity behaves as if only this many exist, ', `out of ${concentration.tokensWithLiquidity} with on-chain liquidity.`),
    ),
    h(
      'div',
      { class: 'stack', role: 'list', 'aria-label': 'Share of on-chain liquidity by token' },
      parts.map((p) =>
        withTip(
          h(
            'div',
            { class: `part ${p.cls}`, role: 'listitem', tabindex: 0, 'aria-label': `${p.name}: ${percent(p.share)}`, style: { 'flex-grow': String(p.share), 'flex-basis': '0' } },
            // Printed only when it fits: the legend and tooltip carry the rest.
            p.share >= 0.085 && h('span', null, percent(p.share)),
          ),
          [p.name, `${percent(p.share)} of segment liquidity`, `${usd(p.liquidity)} on-chain`],
        ),
      ),
    ),
    h(
      'ul',
      { class: 'stack-legend' },
      parts.map((p) => h('li', null, h('i', { class: `swatch ${p.cls}` }), h('span', { class: 'who' }, p.label === 'rest' ? p.name : p.label), h('span', { class: 'num' }, percent(p.share)), h('span', { class: 'num muted' }, usd(p.liquidity)))),
    ),
  );
}

export function stressBar(component, threshold) {
  if (!component.available) return h('span', { class: 'muted' }, 'dropped');
  const flagged = component.stress >= threshold;
  return h(
    'div',
    { class: 'stress', role: 'meter', 'aria-valuemin': 0, 'aria-valuemax': 1, 'aria-valuenow': component.stress.toFixed(2), 'aria-label': `${component.label} stress` },
    h('div', { class: 'track' }, h('div', { class: `fill ${flagged ? 'flagged' : ''}`, style: { width: `${Math.round(component.stress * 100)}%` } }), h('i', { class: 'mark', style: { left: `${threshold * 100}%` }, title: `Flag threshold ${threshold}` })),
    h('span', { class: 'num' }, component.stress.toFixed(2)),
  );
}
