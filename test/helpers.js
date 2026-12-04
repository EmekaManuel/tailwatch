// Small builders shared by the tests.
let counter = 0;

export function token({ cap = 1_000_000, vol = 100_000, d30 = 0, d7 = 0, liq = 100_000, onVol = 10_000, trades = 50, volumes = null, onchain } = {}) {
  counter += 1;
  const id = `t${counter}`;
  return {
    id,
    symbol: id.toUpperCase(),
    name: `Token ${counter}`,
    mint: `Mint${counter}`,
    marketCap: cap,
    volume24h: vol,
    change24h: 0,
    change7d: d7,
    change30d: d30,
    onchain: onchain === null ? null : { liquidity: liq, volume24h: onVol, trades24h: trades, traders24h: 10, marketCap: cap, supplyValue: cap, topPool: null, topPoolName: null },
    history: volumes ? { volumes } : null,
  };
}

export const flatVolumes = (earlier, recent) => [...Array(24).fill(earlier), ...Array(7).fill(recent)];

export function datasetOf(segments) {
  const tokens = {};
  const out = Object.entries(segments).map(([key, list]) => {
    for (const t of list) tokens[t.id] = t;
    return { key, name: key.toUpperCase(), categories: [{ id: key, name: key }], unresolved: [], tokenIds: list.map((t) => t.id) };
  });
  return {
    collectedAt: '2026-12-04T00:00:00.000Z',
    source: 'coingecko',
    universe: { category: { id: 'solana-ecosystem', name: 'Solana Ecosystem' }, tokenCount: Object.keys(tokens).length, excludedCounts: {}, excludedSample: [] },
    tokens,
    universeIds: Object.keys(tokens),
    segments: out,
    unresolved: [],
    warnings: [],
    stats: { apiCalls: 0, cacheHits: 0, retries: 0, durationMs: 0 },
  };
}
