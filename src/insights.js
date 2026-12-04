// A plain-language reading of one snapshot. Every sentence is filled from the snapshot's own numbers.
import { THRESHOLDS, formatValue } from './score.js';
import { isNumber } from './metrics.js';
import { ATTRIBUTION, SAMPLE_NOTICE } from './notices.js';

const POST_LIMIT = 280;
const MOSTLY_ONE_TOKEN = 0.5;

const componentValue = (group, indicator, key) => group.indicators?.[indicator]?.components.find((c) => c.key === key)?.value ?? null;
const signed = (x) => `${x > 0 ? '+' : ''}${x.toFixed(1)}%`;
const symbolOf = (s) => String(s ?? '').replace(/[^\p{L}\p{N}$.-]/gu, '').slice(0, 12);
const worstFirst = (record) => record.segments.filter((s) => isNumber(s.score)).sort((a, b) => a.score - b.score || a.name.localeCompare(b.name));
const extremes = (rows) => {
  const sorted = [...rows].sort((a, b) => b.value - a.value);
  return sorted.length < 2 ? null : { high: sorted[0], low: sorted.at(-1) };
};

function rotation(record) {
  const rows = record.segments
    .filter((s) => isNumber(s.performance?.change7d))
    .map((segment) => ({ segment, value: segment.performance.change7d }));
  return isNumber(record.benchmark.performance?.change7d) ? extremes(rows) : null;
}

function concentrationNote(segment) {
  const leader = segment.performance?.leader;
  if (!leader || leader.share <= MOSTLY_ONE_TOKEN) return '';
  return ` ${segment.name} is mostly one token: ${symbolOf(leader.symbol)} holds ${Math.round(leader.share * 100)}% of its market cap.`;
}

function standing(record) {
  const { ecosystem, benchmark } = record;
  if (!isNumber(ecosystem.score)) return null;
  const delta = ecosystem.trend?.delta;
  const since = isNumber(delta) && delta !== 0 ? `, ${Math.abs(delta)} points ${delta > 0 ? 'higher' : 'lower'} than about a week ago` : '';
  const facts = [
    [componentValue(benchmark, 'value', 'breadth'), `are down more than ${Math.abs(THRESHOLDS.breadthDropPct)}% over 30 days`],
    [componentValue(benchmark, 'activity', 'dormantShare'), 'show almost no on-chain trading in 24h'],
  ].filter(([value]) => isNumber(value));
  const detail = facts.map(([value, text]) => `${formatValue(value, 'share')} of tokens ${text}`).join(', and ');
  return {
    id: 'standing',
    title: record.mode === 'demo' ? 'Where the sample universe stands' : 'Where Solana stands',
    text: `Overall health is ${ecosystem.score} of 100 (${ecosystem.status})${since}.${detail ? ` ${detail}.` : ''}`,
    segmentKey: null,
  };
}

function weakest(record) {
  const segment = worstFirst(record)[0];
  if (!segment) return null;
  const indicator = Object.values(segment.indicators)
    .filter((i) => isNumber(i.score))
    .sort((a, b) => a.score - b.score)[0];
  const meaning = THRESHOLDS.indicators[indicator.key].meaning;
  const flags = segment.flags.slice(0, 2).map((f) => f.title.toLowerCase());
  const raised = flags.length ? ` Top flags: ${flags.join('; ')}.` : '';
  return {
    id: 'weakest',
    title: `${segment.name} reads weakest`,
    text: `${segment.score} of 100, lowest on ${indicator.label.toLowerCase()}, which may suggest ${meaning}.${raised} Confidence: ${segment.confidence}.`,
    segmentKey: segment.key,
  };
}

function sevenDays(record) {
  const found = rotation(record);
  if (!found) return null;
  const { high, low } = found;
  return {
    id: 'rotation',
    title: '7-day rotation',
    text:
      `By market-cap-weighted price, ${high.segment.name} did best (${signed(high.value)}) and ${low.segment.name} did worst (${signed(low.value)}), ` +
      `against ${signed(record.benchmark.performance.change7d)} for the whole universe.${concentrationNote(high.segment)}${concentrationNote(low.segment)}`,
    segmentKey: high.segment.key,
  };
}

function volume(record) {
  const rows = record.segments
    .map((segment) => ({ segment, value: componentValue(segment, 'activity', 'volumeTrend') }))
    .filter((r) => isNumber(r.value));
  const found = extremes(rows);
  if (!found) return null;
  const { high, low } = found;
  return {
    id: 'volume',
    title: 'Where volume is moving',
    text:
      `Daily volume in each segment's largest tokens, last 7 days against the 23 before: ` +
      `strongest in ${high.segment.name} (${formatValue(high.value, 'ratio')}), weakest in ${low.segment.name} (${formatValue(low.value, 'ratio')}).`,
    segmentKey: low.segment.key,
  };
}

export function buildInsights(record) {
  return [standing(record), weakest(record), sevenDays(record), volume(record)].filter(Boolean);
}

/** A short post that carries its own caveat and source. `url` points at the attestation, if any. */
export function shareText(record, { url = null } = {}) {
  const sample = record.mode === 'demo';
  const date = new Date(record.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const found = rotation(record);
  const head = `${sample ? `${SAMPLE_NOTICE}. Segment` : 'Solana segment'} health, ${date}: ${record.ecosystem.score ?? 'n/a'}/100 (${record.ecosystem.status}).`;
  const low = worstFirst(record).slice(0, 2).map((s) => `${s.name} ${s.score}`);
  const middle = [
    low.length ? ` Weakest: ${low.join(', ')}.` : '',
    found ? ` 7d: ${found.high.segment.name} led, ${found.low.segment.name} lagged.` : '',
  ];
  const tail = ` Indicators, not proof.${sample ? '' : ` ${ATTRIBUTION}.`}`;
  // Optional sentences go first when space runs out; the caveat and source never do.
  while (middle.length && `${head}${middle.join('')}${tail}`.length > POST_LIMIT) middle.pop();
  return `${head}${middle.join('')}${tail}${url ? ` ${url}` : ''}`;
}
