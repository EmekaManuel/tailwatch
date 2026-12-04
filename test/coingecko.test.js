import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createClient, retryAfterMs, redact, PLANS, TTL } from '../src/coingecko.js';
import { loadConfig, parseEnv } from '../src/config.js';

// Built at runtime so that no key-like literal is ever tracked.
const FAKE_KEY = `CG-${'x1'.repeat(12)}`;

const reply = (status, body, headers = {}) =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers });

function harness(replies, options = {}) {
  const seen = [];
  const sleeps = [];
  let clock = 1_000_000;
  const client = createClient({
    apiKey: FAKE_KEY,
    fetchImpl: async (url, init) => {
      seen.push({ url, init, at: clock });
      const next = replies.length > 1 ? replies.shift() : replies[0];
      if (next instanceof Error) throw next;
      return next.clone();
    },
    sleep: async (ms) => {
      sleeps.push(ms);
      clock += ms;
    },
    now: () => clock,
    ...options,
  });
  return { client, seen, sleeps, advance: (ms) => (clock += ms) };
}

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'chr-cg-'));

test('sends the plan-specific base URL and header, and keeps the key out of the URL', async () => {
  for (const plan of ['pro', 'demo']) {
    const { client, seen } = harness([reply(200, [])], { plan });
    await client.categoriesList();
    assert.ok(seen[0].url.startsWith(PLANS[plan].baseUrl));
    assert.equal(seen[0].init.headers[PLANS[plan].header], FAKE_KEY);
    assert.ok(!seen[0].url.includes(FAKE_KEY));
  }
});

test('spaces requests to stay under the plan rate limit', async () => {
  const { client, seen } = harness([reply(200, [])]);
  await Promise.all([client.categories(), client.categories(), client.categories()]);
  const interval = 60_000 / PLANS.pro.perMinute;
  assert.equal(seen.length, 3);
  const { client: slow, sleeps } = harness([reply(200, [])], { plan: 'demo' });
  await slow.categories();
  await slow.categories();
  assert.ok(sleeps.includes(60_000 / 25), 'demo plan waits 2.4s between calls');
  assert.ok(interval === 200);
});

test('retries 429 honouring retry-after, then succeeds', async () => {
  const { client, sleeps } = harness([reply(429, { error: 'slow down' }, { 'retry-after': '7' }), reply(200, [1])]);
  assert.deepEqual(await client.categories(), [1]);
  assert.ok(sleeps.includes(7000));
  assert.equal(client.stats().retries, 1);
  assert.equal(client.stats().calls, 2);
});

test('retries 5xx and network errors with exponential backoff', async () => {
  const { client, sleeps } = harness([reply(500, 'oops'), new Error('socket hang up'), reply(200, [2])]);
  assert.deepEqual(await client.categories(), [2]);
  assert.ok(sleeps.includes(1000) && sleeps.includes(2000));
});

test('gives up after maxRetries and does not retry 4xx', async () => {
  const flaky = harness([reply(503, 'down')], { maxRetries: 2 });
  await assert.rejects(flaky.client.categories(), /HTTP 503/);
  assert.equal(flaky.seen.length, 3);
  const bad = harness([reply(401, { error: 'bad key' })]);
  await assert.rejects(bad.client.categories(), /HTTP 401/);
  assert.equal(bad.seen.length, 1);
});

test('errors never contain the key, even when the server echoes it', async () => {
  const { client } = harness([reply(400, `rejected key ${FAKE_KEY}`)]);
  const err = await client.categories().catch((e) => e);
  assert.ok(!err.message.includes(FAKE_KEY));
  assert.ok(!String(err.stack).includes(FAKE_KEY));
  assert.equal(redact(`a ${FAKE_KEY} b`), 'a [redacted] b');
});

test('disk cache honours the per-endpoint TTL and never stores the key', async () => {
  const cacheDir = tmp();
  const { client, seen, advance } = harness([reply(200, { echo: FAKE_KEY })], { cacheDir });
  await client.categories();
  await client.categories();
  assert.equal(seen.length, 1);
  assert.equal(client.stats().cacheHits, 1);
  advance(TTL.market + 1);
  await client.categories();
  assert.equal(seen.length, 2);
  for (const file of fs.readdirSync(cacheDir)) {
    assert.ok(!fs.readFileSync(path.join(cacheDir, file), 'utf8').includes(FAKE_KEY));
  }
  await client.coinsList();
  advance(TTL.chart);
  await client.coinsList();
  assert.equal(seen.length, 3, 'lists are cached for 24 hours');
});

test('batches tokens/multi by plan size and drops invalid addresses', async () => {
  const addresses = Array.from({ length: 120 }, (_, i) => `So${'1'.repeat(36)}${'ABCDEFGHJKLM'[i % 12]}${'ABCDEFGHJKLM'[Math.floor(i / 12)]}`);
  const pro = harness([reply(200, { data: [] })]).client;
  const demo = harness([reply(200, { data: [] })], { plan: 'demo' }).client;
  assert.deepEqual(pro.tokenBatches([...addresses, 'not valid', '', null]).map((b) => b.length), [50, 50, 20]);
  assert.deepEqual(demo.tokenBatches(addresses).map((b) => b.length), [30, 30, 30, 30]);
  assert.throws(() => demo.tokensMulti(addresses.slice(0, 31)), /at most 30/);
  assert.throws(() => pro.tokensMulti(['../../etc']), /invalid Solana address/);
});

test('retry-after parsing handles seconds and dates', () => {
  assert.equal(retryAfterMs('3'), 3000);
  assert.equal(retryAfterMs(new Date(10_000).toUTCString(), 4000), 6000);
  assert.equal(retryAfterMs('soon'), null);
  assert.equal(retryAfterMs(null), null);
});

test('config reads both key names, hides secrets and isolates demo mode', () => {
  const env = { COINGECKO_API_KEY: FAKE_KEY, SOLANA_CLUSTER: 'mainnet-beta' };
  const live = loadConfig({ demo: false, env });
  assert.equal(live.apiKey, FAKE_KEY);
  assert.ok(!JSON.stringify(live).includes(FAKE_KEY));
  assert.equal(loadConfig({ demo: false, env: { ...env, CG_API_KEY: 'preferred' } }).apiKey, 'preferred');
  const demo = loadConfig({ demo: true, env });
  assert.equal(demo.apiKey, null);
  assert.equal(demo.solana.cluster, 'devnet');
  assert.ok(demo.dataDir.endsWith(path.join('data', 'demo')));
  assert.deepEqual(parseEnv('A=1 # note\nexport B="two words"\n# C=3'), { A: '1', B: 'two words' });
});
