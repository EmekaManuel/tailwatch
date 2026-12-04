// Command line: refresh | attest | verify | brief
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.js';
import { createServices, runRefresh } from './refresh.js';
import { attestPending, verifySnapshot, safeMessage } from './attest.js';
import { redact } from './coingecko.js';
import { segmentBrief, ecosystemBrief, toMarkdown, toHtml, ATTRIBUTION, SAMPLE_NOTICE } from './brief.js';

const USAGE = `Usage: node src/cli.js <command> [--demo]

  refresh                     collect, score, save and attest a new snapshot
  attest [snapshotId]         attest unattested snapshots on Solana
  verify [snapshotId]         compare a stored snapshot with its memo on Solana
  brief [segment|ecosystem]   print a brief  (--format md|html, --out file)`;

export function parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith('--')) positional.push(arg);
    else if (['--format', '--out'].includes(arg)) flags[arg.slice(2)] = argv[++i];
    else flags[arg.slice(2)] = true;
  }
  return { positional, flags };
}

/** Returns the process exit code. */
export async function run(argv, { config = null, services = null, out = console.log } = {}) {
  const { positional, flags } = parseArgs(argv);
  const [command, arg] = positional;
  if (!['refresh', 'attest', 'verify', 'brief'].includes(command)) {
    out(USAGE);
    return command ? 2 : 0;
  }
  const demo = flags.demo || arg?.startsWith('demo-') ? true : undefined;
  config ??= loadConfig({ demo });
  services ??= createServices(config, { log: out });
  const { store, chain } = services;

  if (config.demo) {
    out(`${SAMPLE_NOTICE}.`);
    const { seedDemo } = await import('./demo.js');
    if (!store.latest()) seedDemo(config);
  }

  if (command === 'refresh') {
    const record = await runRefresh(services, {
      onProgress: (p) => p.done === 0 && out(`… ${p.stage}`),
    });
    out(`Snapshot ${record.id}: ecosystem ${record.ecosystem.score} (${record.ecosystem.status})`);
    for (const s of [...record.segments].sort((a, b) => (a.score ?? 101) - (b.score ?? 101))) {
      out(`  ${String(s.score ?? '-').padStart(3)}  ${s.status.padEnd(9)}  ${s.name} (${s.tokenCount} tokens, ${s.confidence} confidence, ${s.flags.length} flags)`);
    }
    out(`Attestation: ${record.attestation.status}${record.attestation.error ? ` (${record.attestation.error})` : ''}`);
    out(config.demo ? SAMPLE_NOTICE : ATTRIBUTION);
    return 0;
  }

  if (command === 'attest') {
    if (arg && !store.get(arg)) {
      out(`Unknown snapshot ${arg}`);
      return 2;
    }
    const ids = arg ? [arg] : config.demo ? [store.latest()?.id].filter(Boolean) : null;
    const results = await attestPending(store, chain, { limit: 20, ids, log: out });
    if (!results.length) out('Nothing to attest: every snapshot already carries a signature.');
    return results.every((r) => r.status === 'attested') ? 0 : 1;
  }

  const record = !arg || arg === 'latest' ? store.latest() : command === 'verify' ? store.get(arg) : store.latest();
  if (!record) {
    out(command === 'verify' && arg ? `Unknown snapshot ${arg}` : 'No snapshot yet. Run npm run refresh first.');
    return 2;
  }

  if (command === 'verify') {
    const report = await verifySnapshot(record, chain);
    out(`${report.result}  ${report.snapshotId}`);
    out(`  ${report.reason}`);
    out(`  computed hash  ${report.computedHash}`);
    if (report.onchainHash) out(`  on-chain hash  ${report.onchainHash}`);
    if (report.attester) out(`  attester       ${report.attester}`);
    if (report.blockTime) out(`  block time     ${report.blockTime}`);
    if (report.explorerUrl) out(`  explorer       ${report.explorerUrl}`);
    return report.result === 'MATCH' ? 0 : report.result === 'MISMATCH' ? 1 : 2;
  }

  const key = arg && arg !== 'latest' ? arg : 'ecosystem';
  const watches = store.watchView({ record });
  const blocks = key === 'ecosystem' ? ecosystemBrief(record, { watches }) : segmentBrief(record, key, { watch: watches.find((w) => w.key === key) });
  if (!blocks) {
    out(`Unknown segment ${key}. Try: ecosystem, ${record.segments.map((s) => s.key).join(', ')}`);
    return 2;
  }
  const text = flags.format === 'html' ? toHtml(blocks) : toMarkdown(blocks);
  if (flags.out) {
    fs.writeFileSync(flags.out, text);
    out(`Wrote ${flags.out}`);
  } else {
    out(text);
  }
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  run(process.argv.slice(2))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((err) => {
      console.error(redact(safeMessage(err)));
      process.exitCode = 2;
    });
}
