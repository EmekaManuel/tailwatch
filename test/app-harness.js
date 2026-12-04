// Starts the real app on a temporary data directory, pointed at the mock CoinGecko server.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig, ROOT } from '../src/config.js';
import { createApp } from '../src/server.js';
import { fakeChain } from './fake-chain.js';

// Built at run time, so that no key-like string is ever written into the repository.
export const FAKE_KEY = ['CG', 'FakeTestKey'.repeat(2)].join('-');

export const tempDir = (prefix = 'chr-') => fs.mkdtempSync(path.join(os.tmpdir(), prefix));

export function testConfig({ baseUrl = null, dataDir = tempDir(), demo = false, key = FAKE_KEY, env = {} } = {}) {
  return loadConfig({
    demo,
    root: ROOT,
    env: { CG_API_KEY: key, CG_BASE_URL: baseUrl, CG_PER_MINUTE: '1000000', DATA_DIR: dataDir, REFRESH_COOLDOWN_SECONDS: '0', ...env },
  });
}

export async function startApp(config, options = {}) {
  const logs = [];
  const chain = options.chain ?? fakeChain();
  const app = createApp(config, { log: (line) => logs.push(String(line)), ...options, chain });
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${app.server.address().port}`;
  const seen = [];

  async function call(pathname, { method = 'GET', body, headers = {} } = {}) {
    const res = await fetch(url + pathname, {
      method,
      headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
    const text = await res.text();
    seen.push(`${pathname}\n${JSON.stringify([...res.headers])}\n${text}`);
    const json = res.headers.get('content-type')?.startsWith('application/json') ? JSON.parse(text) : null;
    return { status: res.status, headers: res.headers, text, json };
  }

  return {
    ...app,
    url,
    chain,
    logs,
    seen,
    call,
    async close() {
      await app.idle();
      app.server.closeAllConnections();
      await new Promise((resolve) => app.server.close(resolve));
    },
  };
}

export function filesUnder(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? filesUnder(path.join(dir, e.name)) : [path.join(dir, e.name)]));
}
