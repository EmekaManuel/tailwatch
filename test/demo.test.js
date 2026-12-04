// The sample dataset has to tell the demo story, and has to say that it is sample data.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { testConfig, startApp } from './app-harness.js';
import { seedDemo } from '../src/demo.js';

const BANNED = /\b(dying|rug|rugged|rugpull|proven)\b/i;

let config;
let app;

before(async () => {
  config = testConfig({ demo: true });
  seedDemo(config);
  app = await startApp(config);
});

after(() => app.close());

test('demo mode needs no key and never presents itself as CoinGecko data', async () => {
  assert.equal(config.apiKey, null);
  assert.equal(config.solana.cluster, 'devnet');
  const { json } = await app.call('/api/latest');
  assert.equal(json.app.mode, 'demo');
  assert.equal(json.app.attribution, null);
  assert.match(json.app.sampleNotice, /^SAMPLE DATA, not real market data/);
  assert.match(json.snapshot.id, /^demo-/);
  assert.notEqual(json.snapshot.dataSource, 'CoinGecko API');
  assert.equal(json.snapshot.snapshotCount, 31);
  for (const path of ['/api/brief/ecosystem?format=md', '/api/brief/gaming?format=html', '/api/export/ecosystem.csv']) {
    const res = await app.call(path);
    assert.match(res.text, /SAMPLE/, path);
    assert.doesNotMatch(res.text, /Data by CoinGecko API|coingecko\.com/i, path);
  }
});

test('the story holds: one segment weakens, one recovers after being watched, one is stable', async () => {
  const { json } = await app.call('/api/latest');
  const watch = Object.fromEntries(json.watch.map((w) => [w.key, w]));
  assert.equal(watch.depin.verdict, 'Deteriorating');
  assert.equal(watch.gaming.verdict, 'Improving');
  assert.equal(watch.lending.verdict, 'No change');
  assert.ok(watch.gaming.change > 30, `gaming change ${watch.gaming.change}`);
  assert.ok(watch.gaming.clearedFlags > 0);
  assert.ok(json.snapshot.alerts.length > 0, 'there is something new today');
  assert.ok(json.snapshot.alerts.some((a) => /depin/i.test(JSON.stringify(a))));
});

test('no sample flag, alert or brief uses accusatory language', async () => {
  for (const record of app.store.list().map((s) => app.store.get(s.id))) {
    assert.doesNotMatch(JSON.stringify([record.alerts, record.segments.map((s) => s.flags)]), BANNED);
  }
  assert.doesNotMatch((await app.call('/api/brief/ecosystem?format=md')).text, BANNED);
});

test('refreshing moves the story forward and attests only the newest sample snapshot', async () => {
  const res = await app.call('/api/refresh?wait=1', { method: 'POST' });
  assert.equal(res.status, 200, res.text);
  assert.equal(app.store.list().length, 32);
  assert.equal(app.chain.sent, 1);
  assert.equal((await app.call('/api/verify/latest')).json.result, 'MATCH');
});
