// The CoinGecko key must never reach the browser, a log line, a file under data/ or git.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../src/config.js';
import { mockCoinGecko } from './mock-coingecko.js';
import { FAKE_KEY, testConfig, startApp, tempDir, filesUnder } from './app-harness.js';

function assertNoKey(where, text) {
  assert.ok(!text.includes(FAKE_KEY), `key found in ${where}`);
}

function assertCleanDir(dir) {
  const files = filesUnder(dir);
  assert.ok(files.length > 0);
  for (const file of files) assertNoKey(file, fs.readFileSync(file, 'utf8'));
}

const PAGES = ['/', '/app.js', '/api/latest', '/api/history', '/api/segment/defi', '/api/segment/benchmark', '/api/refresh', '/api/watch', '/api/verify/latest', '/api/brief/ecosystem?format=md', '/api/brief/defi?format=html', '/api/export/ecosystem.csv', '/api/methodology', '/api/nope'];

test('a server that echoes the key cannot get it into responses, logs or data/', async () => {
  const mock = await mockCoinGecko({ apiKey: FAKE_KEY, hostile: true, failChartFor: ['jupiter-exchange-solana', 'bonk', 'raydium'] });
  const config = testConfig({ baseUrl: mock.url });
  const app = await startApp(config);
  try {
    assert.equal((await app.call('/api/refresh?wait=1', { method: 'POST' })).status, 200);
    app.chain.mode = 'down';
    assert.equal((await app.call('/api/refresh?wait=1', { method: 'POST' })).status, 200);
    for (const page of PAGES) await app.call(page);

    assert.ok(app.logs.some((l) => /history for .+ could not be loaded/.test(l)), 'the echoed errors did reach the log');
    assert.ok(app.logs.some((l) => l.includes('[redacted]')));
    app.logs.forEach((line) => assertNoKey('a log line', line));
    app.seen.forEach((response) => assertNoKey(response.split('\n')[0], response));
    assertCleanDir(config.dataDir);
    assert.ok(!JSON.stringify(config).includes(FAKE_KEY), 'serialising the config does not expose the key');
  } finally {
    await app.close();
    await mock.close();
  }
});

test('a rejected key produces an error that does not repeat it', async () => {
  const mock = await mockCoinGecko({ apiKey: 'some-other-key', hostile: true });
  const config = testConfig({ baseUrl: mock.url });
  const app = await startApp(config);
  try {
    const res = await app.call('/api/refresh?wait=1', { method: 'POST' });
    assert.equal(res.status, 502);
    assert.match(res.json.error, /HTTP 401/);
    await app.call('/api/latest');
    app.logs.forEach((line) => assertNoKey('a log line', line));
    app.seen.forEach((response) => assertNoKey(response.split('\n')[0], response));
  } finally {
    await app.close();
    await mock.close();
  }
});

test('the real server process never prints the key', async () => {
  const mock = await mockCoinGecko({ apiKey: FAKE_KEY, hostile: true, failChartFor: ['bonk'] });
  const dataDir = tempDir();
  const probe = await startApp(testConfig({ baseUrl: mock.url }));
  const port = probe.server.address().port;
  await probe.close();

  // Every setting a developer's .env could hold is overridden, so nothing real is contacted.
  const child = spawn(process.execPath, ['src/server.js'], {
    cwd: ROOT,
    env: {
      PATH: process.env.PATH,
      CG_API_KEY: FAKE_KEY,
      COINGECKO_API_KEY: FAKE_KEY,
      CG_PLAN: 'pro',
      CG_BASE_URL: mock.url,
      CG_PER_MINUTE: '1000000',
      DATA_DIR: dataDir,
      PORT: String(port),
      HOST: '127.0.0.1',
      REFRESH_MINUTES: '0',
      READ_ONLY: '0',
      DEMO: '0',
      SOLANA_ATTEST: '0',
    },
  });
  let output = '';
  child.stdout.on('data', (d) => (output += d));
  child.stderr.on('data', (d) => (output += d));
  const closed = new Promise((resolve) => child.on('close', resolve));
  try {
    const started = Date.now();
    while (!output.includes('http://')) {
      assert.ok(Date.now() - started < 15_000 && child.exitCode === null, `server did not start: ${output}`);
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    const res = await fetch(`http://127.0.0.1:${port}/api/refresh?wait=1`, { method: 'POST' });
    const body = await res.text();
    assert.equal(res.status, 200, body);
    assertNoKey('the refresh response', body);
  } finally {
    child.kill();
    await closed;
    await mock.close();
  }
  assert.match(output, /Refresh used \d+ CoinGecko API calls/);
  assertNoKey('server output', output);
  assertCleanDir(dataDir);
});

const inGit = spawnSync('git', ['rev-parse', '--is-inside-work-tree'], { cwd: ROOT }).status === 0;

test('check-secrets passes on this repository', { skip: !inGit }, () => {
  const res = spawnSync('sh', ['scripts/check-secrets.sh'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr);
});

test('check-secrets fails when a key-like string or a secret file is tracked', () => {
  const dir = tempDir();
  const git = (...args) => assert.equal(spawnSync('git', args, { cwd: dir }).status, 0, args.join(' '));
  const check = () => spawnSync('sh', ['scripts/check-secrets.sh'], { cwd: dir, encoding: 'utf8' });
  fs.mkdirSync(path.join(dir, 'scripts'));
  fs.copyFileSync(path.join(ROOT, 'scripts/check-secrets.sh'), path.join(dir, 'scripts/check-secrets.sh'));
  git('init', '-q');
  git('add', '-A');
  assert.equal(check().status, 0);

  fs.writeFileSync(path.join(dir, 'notes.txt'), `key: ${FAKE_KEY}\n`);
  git('add', 'notes.txt');
  const leaked = check();
  assert.equal(leaked.status, 1);
  assert.match(leaked.stderr, /notes\.txt/);
  assertNoKey('check-secrets output', leaked.stderr + leaked.stdout);

  git('rm', '-q', '-f', 'notes.txt');
  fs.writeFileSync(path.join(dir, 'devnet-keypair.json'), '[]');
  git('add', '-f', 'devnet-keypair.json');
  assert.equal(check().status, 1);
});
