// Server-side CoinGecko client: auth header, throttle, retry with backoff, disk cache, batching.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const PLANS = {
  pro: { baseUrl: 'https://pro-api.coingecko.com/api/v3', header: 'x-cg-pro-api-key', perMinute: 300, onchainBatch: 50 },
  demo: { baseUrl: 'https://api.coingecko.com/api/v3', header: 'x-cg-demo-api-key', perMinute: 25, onchainBatch: 30 },
};

const MINUTE = 60_000;
export const TTL = { market: 10 * MINUTE, chart: 6 * 60 * MINUTE, list: 24 * 60 * MINUTE };

const KEY_LIKE = /CG-[A-Za-z0-9]{20,}/g;
const SOLANA_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export const isSolanaAddress = (a) => typeof a === 'string' && SOLANA_ADDRESS.test(a);

export function redact(text, secret) {
  let out = String(text);
  if (secret) out = out.split(secret).join('[redacted]');
  return out.replace(KEY_LIKE, '[redacted]');
}

export class CoinGeckoError extends Error {
  constructor(message, { status = null, endpoint = null } = {}) {
    super(message);
    this.name = 'CoinGeckoError';
    this.status = status;
    this.endpoint = endpoint;
  }
}

export function retryAfterMs(header, now = Date.now()) {
  if (!header) return null;
  const seconds = Number(header);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(header);
  return Number.isNaN(date) ? null : Math.max(0, date - now);
}

export function chunk(items, size) {
  const out = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function createClient({
  apiKey,
  plan = 'pro',
  baseUrl = null,
  cacheDir = null,
  perMinute = null,
  maxRetries = 5,
  timeoutMs = 30_000,
  fetchImpl = globalThis.fetch,
  sleep = defaultSleep,
  now = Date.now,
  log = () => {},
} = {}) {
  const settings = PLANS[plan];
  if (!settings) throw new Error(`Unknown CG_PLAN "${plan}" (use pro or demo)`);
  if (!apiKey) throw new CoinGeckoError('No CoinGecko API key. Set CG_API_KEY in .env, or run `npm run demo`.');

  const root = (baseUrl || settings.baseUrl).replace(/\/$/, '');
  const interval = MINUTE / (perMinute || settings.perMinute);
  const stats = { calls: 0, cacheHits: 0, retries: 0, byEndpoint: {} };
  let nextSlot = 0;

  async function throttle() {
    const t = now();
    const slot = Math.max(t, nextSlot);
    nextSlot = slot + interval;
    if (slot > t) await sleep(slot - t);
  }

  function cacheFile(url) {
    return path.join(cacheDir, `${crypto.createHash('sha256').update(url).digest('hex')}.json`);
  }

  function readCache(url, ttl) {
    if (!cacheDir || !ttl) return undefined;
    try {
      const entry = JSON.parse(fs.readFileSync(cacheFile(url), 'utf8'));
      if (now() - entry.fetchedAt < ttl) return entry.body;
    } catch {
      /* missing or unreadable cache entry */
    }
    return undefined;
  }

  function writeCache(url, bodyText) {
    if (!cacheDir) return;
    fs.mkdirSync(cacheDir, { recursive: true });
    const file = cacheFile(url);
    const tmp = `${file}.${process.pid}.tmp`;
    const entry = `{"url":${JSON.stringify(url)},"fetchedAt":${now()},"body":${redact(bodyText, apiKey)}}`;
    fs.writeFileSync(tmp, entry);
    fs.renameSync(tmp, file);
  }

  async function request(endpoint, pathAndQuery, { ttl = 0, label = endpoint } = {}) {
    const url = `${root}${pathAndQuery}`;
    const cached = readCache(url, ttl);
    if (cached !== undefined) {
      stats.cacheHits += 1;
      return cached;
    }

    for (let attempt = 0; ; attempt += 1) {
      await throttle();
      stats.calls += 1;
      stats.byEndpoint[label] = (stats.byEndpoint[label] || 0) + 1;

      let response;
      let text = '';
      let failure = null;
      try {
        response = await fetchImpl(url, {
          headers: { accept: 'application/json', [settings.header]: apiKey },
          signal: AbortSignal.timeout(timeoutMs),
          redirect: 'error',
        });
        text = await response.text();
      } catch (err) {
        failure = redact(err?.message ?? err, apiKey);
      }

      if (!failure && response.ok) {
        let body;
        try {
          // Redacted before parsing: even an echoed key must not reach a snapshot or a response.
          body = JSON.parse(redact(text, apiKey));
        } catch {
          failure = 'response was not valid JSON';
        }
        if (!failure) {
          if (ttl) writeCache(url, text);
          return body;
        }
      }

      const status = response?.status ?? null;
      const retryable = failure !== null || status === 429 || status >= 500;
      if (!retryable || attempt >= maxRetries) {
        const detail = failure ?? redact(text, apiKey).slice(0, 300);
        const hint = /10010|10011/.test(text) ? ' Check that CG_PLAN matches your key (pro or demo).' : '';
        throw new CoinGeckoError(`CoinGecko ${label} failed${status ? ` (HTTP ${status})` : ''}: ${detail}${hint}`, {
          status,
          endpoint: label,
        });
      }

      const asked = retryAfterMs(response?.headers?.get?.('retry-after'), now());
      const wait = asked !== null ? Math.min(asked, 2 * MINUTE) : Math.min(1000 * 2 ** attempt, 30_000);
      // A 429 applies to the whole key, so hold back every queued request too.
      if (status === 429) nextSlot = Math.max(nextSlot, now() + wait);
      stats.retries += 1;
      log(`CoinGecko ${label}: ${status ? `HTTP ${status}` : failure}, retrying in ${Math.round(wait / 100) / 10}s`);
      await sleep(wait);
    }
  }

  return {
    plan,
    onchainBatchSize: settings.onchainBatch,
    stats: () => ({ ...stats, byEndpoint: { ...stats.byEndpoint } }),

    categoriesList: () => request('/coins/categories/list', '/coins/categories/list', { ttl: TTL.list }),

    categories: () => request('/coins/categories', '/coins/categories', { ttl: TTL.market }),

    markets({ category, page = 1, perPage = 250 }) {
      const query = new URLSearchParams({
        vs_currency: 'usd',
        category,
        order: 'market_cap_desc',
        per_page: String(perPage),
        page: String(page),
        price_change_percentage: '24h,7d,30d',
      });
      return request('/coins/markets', `/coins/markets?${query}`, { ttl: TTL.market });
    },

    coinsList: () => request('/coins/list', '/coins/list?include_platform=true', { ttl: TTL.list }),

    marketChart: (id) =>
      request('/coins/{id}/market_chart', `/coins/${encodeURIComponent(id)}/market_chart?vs_currency=usd&days=31&interval=daily`, {
        ttl: TTL.chart,
      }),

    tokenBatches: (addresses) => chunk([...new Set(addresses.filter(isSolanaAddress))].sort(), settings.onchainBatch),

    /** One batch of Solana mints. include=top_pools adds each token's top pool and its 24h trade counts. */
    tokensMulti(batch) {
      if (batch.length > settings.onchainBatch) {
        throw new CoinGeckoError(`tokens/multi accepts at most ${settings.onchainBatch} addresses on this plan`);
      }
      if (!batch.every(isSolanaAddress)) throw new CoinGeckoError('tokens/multi received an invalid Solana address');
      return request('/onchain/tokens/multi', `/onchain/networks/solana/tokens/multi/${batch.join(',')}?include=top_pools`, {
        ttl: TTL.market,
      });
    },
  };
}
