// Environment and defaults. No dotenv dependency: .env is parsed here, server-side only.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function parseEnv(text) {
  const out = {};
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    let value = m[2].trim();
    const quoted = value.match(/^(["'])(.*)\1/);
    if (quoted) value = quoted[2];
    else value = value.replace(/\s+#.*$/, '').trim();
    out[m[1]] = value;
  }
  return out;
}

/** Real environment variables win over .env entries. */
export function readEnv(envFile = path.join(ROOT, '.env'), base = process.env) {
  let fromFile = {};
  try {
    fromFile = parseEnv(fs.readFileSync(envFile, 'utf8'));
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
  return { ...fromFile, ...base };
}

function int(value, fallback, min = 0) {
  const n = Number.parseInt(value ?? '', 10);
  return Number.isFinite(n) && n >= min ? n : fallback;
}

/** Secrets are non-enumerable so that logging or serialising the config cannot expose them. */
function hide(target, name, value) {
  Object.defineProperty(target, name, { value: value || null, enumerable: false });
}

export function loadConfig({ demo, env = readEnv(), root = ROOT } = {}) {
  const isDemo = demo ?? ['1', 'true'].includes(String(env.DEMO ?? '').toLowerCase());
  const plan = String(env.CG_PLAN || 'pro').trim().toLowerCase() === 'demo' ? 'demo' : 'pro';
  const baseDataDir = path.resolve(root, env.DATA_DIR || 'data');
  const dataDir = isDemo ? path.join(baseDataDir, 'demo') : baseDataDir;

  // Sample data is never written to mainnet.
  const cluster = isDemo ? 'devnet' : String(env.SOLANA_CLUSTER || 'devnet').trim();

  const solana = {
    cluster,
    rpcUrl: (!isDemo && env.SOLANA_RPC_URL) || null,
    keypairPath: !isDemo && env.SOLANA_KEYPAIR ? path.resolve(root, env.SOLANA_KEYPAIR) : null,
    // The generated devnet keypair is shared by live and demo mode so it only needs funding once.
    generatedKeypairPath: path.join(baseDataDir, 'devnet-keypair.json'),
    attest: !['0', 'false', 'off'].includes(String(env.SOLANA_ATTEST ?? '').toLowerCase()),
  };
  hide(solana, 'secretKey', isDemo ? null : env.SOLANA_SECRET_KEY);

  const config = {
    root,
    demo: isDemo,
    plan,
    baseUrl: env.CG_BASE_URL || null,
    perMinute: int(env.CG_PER_MINUTE, plan === 'demo' ? 25 : 300, 1),
    dataDir,
    cacheDir: path.join(dataDir, 'cache'),
    publicDir: path.join(root, 'public'),
    segmentsPath: path.resolve(root, env.SEGMENTS_FILE || 'config/segments.json'),
    port: int(env.PORT, 8787),
    host: env.HOST || '127.0.0.1',
    refreshMinutes: int(env.REFRESH_MINUTES, 0),
    refreshCooldownSeconds: int(env.REFRESH_COOLDOWN_SECONDS, 30),
    universePages: int(env.UNIVERSE_PAGES, 8, 1),
    segmentPages: int(env.SEGMENT_PAGES, 4, 1),
    historyTopN: int(env.HISTORY_TOP_N, 8, 1),
    maxOnchainTokens: int(env.MAX_ONCHAIN_TOKENS, 3000, 1),
    solana,
  };
  hide(config, 'apiKey', isDemo ? null : (env.CG_API_KEY || env.COINGECKO_API_KEY || '').trim());
  return config;
}

export function loadSegments(file) {
  const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!parsed?.universe?.category || !Array.isArray(parsed.segments)) {
    throw new Error(`${file}: expected "universe.category" and a "segments" array`);
  }
  for (const s of parsed.segments) {
    if (!/^[a-z0-9_-]+$/i.test(s.key ?? '') || !s.name || !Array.isArray(s.match)) {
      throw new Error(`${file}: each segment needs a key (letters, digits, - or _), a name and a match array`);
    }
  }
  return { universe: { exclude: [], ...parsed.universe }, segments: parsed.segments };
}
