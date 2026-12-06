import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const env = Object.fromEntries(fs.readFileSync(path.join(root, '.env'), 'utf8').split(/\r?\n/).map((l) => l.match(/^\s*([A-Z_]+)\s*=\s*(.*)$/)).filter(Boolean).map((m) => [m[1], m[2].trim().replace(/^["']|["']$/g, '')]));
export const key = () => { if (!env.ELEVENLABS_API_KEY) throw new Error('ELEVENLABS_API_KEY missing from demo-video/.env'); return env.ELEVENLABS_API_KEY; };
export const credits = async () => { const r = await fetch('https://api.elevenlabs.io/v1/user/subscription', { headers: { 'xi-api-key': key() } }); const j = await r.json(); return { used: j.character_count, limit: j.character_limit }; };
export async function post(url, body, { json = true } = {}) {
  const res = await fetch(url, { method: 'POST', headers: { 'xi-api-key': key(), 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`${url} -> ${res.status} ${(await res.text()).slice(0, 300)}`);
  return json ? res.json() : Buffer.from(await res.arrayBuffer());
}
export { root };
