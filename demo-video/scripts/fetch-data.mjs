// Saves real API responses from a running Tailwatch server so the video can quote them.
// Usage: node scripts/fetch-data.mjs [baseUrl]   (default http://127.0.0.1:8792, the live-data server)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, '..', 'assets', 'data');
const base = process.argv[2] ?? 'http://127.0.0.1:8792';
fs.mkdirSync(out, { recursive: true });

const routes = {
  'latest.json': '/api/latest',
  'segment-lending.json': '/api/segment/lending',
  'verify-latest.json': '/api/verify/latest',
  'history.json': '/api/history',
};
for (const [file, route] of Object.entries(routes)) {
  const res = await fetch(base + route);
  const text = await res.text();
  if (!res.ok) throw new Error(`${route} -> ${res.status} ${text.slice(0, 200)}`);
  const body = JSON.parse(text);
  // Belt and braces: the server never returns the CoinGecko key, but refuse to save anything that looks like one.
  if (/CG-[A-Za-z0-9]{16,}/.test(text)) throw new Error(`${route}: response looks like it contains an API key; refusing to save`);
  fs.writeFileSync(path.join(out, file), JSON.stringify(body, null, 2));
  console.log(file.padEnd(24), `${(text.length / 1024).toFixed(0)} KB`);
}
