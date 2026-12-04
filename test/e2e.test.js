// The full pipeline against a mock CoinGecko serving real captured responses:
// collect → score → snapshot → attest → verify, through the HTTP API and the CLI.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { run } from '../src/cli.js';
import { loadSegments } from '../src/config.js';
import { snapshotHash } from '../src/attest.js';
import { mockCoinGecko } from './mock-coingecko.js';
import { FAKE_KEY, testConfig, startApp } from './app-harness.js';

const STATUSES = ['Healthy', 'Watch', 'Weakening', 'Stressed'];
const BANNED = /\b(dying|rug|rugged|rugpull|proven)\b/i;

let mock;
let config;
let app;
let record;

before(async () => {
  mock = await mockCoinGecko({ apiKey: FAKE_KEY });
  config = testConfig({ baseUrl: mock.url });
  app = await startApp(config);
});

after(async () => {
  await app.close();
  await mock.close();
});

test('before the first refresh the app explains itself', async () => {
  const { json } = await app.call('/api/latest');
  assert.equal(json.snapshot, null);
  assert.equal(json.app.mode, 'live');
  assert.equal(json.app.canRefresh, true);
  assert.equal(json.app.attribution, 'Data by CoinGecko API');
  assert.equal(json.app.disclaimer, 'Market signals from CoinGecko API are indicators, not proof of on-chain activity or project health.');
  assert.equal((await app.call('/api/segment/defi')).status, 404);
});

test('refresh collects from the CoinGecko endpoints and saves a scored, attested snapshot', async () => {
  const res = await app.call('/api/refresh?wait=1', { method: 'POST' });
  assert.equal(res.status, 200, res.text);
  assert.equal(res.json.refresh.error, null);

  record = app.store.latest();
  assert.equal(record.schema, 'chr.snapshot.v1');
  assert.equal(record.mode, 'live');
  assert.equal(record.dataSource, 'CoinGecko API');
  assert.match(record.id, /^\d{8}T\d{6}Z/);
  assert.ok(!Number.isNaN(Date.parse(record.createdAt)));
  assert.ok(record.universe.tokenCount > 50);
  assert.deepEqual(record.warnings, []);
  assert.deepEqual(record.unresolved, []);

  const expected = loadSegments(config.segmentsPath).segments.map((s) => s.key);
  assert.deepEqual(record.segments.map((s) => s.key), expected);
  for (const group of [record.benchmark, ...record.segments]) {
    assert.ok(group.score >= 0 && group.score <= 100, `${group.key} score ${group.score}`);
    assert.ok(STATUSES.includes(group.status));
    assert.ok(['High', 'Medium', 'Low'].includes(group.confidence));
    assert.deepEqual(Object.keys(group.indicators), ['value', 'activity', 'concentration', 'depth']);
    assert.ok(group.tokenCount > 0, `${group.key} has tokens`);
    for (const flag of group.flags) assert.doesNotMatch(JSON.stringify(flag), BANNED);
  }
  assert.equal(record.ecosystem.score, record.benchmark.score);

  const ids = new Set(record.segments.flatMap((s) => s.tokens.map((t) => t.id)));
  assert.ok(ids.size > 20);
  assert.ok(!ids.has('tether') && !ids.has('usd-coin'), 'stablecoins are excluded from the universe');

  const asked = new Set(mock.requests.map((r) => r.path.replace(/\/multi\/.+$/, '/multi').replace(/\/coins\/[^/]+\/market_chart/, '/coins/{id}/market_chart')));
  for (const endpoint of ['/coins/categories/list', '/coins/markets', '/coins/list', '/coins/{id}/market_chart', '/onchain/networks/solana/tokens/multi']) {
    assert.ok(asked.has(endpoint), `${endpoint} was called`);
  }
  assert.ok(mock.requests.every((r) => r.key === FAKE_KEY), 'the key travels in the header');
  assert.ok(mock.requests.every((r) => !r.query.includes(FAKE_KEY) && !/api_key/i.test(r.query)), 'never in the URL');
});

test('the stored snapshot is attested and verifies as MATCH', async () => {
  assert.equal(record.attestation.status, 'attested');
  assert.equal(record.attestation.cluster, 'devnet');
  assert.equal(record.attestation.hash, snapshotHash(record));
  assert.equal(app.chain.ledger.get(record.attestation.signature).memos[0], `chr:v1:${record.id}:${record.attestation.hash}`);

  const { json } = await app.call(`/api/verify/${record.id}`);
  assert.equal(json.result, 'MATCH', json.reason);
  assert.equal(json.computedHash, json.onchainHash);
  const latest = await app.call('/api/latest');
  assert.match(latest.json.snapshot.attestation.explorerUrl, /^https:\/\/explorer\.solana\.com\/tx\/.+\?cluster=devnet$/);
});

test('editing the stored file turns verification into MISMATCH', async () => {
  const file = path.join(config.dataDir, 'snapshots', `${record.id}.json`);
  const original = fs.readFileSync(file, 'utf8');
  const edited = JSON.parse(original);
  edited.segments[0].score = edited.segments[0].score === 100 ? 99 : 100;
  fs.writeFileSync(file, JSON.stringify(edited));
  try {
    assert.equal((await app.call(`/api/verify/${record.id}`)).json.result, 'MISMATCH');
  } finally {
    fs.writeFileSync(file, original);
  }
  assert.equal((await app.call('/api/verify/latest')).json.result, 'MATCH');
});

test('segment detail, watchlist, brief, CSV and methodology are served from the snapshot', async () => {
  const detail = await app.call('/api/segment/defi');
  assert.equal(detail.json.segment.name, 'DeFi');
  assert.equal(detail.json.history.length, 1);
  assert.equal(detail.json.watch, null);

  const added = await app.call('/api/watch', { method: 'POST', body: { key: 'defi', note: 'Checking pool depth' } });
  assert.equal(added.status, 200, added.text);
  assert.equal(added.json.items[0].note, 'Checking pool depth');

  assert.equal((await app.call('/api/refresh?wait=1', { method: 'POST' })).status, 200);
  const watch = (await app.call('/api/watch')).json.items[0];
  assert.equal(watch.verdict, 'No change');
  assert.equal(watch.change, 0);
  assert.equal(watch.series.length, 2);
  assert.equal((await app.call('/api/history')).json.snapshots.length, 2);

  const md = await app.call('/api/brief/defi?format=md');
  assert.match(md.text, /Data by CoinGecko API/);
  assert.match(md.text, /Market signals from CoinGecko API are indicators/);
  assert.match(md.text, /Checking pool depth/);
  assert.doesNotMatch(md.text, /SAMPLE DATA/);
  const html = await app.call('/api/brief/ecosystem?format=html');
  assert.match(html.headers.get('content-type'), /text\/html/);
  assert.match(html.text, /Data by CoinGecko API/);

  const csv = await app.call('/api/export/defi.csv');
  assert.match(csv.headers.get('content-disposition'), /attachment/);
  assert.equal(csv.text.trim().split('\r\n').length, detail.json.segment.tokens.length + 1);

  const methodology = await app.call('/api/methodology');
  assert.ok(methodology.json.thresholds.indicators);
  assert.ok(methodology.json.limits.length > 0);

  assert.equal((await app.call('/api/watch?key=defi', { method: 'DELETE' })).status, 200);
  assert.equal((await app.call('/api/watch?key=defi', { method: 'DELETE' })).status, 404);
});

test('pages and assets are served, with a content security policy', async () => {
  for (const page of ['/', '/watch', '/methodology', '/segment/defi']) {
    const res = await app.call(page);
    assert.equal(res.status, 200, page);
    assert.match(res.text, /Chain Health/);
    assert.match(res.headers.get('content-security-policy'), /default-src 'self'/);
  }
  for (const asset of ['/app.js', '/ui.js', '/charts.js', '/styles.css']) assert.equal((await app.call(asset)).status, 200, asset);
  for (const hidden of ['/.env', '/..%2f.env', '/%2e%2e/package.json', '/src/server.js']) {
    assert.equal((await app.call(hidden)).status, 404, hidden);
  }
});

test('the command line runs the same pipeline', async () => {
  const lines = [];
  const options = { config, services: app.services, out: (line) => lines.push(line) };
  assert.equal(await run(['refresh'], options), 0);
  assert.match(lines.join('\n'), /Snapshot .+: ecosystem \d+/);
  assert.match(lines.join('\n'), /Attestation: attested/);
  assert.equal(await run(['verify'], options), 0);
  assert.match(lines.join('\n'), /^MATCH/m);
  assert.equal(await run(['brief', 'lending'], options), 0);
  assert.match(lines.at(-1), /Lending/);
  assert.equal(await run(['brief', 'nope'], options), 2);
  assert.equal(await run(['verify', 'nope'], options), 2);
});
