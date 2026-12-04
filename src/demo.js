// Seeded synthetic data for `npm run demo`. Nothing here is real market data: every token name
// starts with "Sample", and every screen that shows it carries the SAMPLE DATA banner.
import fs from 'node:fs';
import path from 'node:path';
import { createStore, buildSnapshot } from './snapshot.js';
import { loadSegments, ROOT } from './config.js';

export const DEMO_SEED = 20261204;
export const HISTORY_DAYS = 30; // snapshots before today
const WARMUP = 60; // days of market series before today
const FUTURE = 10; // further steps that demo refreshes can walk into
const DAY = 86_400_000;

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const gauss = (rand) => Math.sqrt(-2 * Math.log(rand() || 1e-12)) * Math.cos(2 * Math.PI * rand());

/** Linear interpolation over [day, value] keyframes. */
export function keyframes(frames, day) {
  if (typeof frames === 'number') return frames;
  if (day <= frames[0][0]) return frames[0][1];
  for (let i = 1; i < frames.length; i += 1) {
    const [d1, v1] = frames[i];
    if (day <= d1) {
      const [d0, v0] = frames[i - 1];
      return v0 + ((v1 - v0) * (day - d0)) / (d1 - d0);
    }
  }
  return frames.at(-1)[1];
}

// Day 0 is today. price and volume are multipliers; thin and dormant are shares of the long tail.
const STORIES = {
  core: { count: 8, lead: 9e9, skew: 0.9, turnover: 0.05, depth: 0.02, price: [[-60, 1.14], [0, 0.95]], volume: 1, liquidity: 1, thin: 0.12, dormant: 0.1 },
  // Stable and healthy throughout.
  defi: { count: 24, lead: 6e8, skew: 0.55, turnover: 0.062, depth: 0.05, price: [[-60, 1.04], [0, 0.95]], volume: [[-60, 1.02], [0, 0.93]], liquidity: 1, thin: 0.45, dormant: 0.29 },
  lst: { count: 16, lead: 7e8, skew: 0.85, turnover: 0.036, depth: 0.045, price: [[-60, 1.12], [0, 0.93]], volume: 0.95, liquidity: 1, thin: 0.38, dormant: 0.24 },
  rwa: { count: 18, lead: 5e8, skew: 0.6, turnover: 0.024, depth: 0.011, price: [[-60, 1.0], [0, 0.99]], volume: [[-60, 1.04], [0, 0.94]], liquidity: 1, thin: 0.48, dormant: 0.3 },
  infra: { count: 16, lead: 4e8, skew: 0.8, turnover: 0.045, depth: 0.028, price: [[-60, 1.25], [-30, 1.13], [0, 0.96]], volume: [[-30, 1.05], [0, 0.84]], liquidity: 1, thin: 0.4, dormant: 0.27 },
  dex: { count: 14, lead: 5e8, skew: 1.25, turnover: 0.07, depth: 0.04, price: [[-60, 1.32], [-30, 1.18], [0, 0.95]], volume: [[-30, 1], [0, 0.74]], liquidity: 1, thin: 0.46, dormant: 0.32 },
  memecoins: { count: 40, lead: 2.5e8, skew: 0.75, turnover: 0.1, depth: 0.019, price: [[-60, 1.24], [-30, 1.18], [-20, 1.25], [0, 0.9]], volume: [[-60, 1], [-18, 1.3], [0, 0.82]], liquidity: [[-12, 1], [0, 0.93]], thin: 0.52, dormant: 0.34 },
  // Concentrated and quiet, but not changing.
  lending: { count: 10, lead: 3e8, skew: 1.9, turnover: 0.02, depth: 0.03, price: [[-60, 1.14], [0, 0.93]], volume: 0.9, liquidity: 1, thin: 0.45, dormant: 0.3 },
  // A new flag appears on the latest snapshot.
  ai: { count: 22, lead: 3.5e8, skew: 0.7, turnover: 0.06, depth: 0.022, price: [[-60, 1.3], [-30, 1.22], [-10, 1.04], [0, 0.9], [10, 0.84]], volume: [[-14, 1], [-3, 0.8], [-1, 0.74], [0, 0.52], [10, 0.48]], liquidity: 1, thin: [[-20, 0.36], [0, 0.46]], dormant: [[-20, 0.24], [0, 0.32]] },
  pumpfun: { count: 36, lead: 6e7, skew: 0.8, turnover: 0.1, depth: 0.016, price: [[-60, 1.95], [-30, 1.55], [0, 1.0], [10, 0.9]], volume: [[-60, 1.6], [-30, 1.3], [0, 0.66]], liquidity: [[-20, 1.1], [0, 0.86]], thin: 0.68, dormant: [[-30, 0.4], [0, 0.52]] },
  // The weakening story: fine a month ago, then price, volume and liquidity all slide.
  depin: { count: 20, lead: 4e8, skew: 0.65, turnover: 0.062, depth: 0.034, price: [[-60, 1.04], [-30, 1.04], [-18, 1.02], [-7, 0.84], [-1, 0.71], [0, 0.665], [10, 0.52]], volume: [[-16, 1], [-7, 0.72], [-1, 0.42], [0, 0.34], [10, 0.26]], liquidity: [[-15, 1], [-7, 0.89], [-1, 0.66], [0, 0.6], [10, 0.46]], thin: [[-20, 0.28], [-15, 0.28], [-7, 0.42], [-1, 0.58], [0, 0.66], [10, 0.74]], dormant: [[-15, 0.18], [-7, 0.28], [-1, 0.42], [0, 0.49], [10, 0.6]] },
  // The recovery story: weak when it was flagged 18 days ago, then rebuilds.
  gaming: { count: 20, lead: 2e8, skew: 0.8, turnover: 0.052, depth: 0.025, price: [[-60, 1.6], [-45, 1.48], [-30, 1.08], [-18, 0.8], [-12, 0.82], [0, 0.93], [10, 0.97]], volume: [[-45, 1.4], [-30, 0.9], [-20, 0.42], [-15, 0.45], [-6, 0.72], [0, 0.78]], liquidity: [[-30, 1], [-18, 0.62], [-12, 0.66], [0, 0.9]], thin: [[-30, 0.45], [-18, 0.68], [-12, 0.63], [0, 0.5]], dormant: [[-30, 0.3], [-18, 0.52], [-12, 0.47], [0, 0.32]] },
};

const WORDS = {
  core: ['Anchor', 'Bedrock', 'Citadel', 'Delta', 'Everest', 'Fulcrum', 'Granite', 'Harbor'],
  defi: ['Vault', 'Yield', 'Mint', 'Stream'],
  lst: ['Stake', 'Restake', 'Validator'],
  rwa: ['Treasury', 'Credit', 'Estate'],
  infra: ['Relay', 'Oracle', 'Index', 'Node'],
  dex: ['Swap', 'Pool', 'Route'],
  memecoins: ['Pup', 'Frog', 'Cat', 'Mango', 'Gecko'],
  lending: ['Lend', 'Borrow'],
  ai: ['Agent', 'Neuron', 'Tensor', 'Prompt'],
  pumpfun: ['Launch', 'Rocket', 'Meteor', 'Spark'],
  depin: ['Mesh', 'Signal', 'Grid', 'Sensor'],
  gaming: ['Quest', 'Arena', 'Guild', 'Pixel'],
};
const PREFIXES = ['Nova', 'Orbit', 'Lumen', 'Cobalt', 'Echo', 'Zephyr', 'Quartz', 'Ember', 'Atlas', 'Drift'];

function buildToken(segmentKey, index, story, rand) {
  const word = WORDS[segmentKey]?.[index % WORDS[segmentKey].length] ?? 'Token';
  const name = segmentKey === 'core' ? `Sample ${WORDS.core[index]}` : `Sample ${PREFIXES[(index * 3 + segmentKey.length) % PREFIXES.length]} ${word}`;
  const cap = (story.lead / (index + 1) ** story.skew) * Math.exp(gauss(rand) * 0.12);
  const days = WARMUP + FUTURE + 1;
  const beta = 1 + gauss(rand) * 0.25;
  const drift = gauss(rand) * 0.0025;
  let walk = 0;
  const price = [];
  const volume = [];
  for (let i = 0; i < days; i += 1) {
    const day = i - WARMUP;
    walk += gauss(rand) * 0.008 + drift;
    price.push(keyframes(story.price, day) ** beta * Math.exp(walk));
    volume.push(cap * story.turnover * keyframes(story.volume, day) * Math.exp(gauss(rand) * 0.1) * (0.7 + (0.6 * ((index * 7) % 10)) / 10));
  }
  return {
    id: `sample-${segmentKey}-${index + 1}`,
    symbol: `S-${name.split(' ').slice(1).map((w) => w.slice(0, 2)).join('').toUpperCase()}${index + 1}`,
    name: `${name} ${String(index + 1).padStart(2, '0')}`,
    index,
    cap,
    price,
    volume,
    depthNoise: Math.exp(gauss(rand) * 0.25),
    thinLiquidity: 3_000 + rand() * 40_000,
    quietVolume: rand() * 600,
    thinRank: 0,
    dormantRank: 0,
  };
}

/** Gives each long-tail token an evenly spread rank, so a target share maps to an exact share. */
function spread(tokens, field, rand) {
  const tail = tokens.slice(3);
  const order = tail.map((t) => [rand() + t.index / tokens.length, t]).sort((a, b) => b[0] - a[0]);
  order.forEach(([, t], i) => (t[field] = (i + 0.5) / tokens.length));
  for (const t of tokens.slice(0, 3)) t[field] = 2;
}

export function createWorld(segmentsConfig, seed = DEMO_SEED) {
  const rand = mulberry32(seed);
  const segments = [{ key: 'core', name: 'Core' }, ...segmentsConfig.segments].map((s) => {
    const story = STORIES[s.key] ?? STORIES.defi;
    const tokens = Array.from({ length: story.count }, (_, i) => buildToken(s.key, i, story, rand));
    spread(tokens, 'thinRank', rand);
    spread(tokens, 'dormantRank', rand);
    return { key: s.key, name: s.name, story, tokens };
  });
  return { segments };
}

/** The dataset as it would have been collected on `day` (0 is today). */
export function demoDataset(world, day, collectedAt, { jitter = 0, seed = 0 } = {}) {
  const i = day + WARMUP;
  const rand = mulberry32(DEMO_SEED + seed * 7919);
  const wobble = () => 1 + (jitter ? gauss(rand) * jitter : 0);
  const tokens = {};
  for (const { story, tokens: list } of world.segments) {
    for (const t of list) {
      const level = t.price[i] / t.price[WARMUP];
      const marketCap = t.cap * level * wobble();
      const volume24h = t.volume[i] * wobble();
      const change = (back) => (t.price[i] / t.price[i - back] - 1) * 100;
      const thin = t.thinRank < keyframes(story.thin, day);
      const dormant = t.dormantRank < keyframes(story.dormant, day);
      const liquidity = (thin ? t.thinLiquidity : Math.max(62_000, t.cap * story.depth * t.depthNoise * keyframes(story.liquidity, day) * Math.sqrt(level))) * wobble();
      const onchainVolume = dormant ? t.quietVolume : Math.max(1_500, volume24h * 0.45);
      const trades = dormant ? Math.floor(t.quietVolume / 220) : Math.max(8, Math.round(onchainVolume / 240));
      tokens[t.id] = {
        id: t.id,
        symbol: t.symbol,
        name: t.name,
        rank: null,
        mint: null,
        marketCap,
        volume24h,
        change24h: change(1),
        change7d: change(7),
        change30d: change(30),
        onchain: {
          liquidity,
          volume24h: onchainVolume,
          marketCap,
          supplyValue: marketCap,
          topPool: null,
          topPoolName: null,
          trades24h: trades,
          traders24h: Math.round(trades / 3.4),
        },
        history: { volumes: t.volume.slice(i - 30, i + 1) },
      };
    }
  }
  const ids = (list) => list.map((t) => t.id).sort((a, b) => tokens[b].marketCap - tokens[a].marketCap);
  const universeIds = ids(world.segments.flatMap((s) => s.tokens));
  const segments = world.segments
    .filter((s) => s.key !== 'core')
    .map((s) => ({
      key: s.key,
      name: s.name,
      categories: [{ id: `sample-${s.key}`, name: `Sample ${s.name}` }],
      unresolved: s.key === 'infra' ? ['sample-unlisted-category'] : [],
      tokenIds: ids(s.tokens),
    }));
  return {
    collectedAt: collectedAt.toISOString(),
    source: 'sample',
    universe: {
      category: { id: 'sample-universe', name: 'Sample Solana universe' },
      tokenCount: universeIds.length,
      withMint: 0,
      withOnchain: universeIds.length,
      excludedCounts: {},
      excludedSample: [],
    },
    tokens,
    universeIds,
    segments,
    // One deliberately unresolved entry, so the UI's handling of it can be seen.
    unresolved: [{ segment: 'Infrastructure', match: 'sample-unlisted-category' }],
    warnings: [],
    stats: { apiCalls: 0, cacheHits: 0, retries: 0, durationMs: 0 },
  };
}

const WATCHES = [
  { key: 'gaming', daysAgo: 18, note: 'Volume and liquidity fell together after the season ended. Checking top pools and treasury flows.' },
  { key: 'depin', daysAgo: 9, note: 'Liquidity starting to slip. Asking funded teams for pool and user numbers.' },
  { key: 'lending', daysAgo: 12, note: 'Depth sits in very few names. Re-check after the next grant round.' },
];

/** Rebuilds the demo store from scratch: 30 days of snapshots plus a seeded watchlist. */
export function seedDemo(config, { now = new Date(), store = null } = {}) {
  if (!config.demo) throw new Error('seedDemo only runs in demo mode');
  const target = store ?? createStore(config.dataDir);
  fs.rmSync(path.join(config.dataDir, 'snapshots'), { recursive: true, force: true });
  fs.rmSync(path.join(config.dataDir, 'watch.json'), { force: true });
  const world = createWorld(loadSegments(config.segmentsPath));
  const anchor = now.getTime() - 5 * 60_000;
  const watches = [];
  for (let day = -HISTORY_DAYS; day <= 0; day += 1) {
    const at = new Date(anchor + day * DAY);
    const record = target.save(
      buildSnapshot({ dataset: demoDataset(world, day, at), previous: target.latest(), reference: target.reference(at), now: at, mode: 'demo' }),
    );
    for (const w of WATCHES) if (-w.daysAgo === day) watches.push({ ...w, record, at });
  }
  for (const w of watches) target.addWatch(w.key, w.note, { record: w.record, now: w.at });
  return target;
}

/** A demo refresh steps the story one day further, so that new flags and alerts keep appearing. */
export function nextDemoDataset(store, { segmentsPath = path.join(ROOT, 'config/segments.json'), now = new Date() } = {}) {
  const taken = Math.max(0, store.list().length - HISTORY_DAYS);
  const day = Math.min(FUTURE, taken);
  return demoDataset(createWorld(loadSegments(segmentsPath)), day, now, { jitter: 0.004, seed: taken });
}
