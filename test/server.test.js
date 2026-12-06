// The HTTP surface: who may write, and how bad input is answered.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../src/config.js';
import { seedDemo } from '../src/demo.js';
import { testConfig, startApp, filesUnder } from './app-harness.js';

async function demoApp(options = {}, env = {}) {
  const config = testConfig({ demo: true, env });
  seedDemo(config);
  return startApp(config, options);
}

test('writes from another origin, without JSON, or with bad input are refused', async () => {
  const app = await demoApp();
  try {
    const evil = { origin: 'https://evil.example' };
    assert.equal((await app.call('/api/watch', { method: 'POST', body: { key: 'defi' }, headers: evil })).status, 403);
    assert.equal((await app.call('/api/refresh', { method: 'POST', headers: evil })).status, 403);
    assert.equal((await app.call('/api/watch', { method: 'POST', body: 'key=defi', headers: { 'content-type': 'text/plain' } })).status, 415);
    assert.equal((await app.call('/api/watch', { method: 'POST', body: '{oops' })).status, 400);
    assert.equal((await app.call('/api/watch', { method: 'POST', body: 'x'.repeat(20_000) })).status, 413);
    assert.equal((await app.call('/api/watch', { method: 'POST', body: { key: '../../etc' } })).status, 404);
    assert.equal((await app.call('/api/segment/%E0%A4%A')).status, 400);
    assert.equal((await app.call('/api/verify/..%2f..%2fpackage')).status, 404);
    assert.equal((await app.call('/api/export/nope.csv')).status, 404);
    assert.equal((await app.call('/', { method: 'POST' })).status, 405);
    assert.equal((await app.call('/api/watch', { method: 'POST', body: { key: 'defi' }, headers: { origin: app.url } })).status, 200);
  } finally {
    await app.close();
  }
});

test('a read-only instance serves data and refuses every write', async () => {
  const app = await demoApp({ readOnly: true });
  try {
    assert.equal((await app.call('/api/latest')).json.app.canRefresh, false);
    assert.equal((await app.call('/api/refresh', { method: 'POST' })).status, 403);
    assert.equal((await app.call('/api/attest', { method: 'POST' })).status, 403);
    assert.equal((await app.call('/api/watch', { method: 'POST', body: { key: 'defi' } })).status, 403);
    assert.equal((await app.call('/api/watch?key=gaming', { method: 'DELETE' })).status, 403);
  } finally {
    await app.close();
  }
});

test('without a key, refresh explains what to set; a second refresh waits for the cooldown', async () => {
  const bare = await startApp(testConfig({ key: '' }));
  try {
    const res = await bare.call('/api/refresh', { method: 'POST' });
    assert.equal(res.status, 400);
    assert.match(res.json.error, /CG_API_KEY/);
  } finally {
    await bare.close();
  }
  const app = await demoApp({}, { REFRESH_COOLDOWN_SECONDS: '60' });
  try {
    assert.equal((await app.call('/api/refresh?wait=1', { method: 'POST' })).status, 200);
    assert.equal((await app.call('/api/refresh', { method: 'POST' })).status, 429);
  } finally {
    await app.close();
  }
});

test('shipped text keeps to neutral language', () => {
  const files = ['src', 'public', 'config'].flatMap((d) => filesUnder(path.join(ROOT, d))).filter((f) => /\.(js|json|html|css|svg|md|txt)$/.test(f));
  for (const doc of ['README.md', 'SUBMISSION.md', 'DEMO_SCRIPT.md']) if (fs.existsSync(path.join(ROOT, doc))) files.push(path.join(ROOT, doc));
  for (const file of files) assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /\b(dying|rug|rugged|rugpull|proven)\b/i, file);
});

test('a mistyped page address gets the app with a 404; missing files stay plain 404s', async () => {
  const app = await demoApp();
  try {
    const page = await app.call('/does-not-exist', { headers: { accept: 'text/html' } });
    assert.equal(page.status, 404);
    assert.match(page.text, /<div id="app">/);
    assert.equal((await app.call('/missing.js', { headers: { accept: 'text/html' } })).status, 404);
    assert.equal((await app.call('/does-not-exist', { headers: { accept: 'application/json' } })).status, 404);
    assert.equal((await app.call('/segment/defi', { headers: { accept: 'text/html' } })).status, 200);
  } finally {
    await app.close();
  }
});

test('the backdrop video is served in byte ranges, as video players ask for it', async () => {
  const app = await demoApp();
  try {
    const whole = await app.call('/media/nebula.mp4');
    assert.equal(whole.status, 200);
    assert.equal(whole.headers.get('content-type'), 'video/mp4');
    assert.equal(whole.headers.get('accept-ranges'), 'bytes');
    const size = fs.statSync(path.join(ROOT, 'public/media/nebula.mp4')).size;
    const part = await app.call('/media/nebula.mp4', { headers: { range: 'bytes=0-99' } });
    assert.equal(part.status, 206);
    assert.equal(part.headers.get('content-range'), `bytes 0-99/${size}`);
    assert.equal(part.headers.get('content-length'), '100');
    assert.equal((await app.call('/media/nebula.mp4', { headers: { range: `bytes=${size + 10}-` } })).status, 416);
    assert.equal((await app.call('/media/nebula.jpg')).headers.get('content-type'), 'image/jpeg');
  } finally {
    await app.close();
  }
});
