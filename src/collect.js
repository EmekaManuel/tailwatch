// Builds the dataset: universe → segments → Solana mints → on-chain token data → 30-day history.
import { isSolanaAddress } from './coingecko.js';

/**
 * Data-cleaning rules. A large token whose Solana-side supply is worth under 5% of its global
 * market cap mostly lives on another chain (bridged LINK or AAVE, say). Its global market cap
 * would swamp a Solana segment and make its Solana liquidity look vanishingly thin.
 */
export const UNIVERSE_RULES = {
  bridgedMinSupplyShare: 0.05,
  bridgedMinMarketCap: 5_000_000,
};

const PER_PAGE = 250;
const EXCLUDE_PAGES = 4;
const CONCURRENCY = 6;
const HOUR = 3_600_000;

const num = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export async function pool(items, size, worker) {
  const results = new Array(items.length);
  let next = 0;
  async function run() {
    while (next < items.length) {
      const i = next++;
      results[i] = await worker(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, run));
  return results;
}

/** Match configured entries against /coins/categories/list by id, or exact name (case-insensitive). */
export function resolveSegments(categoriesList, config) {
  const entries = categoriesList.map((c) => ({ id: c.category_id ?? c.id, name: String(c.name ?? '').trim() }));
  const byId = new Map(entries.map((c) => [c.id, c]));
  const byName = new Map(entries.map((c) => [c.name.toLowerCase(), c]));
  const find = (match) => byId.get(match) ?? byName.get(String(match).trim().toLowerCase()) ?? null;

  const unresolved = [];
  const resolveList = (matches, segment) => {
    const found = [];
    for (const match of matches) {
      const category = find(match);
      if (!category) unresolved.push({ segment, match });
      else if (!found.some((f) => f.id === category.id)) found.push(category);
    }
    return found;
  };

  const universe = find(config.universe.category);
  const exclude = resolveList(config.universe.exclude ?? [], 'universe exclusions');
  const segments = config.segments.map((s) => {
    const categories = resolveList(s.match, s.name);
    return {
      key: s.key,
      name: s.name,
      categories,
      unresolved: s.match.filter((m) => !find(m)),
    };
  });
  if (!universe) unresolved.push({ segment: 'universe', match: config.universe.category });
  return { universe, exclude, segments, unresolved };
}

export function marketToken(row, mint = null) {
  const positive = (v) => (num(v) > 0 ? num(v) : null);
  return {
    id: row.id,
    symbol: String(row.symbol ?? '').toUpperCase(),
    name: String(row.name ?? row.id),
    rank: num(row.market_cap_rank),
    price: positive(row.current_price),
    marketCap: positive(row.market_cap),
    volume24h: num(row.total_volume),
    change24h: num(row.price_change_percentage_24h_in_currency ?? row.price_change_percentage_24h),
    change7d: num(row.price_change_percentage_7d_in_currency),
    change30d: num(row.price_change_percentage_30d_in_currency),
    mint,
    onchain: null,
    history: null,
  };
}

export function onchainRecord(item, poolsById = new Map()) {
  const a = item.attributes ?? {};
  const poolId = item.relationships?.top_pools?.data?.[0]?.id ?? null;
  const top = poolId ? poolsById.get(poolId)?.attributes : null;
  const day = top?.transactions?.h24 ?? null;
  const buys = num(day?.buys);
  const sells = num(day?.sells);
  return {
    liquidity: num(a.total_reserve_in_usd),
    volume24h: num(a.volume_usd?.h24),
    marketCap: num(a.market_cap_usd),
    supplyValue: num(a.fdv_usd),
    supply: num(a.normalized_total_supply),
    topPool: top?.address ?? null,
    topPoolName: top?.name ?? null,
    trades24h: buys === null && sells === null ? null : (buys ?? 0) + (sells ?? 0),
    traders24h: num(day?.unique_traders),
  };
}

/** Daily volumes from market_chart. The trailing intraday point is dropped. */
export function dailyVolumes(chart) {
  const points = (chart?.total_volumes ?? []).filter((p) => Array.isArray(p) && num(p[1]) !== null);
  if (points.length >= 2 && points.at(-1)[0] - points.at(-2)[0] < 23 * HOUR) points.pop();
  return points.slice(-31).map((p) => num(p[1]));
}

/** Value of the supply that exists on Solana: from the chain, or supply × price when it has no on-chain price. */
export function solanaSupplyValue(token) {
  const { supplyValue, supply } = token.onchain ?? {};
  if (supplyValue > 0) return supplyValue;
  return supply > 0 && token.price > 0 ? supply * token.price : null;
}

export function isMostlyElsewhere(token, rules = UNIVERSE_RULES) {
  if (!token.marketCap || token.marketCap < rules.bridgedMinMarketCap) return false;
  const value = solanaSupplyValue(token);
  return value !== null && value / token.marketCap < rules.bridgedMinSupplyShare;
}

const byMarketCap = (tokens) => (a, b) => (tokens[b]?.marketCap ?? 0) - (tokens[a]?.marketCap ?? 0) || a.localeCompare(b);

export async function collect({ client, config, segmentsConfig, onProgress = () => {}, log = () => {}, now = () => new Date() }) {
  const startedAt = Date.now();
  const before = client.stats();
  const warnings = [];
  const warn = (message) => {
    warnings.push(message);
    log(`warning: ${message}`);
  };
  const progress = (stage, done = 0, total = 0) => onProgress({ stage, done, total });

  progress('Resolving categories');
  const resolved = resolveSegments(await client.categoriesList(), segmentsConfig);
  if (!resolved.universe) throw new Error(`Universe category "${segmentsConfig.universe.category}" was not found`);
  for (const u of resolved.unresolved) warn(`category "${u.match}" for ${u.segment} was not found and is skipped`);

  async function fetchCategory(category, maxPages) {
    const rows = [];
    for (let page = 1; page <= maxPages; page += 1) {
      const batch = await client.markets({ category, page, perPage: PER_PAGE });
      rows.push(...batch);
      if (batch.length < PER_PAGE) break;
    }
    return rows;
  }

  progress('Loading the Solana universe');
  const universeRows = await fetchCategory(resolved.universe.id, config.universePages);
  if (universeRows.length === 0) throw new Error('The universe category returned no coins');

  progress('Loading Solana mint addresses');
  const mintById = new Map();
  for (const coin of await client.coinsList()) {
    const mint = String(coin.platforms?.solana ?? '').trim();
    if (isSolanaAddress(mint)) mintById.set(coin.id, mint);
  }

  const excludedBy = new Map();
  for (const category of resolved.exclude) {
    for (const row of await fetchCategory(category.id, EXCLUDE_PAGES)) {
      if (!excludedBy.has(row.id)) excludedBy.set(row.id, category.id);
    }
  }

  const categoryIds = [...new Set(resolved.segments.flatMap((s) => s.categories.map((c) => c.id)))];
  const categoryRows = new Map();
  let doneCategories = 0;
  progress('Loading segment categories', 0, categoryIds.length);
  await pool(categoryIds, CONCURRENCY, async (id) => {
    try {
      categoryRows.set(id, await fetchCategory(id, config.segmentPages));
    } catch (err) {
      warn(`segment category "${id}" could not be loaded: ${err.message}`);
      categoryRows.set(id, []);
    }
    progress('Loading segment categories', ++doneCategories, categoryIds.length);
  });

  // Universe = the Solana ecosystem category, plus segment members that have a Solana mint.
  const tokens = {};
  const excluded = new Map();
  function admit(row) {
    if (excludedBy.has(row.id)) {
      excluded.set(row.id, { id: row.id, symbol: String(row.symbol ?? '').toUpperCase(), marketCap: num(row.market_cap), reason: excludedBy.get(row.id) });
      return false;
    }
    tokens[row.id] ??= marketToken(row, mintById.get(row.id) ?? null);
    return true;
  }
  universeRows.forEach(admit);
  const segments = resolved.segments.map((segment) => {
    const ids = new Set();
    for (const category of segment.categories) {
      for (const row of categoryRows.get(category.id) ?? []) {
        if ((tokens[row.id] || mintById.has(row.id)) && admit(row)) ids.add(row.id);
      }
    }
    return { ...segment, tokenIds: [...ids] };
  });

  // On-chain liquidity and activity for every mint in the universe.
  const idsByMint = new Map();
  const withMint = Object.keys(tokens)
    .filter((id) => tokens[id].mint)
    .sort(byMarketCap(tokens))
    .slice(0, config.maxOnchainTokens);
  for (const id of withMint) {
    const mint = tokens[id].mint;
    idsByMint.set(mint, [...(idsByMint.get(mint) ?? []), id]);
  }
  const batches = client.tokenBatches([...idsByMint.keys()]);
  let doneBatches = 0;
  let failedBatches = 0;
  progress('Reading Solana DEX data', 0, batches.length);
  await pool(batches, CONCURRENCY, async (batch) => {
    try {
      const response = await client.tokensMulti(batch);
      const pools = new Map((response.included ?? []).filter((i) => i.type === 'pool').map((i) => [i.id, i]));
      for (const item of response.data ?? []) {
        const record = onchainRecord(item, pools);
        for (const id of idsByMint.get(item.attributes?.address) ?? []) tokens[id].onchain = record;
      }
    } catch (err) {
      failedBatches += 1;
      if (failedBatches <= 3) warn(`an on-chain batch failed: ${err.message}`);
    }
    progress('Reading Solana DEX data', ++doneBatches, batches.length);
  });
  if (failedBatches > 3) warn(`${failedBatches} of ${batches.length} on-chain batches failed`);

  for (const [id, token] of Object.entries(tokens)) {
    if (!isMostlyElsewhere(token)) continue;
    excluded.set(id, { id, symbol: token.symbol, marketCap: token.marketCap, reason: 'mostly-off-solana' });
    delete tokens[id];
  }
  for (const segment of segments) segment.tokenIds = segment.tokenIds.filter((id) => tokens[id]).sort(byMarketCap(tokens));
  const universeIds = Object.keys(tokens).sort(byMarketCap(tokens));

  // 30-day history for the largest tokens in each segment and in the universe.
  const historyIds = [
    ...new Set([universeIds, ...segments.map((s) => s.tokenIds)].flatMap((ids) => ids.slice(0, config.historyTopN))),
  ];
  let doneHistory = 0;
  let failedHistory = 0;
  progress('Loading 30-day history', 0, historyIds.length);
  await pool(historyIds, CONCURRENCY, async (id) => {
    try {
      tokens[id].history = { volumes: dailyVolumes(await client.marketChart(id)) };
    } catch (err) {
      failedHistory += 1;
      if (failedHistory <= 3) warn(`history for ${id} could not be loaded: ${err.message}`);
    }
    progress('Loading 30-day history', ++doneHistory, historyIds.length);
  });
  if (failedHistory > 3) warn(`history failed for ${failedHistory} of ${historyIds.length} coins`);

  const after = client.stats();
  const stats = {
    apiCalls: after.calls - before.calls,
    cacheHits: after.cacheHits - before.cacheHits,
    retries: after.retries - before.retries,
    durationMs: Date.now() - startedAt,
  };
  log(
    `Refresh used ${stats.apiCalls} CoinGecko API calls (${stats.cacheHits} served from cache, ` +
      `${stats.retries} retries) in ${(stats.durationMs / 1000).toFixed(1)}s`,
  );

  const excludedList = [...excluded.values()].sort((a, b) => (b.marketCap ?? 0) - (a.marketCap ?? 0));
  const excludedCounts = {};
  for (const e of excludedList) excludedCounts[e.reason] = (excludedCounts[e.reason] ?? 0) + 1;

  return {
    collectedAt: now().toISOString(),
    source: 'coingecko',
    universe: {
      category: resolved.universe,
      tokenCount: universeIds.length,
      withMint: universeIds.filter((id) => tokens[id].mint).length,
      withOnchain: universeIds.filter((id) => tokens[id].onchain).length,
      excludedCounts,
      excludedSample: excludedList.slice(0, 25),
    },
    tokens,
    universeIds,
    segments,
    unresolved: resolved.unresolved,
    warnings,
    stats,
  };
}
