// node:http server: JSON API, static files and an optional refresh scheduler.
// The CoinGecko key stays in this process. Nothing sent to the browser contains it.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.js';
import { createServices, runRefresh } from './refresh.js';
import { THRESHOLDS } from './score.js';
import { attestPending, verifySnapshot, explorerUrl, explorerAddressUrl, safeMessage } from './attest.js';
import { redact } from './coingecko.js';
import { ATTRIBUTION, SAMPLE_NOTICE, DISCLAIMER, LIMITS, segmentBrief, ecosystemBrief, toMarkdown, toHtml, tokensCsv } from './brief.js';
import { buildInsights, shareText } from './insights.js';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.jpg': 'image/jpeg',
  '.mp4': 'video/mp4',
};

const SECURITY_HEADERS = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'content-security-policy':
    "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
};

const MAX_BODY = 10_000;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function readBody(req) {
  if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) {
    throw new HttpError(415, 'Send JSON with content-type: application/json');
  }
  let size = 0;
  const parts = [];
  for await (const part of req) {
    size += part.length;
    if (size > MAX_BODY) throw new HttpError(413, 'Request body too large');
    parts.push(part);
  }
  try {
    return JSON.parse(Buffer.concat(parts).toString('utf8') || '{}') ?? {};
  } catch {
    throw new HttpError(400, 'Invalid JSON');
  }
}

/** Browsers send Origin on cross-site writes: refuse any that is not this app. */
function assertSameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return;
  let host = null;
  try {
    host = new URL(origin).host;
  } catch {
    /* "null" or malformed */
  }
  if (host !== req.headers.host) throw new HttpError(403, 'Cross-origin requests are not allowed');
}

export function createApp(config, options = {}) {
  const services = createServices(config, options);
  const { store, chain, log } = services;
  const readOnly = Boolean(options.readOnly);
  const job = { running: false, startedAt: null, finishedAt: null, stage: null, done: 0, total: 0, error: null, snapshotId: null };
  let current = null;
  let attesting = false;

  function startRefresh() {
    Object.assign(job, { running: true, startedAt: new Date().toISOString(), finishedAt: null, stage: 'Starting', done: 0, total: 0, error: null, snapshotId: null });
    current = runRefresh(services, { onProgress: (p) => Object.assign(job, p) })
      .then((record) => {
        job.snapshotId = record.id;
        return record;
      })
      .catch((err) => {
        job.error = redact(safeMessage(err, chain.rpcUrl), config.apiKey);
        log(`Refresh failed: ${job.error}`);
        return null;
      })
      .finally(() => Object.assign(job, { running: false, finishedAt: new Date().toISOString(), stage: null }));
    return current;
  }

  function attesterAddress() {
    try {
      return chain.loadKeypair({ create: false })?.publicKey.toBase58() ?? null;
    } catch {
      return null;
    }
  }

  function appInfo() {
    const attester = attesterAddress();
    return {
      mode: config.demo ? 'demo' : 'live',
      attribution: config.demo ? null : ATTRIBUTION,
      sampleNotice: config.demo ? SAMPLE_NOTICE : null,
      disclaimer: DISCLAIMER,
      canRefresh: services.canRefresh() && !readOnly,
      hasKey: !config.demo && Boolean(config.apiKey),
      readOnly,
      plan: config.plan,
      cluster: config.solana.cluster,
      attestEnabled: config.solana.attest,
      attester,
      attesterUrl: attester ? explorerAddressUrl(attester, config.solana.cluster) : null,
      autoRefreshMinutes: config.refreshMinutes,
    };
  }

  function attestationView(record) {
    const att = record.attestation ?? { status: 'unattested' };
    const signature = att.signature ?? att.pendingSignature ?? null;
    return { ...att, explorerUrl: signature ? explorerUrl(signature, att.cluster) : null };
  }

  function latestView(record) {
    if (!record) return null;
    const history = store.list();
    const sparkline = (key) =>
      history.map((h) => ({ createdAt: h.createdAt, score: key === 'benchmark' ? h.ecosystem.score : (h.segments[key]?.score ?? null) }));
    const watched = new Set(store.watchItems().map((w) => w.key));
    const compact = (g) => ({
      key: g.key,
      name: g.name,
      score: g.score,
      status: g.status,
      confidence: g.confidence,
      coverage: g.coverage,
      tokenCount: g.tokenCount,
      totals: g.totals,
      trend: g.trend,
      indicators: Object.values(g.indicators).map(({ key, label, short, score, coverage }) => ({ key, label, short, score, coverage })),
      flagCount: g.flags.length,
      topFlag: g.flags[0] ?? null,
      categories: g.categories ?? [],
      unresolved: g.unresolved ?? [],
      sparkline: sparkline(g.key),
      watched: watched.has(g.key),
    });
    return {
      id: record.id,
      createdAt: record.createdAt,
      previousId: record.previousId,
      referenceId: record.referenceId,
      dataSource: record.dataSource,
      universe: record.universe,
      unresolved: record.unresolved,
      warnings: record.warnings,
      stats: record.stats,
      ecosystem: record.ecosystem,
      benchmark: compact(record.benchmark),
      segments: record.segments.map(compact),
      alerts: record.alerts,
      insights: buildInsights(record),
      share: shareText(record, { url: record.attestation?.status === 'attested' ? attestationView(record).explorerUrl : null }),
      attestation: attestationView(record),
      snapshotCount: history.length,
    };
  }

  function requireLatest() {
    const record = store.latest();
    if (!record) throw new HttpError(404, 'No snapshot yet. Run a refresh first.');
    return record;
  }

  function requireWritable() {
    if (readOnly) throw new HttpError(403, 'This instance is read-only');
  }

  function send(res, status, body, headers = {}) {
    const isText = typeof body === 'string' || Buffer.isBuffer(body);
    const payload = isText ? body : JSON.stringify(body);
    res.writeHead(status, {
      ...SECURITY_HEADERS,
      'content-type': isText ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...headers,
    });
    res.end(res.req.method === 'HEAD' ? undefined : payload);
  }

  async function api(req, res, url) {
    const route = url.pathname.slice('/api/'.length).split('/').map(decodeURIComponent);
    const [head, arg] = route;
    const method = req.method === 'HEAD' ? 'GET' : req.method;
    if (method !== 'GET') assertSameOrigin(req);

    if (head === 'latest' && method === 'GET' && !arg) {
      return send(res, 200, { app: appInfo(), refresh: job, snapshot: latestView(store.latest()), watch: store.watchView() });
    }

    if (head === 'history' && method === 'GET' && !arg) {
      return send(res, 200, { app: appInfo(), snapshots: store.list() });
    }

    if (head === 'segment' && method === 'GET' && arg) {
      const record = requireLatest();
      const segment = arg === 'benchmark' ? record.benchmark : record.segments.find((s) => s.key === arg);
      if (!segment) throw new HttpError(404, `Unknown segment "${arg}"`);
      return send(res, 200, {
        app: appInfo(),
        snapshot: { id: record.id, createdAt: record.createdAt, attestation: attestationView(record) },
        segment,
        benchmark: { name: record.benchmark.name, score: record.benchmark.score, status: record.benchmark.status, indicators: record.benchmark.indicators },
        history: store.segmentHistory(arg),
        watch: store.watchView({ record }).find((w) => w.key === arg) ?? null,
      });
    }

    if (head === 'refresh' && method === 'POST' && !arg) {
      requireWritable();
      if (!services.canRefresh()) throw new HttpError(400, 'No CoinGecko API key on the server. Set CG_API_KEY in .env and restart, or run npm run demo.');
      if (job.running) return send(res, 409, { error: 'A refresh is already running', refresh: job });
      const since = job.finishedAt ? (Date.now() - Date.parse(job.finishedAt)) / 1000 : Infinity;
      if (!job.error && since < config.refreshCooldownSeconds) {
        throw new HttpError(429, `Just refreshed. Try again in ${Math.ceil(config.refreshCooldownSeconds - since)}s.`);
      }
      const done = startRefresh();
      if (url.searchParams.get('wait') === '1') {
        const record = await done;
        if (!record) return send(res, 502, { error: job.error, refresh: job });
        return send(res, 200, { refresh: job, snapshot: latestView(record) });
      }
      return send(res, 202, { refresh: job });
    }

    if (head === 'refresh' && method === 'GET' && !arg) return send(res, 200, { refresh: job });

    if (head === 'attest' && method === 'POST' && !arg) {
      requireWritable();
      if (attesting || job.running) throw new HttpError(409, 'Busy. Try again when the current job finishes.');
      const record = requireLatest();
      attesting = true;
      try {
        const results = await attestPending(store, chain, { limit: config.demo ? 1 : 5, ids: config.demo ? [record.id] : null, log });
        return send(res, 200, { results, attestation: attestationView(store.latest()), attester: attesterAddress() });
      } finally {
        attesting = false;
      }
    }

    if (head === 'watch' && !arg) {
      if (method === 'GET') return send(res, 200, { app: appInfo(), items: store.watchView() });
      requireWritable();
      if (method === 'POST') {
        const body = await readBody(req);
        store.addWatch(String(body.key ?? ''), body.note);
        return send(res, 200, { items: store.watchView() });
      }
      if (method === 'DELETE') {
        const removed = store.removeWatch(String(url.searchParams.get('key') ?? ''));
        if (!removed) throw new HttpError(404, 'That segment is not on the watchlist');
        return send(res, 200, { items: store.watchView() });
      }
    }

    if (head === 'verify' && method === 'GET' && arg) {
      const record = arg === 'latest' ? requireLatest() : store.get(arg);
      if (!record) throw new HttpError(404, `Unknown snapshot "${arg}"`);
      return send(res, 200, await verifySnapshot(record, chain));
    }

    if (head === 'brief' && method === 'GET' && arg) {
      const record = requireLatest();
      const blocks =
        arg === 'ecosystem'
          ? ecosystemBrief(record, { watches: store.watchView({ record }) })
          : segmentBrief(record, arg, { watch: store.watchView({ record }).find((w) => w.key === arg) ?? null });
      if (!blocks) throw new HttpError(404, `Unknown segment "${arg}"`);
      const name = `chr-${arg.replace(/[^a-z0-9_-]/gi, '')}-${record.id}`;
      if (url.searchParams.get('format') === 'html') {
        return send(res, 200, toHtml(blocks, name), { 'content-type': MIME['.html'] });
      }
      const headers = { 'content-type': 'text/markdown; charset=utf-8' };
      if (url.searchParams.get('download') === '1') headers['content-disposition'] = `attachment; filename="${name}.md"`;
      return send(res, 200, toMarkdown(blocks), headers);
    }

    if (head === 'export' && method === 'GET' && arg?.endsWith('.csv')) {
      const record = requireLatest();
      const key = arg.slice(0, -4);
      const csv = tokensCsv(record, key);
      if (!csv) throw new HttpError(404, `Unknown segment "${key}"`);
      return send(res, 200, csv, {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': `attachment; filename="chr-${key.replace(/[^a-z0-9_-]/gi, '')}-${record.id}.csv"`,
      });
    }

    if (head === 'methodology' && method === 'GET' && !arg) {
      const record = store.latest();
      return send(res, 200, {
        app: appInfo(),
        thresholds: THRESHOLDS,
        limits: LIMITS,
        universe: record?.universe ?? null,
        unresolved: record?.unresolved ?? [],
        segments: record?.segments.map((s) => ({ name: s.name, categories: s.categories, unresolved: s.unresolved })) ?? [],
        stats: record?.stats ?? null,
      });
    }

    throw new HttpError(404, 'Unknown API route');
  }

  function staticFile(req, res, url) {
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Method not allowed');
    const pathname = decodeURIComponent(url.pathname);
    const isPage = pathname === '/' || /^\/(watch|methodology|segment\/[A-Za-z0-9_-]+)\/?$/.test(pathname);
    // An unknown address with no file extension is a mistyped page: answer 404 with the app, which says so.
    const isMissingPage = !isPage && !path.extname(pathname) && /text\/html/.test(req.headers.accept ?? '');
    const file = path.join(config.publicDir, isPage || isMissingPage ? 'index.html' : pathname);
    if (!file.startsWith(config.publicDir + path.sep)) throw new HttpError(404, 'Not found');
    let body;
    try {
      body = fs.readFileSync(file);
    } catch {
      throw new HttpError(404, 'Not found');
    }
    if (isMissingPage) return send(res, 404, body, { 'content-type': MIME['.html'] });
    const type = path.extname(file);
    // Font files never change under the same name; everything else is revalidated.
    const cache = type === '.woff2' ? 'public, max-age=31536000, immutable' : 'no-cache';
    const headers = { 'content-type': MIME[type] ?? 'application/octet-stream', 'cache-control': cache, 'accept-ranges': 'bytes' };
    // Video players (Safari in particular) ask for byte ranges and will not play without them.
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
    if (range && (range[1] || range[2])) {
      const size = body.length;
      let start = range[1] ? Number(range[1]) : size - Number(range[2]);
      let end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
      start = Math.max(0, start);
      if (start > end || start >= size) return send(res, 416, '', { ...headers, 'content-range': `bytes */${size}` });
      return send(res, 206, body.subarray(start, end + 1), { ...headers, 'content-length': String(end - start + 1), 'content-range': `bytes ${start}-${end}/${size}` });
    }
    send(res, 200, body, { ...headers, 'content-length': String(body.length) });
  }

  async function handle(req, res) {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname.startsWith('/api/')) await api(req, res, url);
      else staticFile(req, res, url);
    } catch (err) {
      const status = err.status ?? (err instanceof URIError ? 400 : 500);
      if (status === 500) log(`Request failed: ${redact(safeMessage(err, chain.rpcUrl), config.apiKey)}`);
      if (!res.headersSent) send(res, status, { error: status === 500 ? 'Internal error' : redact(err.message, config.apiKey) });
      else res.end();
    }
  }

  const server = http.createServer(handle);
  let timer = null;
  function schedule() {
    if (config.refreshMinutes > 0 && services.canRefresh()) {
      timer = setInterval(() => !job.running && startRefresh(), config.refreshMinutes * 60_000);
      timer.unref();
      log(`Auto-refresh every ${config.refreshMinutes} minutes`);
    }
  }
  server.on('close', () => clearInterval(timer));

  return { server, services, store, job, startRefresh, schedule, idle: () => current ?? Promise.resolve() };
}

async function main() {
  const config = loadConfig(process.argv.includes('--demo') ? { demo: true } : {});
  if (config.demo) {
    const { seedDemo } = await import('./demo.js');
    seedDemo(config);
  }
  const app = createApp(config, { readOnly: ['1', 'true'].includes(String(process.env.READ_ONLY ?? '').toLowerCase()) });
  app.server.on('error', (err) => {
    console.error(err.code === 'EADDRINUSE' ? `Port ${config.port} is in use. Set PORT to another value.` : err.message);
    process.exit(1);
  });
  app.server.listen(config.port, config.host, () => {
    const shown = config.host === '0.0.0.0' ? 'localhost' : config.host;
    console.log(`Chain Health Radar (${config.demo ? 'SAMPLE DATA' : `live, ${config.plan} plan`}) → http://${shown}:${config.port}`);
    if (!config.demo && !config.apiKey) console.log('No CoinGecko key found. Set CG_API_KEY in .env, or run npm run demo.');
    app.schedule();
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
