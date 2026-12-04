// Investigation briefs (Markdown or printable HTML) and the CSV export of token tables.
import { formatValue, THRESHOLDS } from './score.js';
import { explorerUrl } from './attest.js';
import { buildInsights } from './insights.js';
import { ATTRIBUTION, SAMPLE_NOTICE, DISCLAIMER } from './notices.js';

export { ATTRIBUTION, SAMPLE_NOTICE, DISCLAIMER };

export const LIMITS = [
  'CoinGecko category membership is curated and incomplete. Segments are only as good as the categories.',
  'Price change stands in for market-cap change. Supply changes and unlocks can distort it.',
  'DEX reserves do not include centralised exchange liquidity or order books.',
  `The volume trend covers only the ${THRESHOLDS.historyTopN} largest tokens in each segment, to keep the call budget down.`,
  'On-chain trade counts come from each token’s top pool only.',
  'Thresholds are judgement-based starting points. They are configurable and documented.',
  'These are market indicators. They cannot see users, revenue, developer activity or treasury health.',
];

const coinUrl = (id) => `https://www.coingecko.com/en/coins/${encodeURIComponent(id)}`;
// Names and notes come from outside: strip anything that could become Markdown or HTML structure.
const plain = (text) => String(text ?? '').replace(/[\r\n]+/g, ' ').replace(/[|[\]()<>`*_#]/g, (c) => ({ '(': '（', ')': '）' })[c] ?? ' ').trim();
const when = (iso) => (iso ? `${iso.slice(0, 16).replace('T', ' ')} UTC` : 'n/a');
const usd = (x) => {
  if (typeof x !== 'number') return 'n/a';
  const units = [[1e9, 'B'], [1e6, 'M'], [1e3, 'k']];
  const [size, suffix] = units.find(([s]) => Math.abs(x) >= s) ?? [1, ''];
  return `$${(x / size).toFixed(size === 1 ? 0 : 1)}${suffix}`;
};

const trendText = (trend) =>
  trend ? `${trend.label} (${trend.delta > 0 ? '+' : ''}${trend.delta} since ${trend.since.slice(0, 10)})` : 'No 7-day history yet';

function header(record, title) {
  const sample = record.mode === 'demo';
  return [
    { h1: `Chain Health Radar: ${title}` },
    ...(sample ? [{ quote: `${SAMPLE_NOTICE}. Every number below is synthetic.` }] : []),
    { quote: DISCLAIMER },
    { p: `Snapshot ${record.id} · taken ${when(record.createdAt)} · ${sample ? SAMPLE_NOTICE : ATTRIBUTION}` },
  ];
}

function flagBlocks(flags) {
  if (!flags.length) return [{ p: `No component reached the flag threshold (stress ${THRESHOLDS.flagStress} or higher).` }];
  return flags.flatMap((f) => [
    { h3: `${f.title} (${f.indicatorLabel})` },
    { p: f.observation },
    {
      p:
        `Evidence: value ${formatValue(f.evidence.value, f.evidence.unit)}` +
        (f.evidence.benchmark === null ? '' : `, benchmark ${formatValue(f.evidence.benchmark, f.evidence.unit)}`) +
        `, stress ${f.evidence.stress.toFixed(2)} on a ramp from ${formatValue(f.evidence.lo, f.evidence.unit)} to ${formatValue(f.evidence.hi, f.evidence.unit)}` +
        `, ${f.evidence.sampleSize} samples. Confidence: ${f.confidence}.`,
    },
    { p: 'Could mean:' },
    { ul: f.couldMean },
    { p: 'Check on-chain:' },
    { ul: f.checkOnChain },
  ]);
}

function indicatorTable(group) {
  return {
    table: [
      ['Indicator', 'Score', 'Data coverage'],
      ...Object.values(group.indicators).map((i) => [i.label, i.score ?? 'n/a', `${Math.round(i.coverage * 100)}%`]),
    ],
  };
}

function footer(record) {
  const att = record.attestation ?? {};
  const sample = record.mode === 'demo';
  return [
    { h2: 'Caveats' },
    { ul: [...(sample ? ['This brief is built from synthetic sample data. Do not cite it.'] : []), ...LIMITS] },
    { h2: 'Attestation' },
    att.status === 'attested'
      ? {
          ul: [
            `Snapshot fingerprint (SHA-256): ${att.hash}`,
            `Written to Solana ${att.cluster}: [view the transaction](${explorerUrl(att.signature, att.cluster)})`,
            `Attester: ${att.attester}`,
            `Check it yourself: npm run verify -- ${record.id}`,
          ],
        }
      : { p: `This snapshot is not attested on Solana yet. Run npm run attest, then npm run verify -- ${record.id}.` },
    { p: sample ? `${SAMPLE_NOTICE}.` : `${ATTRIBUTION} (https://www.coingecko.com).` },
  ];
}

export function segmentBrief(record, key, { watch = null } = {}) {
  const segment = key === 'benchmark' ? record.benchmark : record.segments.find((s) => s.key === key);
  if (!segment) return null;
  const blocks = [
    ...header(record, segment.name),
    { h2: 'Summary' },
    {
      ul: [
        `Health score: ${segment.score ?? 'n/a'} of 100 (${segment.status})`,
        `Confidence: ${segment.confidence} (${segment.tokenCount} tokens, ${Math.round(segment.coverage.onchain * 100)}% with on-chain data, ${Math.round(segment.coverage.history * 100)}% of market cap with 30-day history)`,
        `7-day trend: ${trendText(segment.trend)}`,
        `Benchmark (Solana universe) score: ${record.benchmark.score ?? 'n/a'}`,
        `Totals: ${usd(segment.totals.marketCap)} market cap, ${usd(segment.totals.volume24h)} 24h volume, ${usd(segment.totals.liquidity)} on-chain liquidity`,
      ],
    },
    indicatorTable(segment),
  ];
  if (watch) {
    blocks.push(
      { h2: 'Under investigation' },
      {
        ul: [
          `Flagged ${when(watch.flaggedAt)} at a score of ${watch.baselineScore}; now ${watch.currentScore ?? 'n/a'}. Verdict: ${watch.verdict}.`,
          ...(watch.note ? [`Note: ${plain(watch.note)}`] : []),
        ],
      },
    );
  }
  blocks.push({ h2: 'Flags (indicators worth investigating)' }, ...flagBlocks(segment.flags));
  if (segment.concentration) {
    const c = segment.concentration;
    blocks.push(
      { h2: 'Liquidity concentration' },
      { p: `On-chain liquidity behaves as if only ${c.effectiveProjects.toFixed(1)} projects exist, across ${c.tokensWithLiquidity} tokens with liquidity.` },
      { table: [['Token', 'Liquidity', 'Share'], ...c.top.slice(0, 5).map((t) => [plain(t.symbol), usd(t.liquidity), `${(t.share * 100).toFixed(1)}%`])] },
    );
  }
  if (segment.tokens?.length) {
    blocks.push(
      { h2: 'Largest tokens' },
      {
        table: [
          ['Token', 'Market cap', '30d change', 'On-chain liquidity'],
          ...segment.tokens.slice(0, 10).map((t) => [
            record.mode === 'demo' ? plain(t.name) : `[${plain(t.name)}](${coinUrl(t.id)})`,
            usd(t.marketCap),
            formatValue(t.change30d, 'pct'),
            usd(t.liquidity),
          ]),
        ],
      },
    );
  }
  return [...blocks, ...footer(record)];
}

export function ecosystemBrief(record, { watches = [] } = {}) {
  const ranked = [...record.segments].sort((a, b) => (a.score ?? 101) - (b.score ?? 101));
  const counts = Object.entries(record.ecosystem.statusCounts).filter(([, n]) => n > 0).map(([label, n]) => `${n} ${label}`);
  return [
    ...header(record, 'ecosystem brief'),
    { h2: 'What the numbers say' },
    { ul: buildInsights(record).map((i) => `${i.title}: ${i.text}`) },
    { h2: 'Summary' },
    {
      ul: [
        `Ecosystem health score: ${record.ecosystem.score ?? 'n/a'} of 100 (${record.ecosystem.status}), confidence ${record.ecosystem.confidence}`,
        `7-day trend: ${trendText(record.ecosystem.trend)}`,
        `Segments: ${counts.join(', ') || 'none'}`,
        `Universe: ${record.ecosystem.tokenCount} Solana tokens`,
      ],
    },
    {
      table: [
        ['Segment', 'Score', 'Status', 'Confidence', 'Flags'],
        ...ranked.map((s) => [s.name, s.score ?? 'n/a', s.status, s.confidence, s.flags.length]),
      ],
    },
    { h2: 'Changes since the previous snapshot' },
    record.alerts.length ? { ul: record.alerts.slice(0, 20).map((a) => a.text) } : { p: 'No new flags or status changes.' },
    ...(watches.length
      ? [
          { h2: 'Watchlist' },
          { table: [['Segment', 'Baseline', 'Current', 'Days', 'Verdict'], ...watches.map((w) => [w.name, w.baselineScore, w.currentScore ?? 'n/a', w.daysSince, w.verdict])] },
        ]
      : []),
    { h2: 'Where to look first' },
    ...ranked.slice(0, 3).flatMap((s) => [
      { h3: `${s.name}: ${s.score ?? 'n/a'} (${s.status}, confidence ${s.confidence})` },
      s.flags.length ? { ul: s.flags.slice(0, 3).map((f) => f.observation) } : { p: 'No flags.' },
      ...(s.flags.length ? [{ p: 'Check on-chain:' }, { ul: s.flags[0].checkOnChain }] : []),
    ]),
    ...footer(record),
  ];
}

export function toMarkdown(blocks) {
  return (
    blocks
      .map((b) => {
        if (b.h1) return `# ${b.h1}`;
        if (b.h2) return `## ${b.h2}`;
        if (b.h3) return `### ${b.h3}`;
        if (b.quote) return `> ${b.quote}`;
        if (b.ul) return b.ul.map((item) => `- ${item}`).join('\n');
        if (b.table) {
          const [head, ...rows] = b.table;
          const line = (cells) => `| ${cells.join(' | ')} |`;
          return [line(head), line(head.map(() => '---')), ...rows.map(line)].join('\n');
        }
        return b.p;
      })
      .join('\n\n') + '\n'
  );
}

export const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const inline = (text) =>
  escapeHtml(text).replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g, '<a href="$2" rel="noopener noreferrer" target="_blank">$1</a>');

export function toHtml(blocks, title = 'Chain Health Radar brief') {
  const body = blocks
    .map((b) => {
      for (const tag of ['h1', 'h2', 'h3']) if (b[tag]) return `<${tag}>${inline(b[tag])}</${tag}>`;
      if (b.quote) return `<blockquote>${inline(b.quote)}</blockquote>`;
      if (b.ul) return `<ul>${b.ul.map((i) => `<li>${inline(i)}</li>`).join('')}</ul>`;
      if (b.table) {
        const [head, ...rows] = b.table;
        const cells = (row, tag) => `<tr>${row.map((c) => `<${tag}>${inline(c)}</${tag}>`).join('')}</tr>`;
        return `<table><thead>${cells(head, 'th')}</thead><tbody>${rows.map((r) => cells(r, 'td')).join('')}</tbody></table>`;
      }
      return `<p>${inline(b.p)}</p>`;
    })
    .join('\n');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
body{font:14px/1.55 system-ui,sans-serif;color:#111827;max-width:780px;margin:32px auto;padding:0 20px}
h1{font-size:22px;margin:0 0 12px}h2{font-size:17px;margin:28px 0 8px;border-bottom:1px solid #d1d5db;padding-bottom:4px}h3{font-size:14px;margin:18px 0 4px}
blockquote{margin:8px 0;padding:8px 12px;border-left:4px solid #b45309;background:#fffbeb}
table{border-collapse:collapse;width:100%;margin:10px 0}th,td{border:1px solid #d1d5db;padding:5px 8px;text-align:left;vertical-align:top}
a{color:#0369a1}li{margin:2px 0;overflow-wrap:anywhere}p{overflow-wrap:anywhere}
@media print{body{margin:0;max-width:none}h2,h3{break-after:avoid}table,ul{break-inside:avoid}}
</style></head><body>
${body}
</body></html>
`;
}

const CSV_COLUMNS = [
  ['segment', (t, s) => s.name],
  ['coin_id', (t) => t.id],
  ['symbol', (t) => t.symbol],
  ['name', (t) => t.name],
  ['solana_mint', (t) => t.mint],
  ['market_cap_usd', (t) => t.marketCap],
  ['volume_24h_usd', (t) => t.volume24h],
  ['change_7d_pct', (t) => t.change7d],
  ['change_30d_pct', (t) => t.change30d],
  ['volume_trend_ratio', (t) => t.volumeTrend],
  ['onchain_liquidity_usd', (t) => t.liquidity],
  ['liquidity_to_mcap', (t) => t.liquidityToMcap],
  ['onchain_volume_24h_usd', (t) => t.onchainVolume24h],
  ['top_pool_trades_24h', (t) => t.trades24h],
  ['top_pool_traders_24h', (t) => t.traders24h],
  ['thin', (t) => t.thin],
  ['dormant', (t) => t.dormant],
  ['coingecko_url', (t, s, r) => (r.mode === 'demo' ? '' : coinUrl(t.id))],
  ['snapshot_id', (t, s, r) => r.id],
  ['source', (t, s, r) => (r.mode === 'demo' ? SAMPLE_NOTICE : ATTRIBUTION)],
];

export function csvCell(value) {
  if (value === null || value === undefined) return '';
  let text = String(value);
  // Stop spreadsheet programs from evaluating text that came from outside as a formula.
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function tokensCsv(record, key) {
  const segments = key === 'ecosystem' ? record.segments : record.segments.filter((s) => s.key === key);
  if (!segments.length) return null;
  const rows = segments.flatMap((s) => s.tokens.map((t) => CSV_COLUMNS.map(([, get]) => csvCell(get(t, s, record))).join(',')));
  return [CSV_COLUMNS.map(([name]) => name).join(','), ...rows].join('\r\n') + '\r\n';
}
