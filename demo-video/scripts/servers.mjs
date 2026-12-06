// Starts throwaway Tailwatch servers for recording, on COPIES of the data, with no CoinGecko key.
//  - live copy : real snapshots from the live CoinGecko refresh, writes (watchlist) go to the copy only
//  - demo copy : the seeded synthetic dataset
// This keeps recordings from mutating the real data/ folder and from spending any API calls.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const app = path.resolve(here, '..', '..');
const cache = path.resolve(here, '..', 'cache');

export const PORTS = { live: 8793, demo: 8794 };

function fresh(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
}

export async function startServers() {
  const liveDir = path.join(cache, 'rec-live');
  const demoDir = path.join(cache, 'rec-demo');
  fresh(liveDir);
  fresh(demoDir);
  fs.cpSync(path.join(app, 'data', 'snapshots'), path.join(liveDir, 'snapshots'), { recursive: true });
  fs.cpSync(path.join(app, 'data', 'demo'), path.join(demoDir, 'demo'), { recursive: true });
  // The live copy starts with an empty watchlist so "mark as investigating" is recorded for real.
  fs.rmSync(path.join(liveDir, 'watch.json'), { force: true });

  const base = { ...process.env, HOST: '127.0.0.1', REFRESH_MINUTES: '0', CG_API_KEY: '', COINGECKO_API_KEY: '' };
  const children = [];
  const launch = (name, args, env) => {
    const child = spawn('node', ['src/server.js', ...args], { cwd: app, env: { ...base, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout.on('data', () => {});
    child.stderr.on('data', (d) => process.stderr.write(`[${name}] ${d}`));
    children.push(child);
  };
  launch('live', [], { PORT: String(PORTS.live), DATA_DIR: liveDir });
  launch('demo', ['--demo'], { PORT: String(PORTS.demo), DATA_DIR: demoDir });

  for (const port of Object.values(PORTS)) {
    for (let i = 0; ; i++) {
      try {
        const r = await fetch(`http://127.0.0.1:${port}/api/latest`);
        if (r.ok) break;
      } catch {}
      if (i > 60) throw new Error(`server on ${port} did not start`);
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  return {
    stop: () => children.forEach((c) => c.kill('SIGTERM')),
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const s = await startServers();
  console.log('servers up', PORTS);
  process.on('SIGINT', () => (s.stop(), process.exit(0)));
}
