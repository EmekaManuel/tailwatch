import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveSegments, marketToken, onchainRecord, dailyVolumes, isMostlyElsewhere, solanaSupplyValue } from '../src/collect.js';

const list = [
  { category_id: 'solana-ecosystem', name: 'Solana Ecosystem' },
  { category_id: 'depin', name: 'DePIN' },
  { id: 'gaming', name: 'Gaming (GameFi)' },
];

test('categories resolve by id or exact name; unknown entries are reported, not fatal', () => {
  const out = resolveSegments(list, {
    universe: { category: 'Solana Ecosystem', exclude: ['nope'] },
    segments: [
      { key: 'a', name: 'A', match: ['depin', 'DePIN', 'Gaming (GameFi)'] },
      { key: 'b', name: 'B', match: ['Gam', 'missing-slug'] },
    ],
  });
  assert.equal(out.universe.id, 'solana-ecosystem');
  assert.deepEqual(out.segments[0].categories.map((c) => c.id), ['depin', 'gaming']);
  assert.deepEqual(out.segments[1].categories, []);
  assert.deepEqual(out.segments[1].unresolved, ['Gam', 'missing-slug']);
  assert.equal(out.unresolved.length, 3);
});

test('market rows and on-chain items are normalised, with strings parsed and gaps kept as null', () => {
  const t = marketToken({ id: 'x', symbol: 'x', name: 'X', current_price: 2, market_cap: 0, total_volume: 5, price_change_percentage_30d_in_currency: null });
  assert.equal(t.marketCap, null);
  assert.equal(t.change30d, null);
  assert.equal(t.price, 2);
  const pools = new Map([['p1', { attributes: { address: 'pool', name: 'X / SOL', transactions: { h24: { buys: 3, sells: 4, unique_traders: 5 } } } }]]);
  const r = onchainRecord({ attributes: { total_reserve_in_usd: '12.5', volume_usd: { h24: null }, market_cap_usd: null, fdv_usd: '10', normalized_total_supply: '9.5' }, relationships: { top_pools: { data: [{ id: 'p1' }] } } }, pools);
  assert.deepEqual([r.liquidity, r.volume24h, r.marketCap, r.supplyValue, r.supply, r.trades24h, r.traders24h], [12.5, null, null, 10, 9.5, 7, 5]);
  assert.equal(onchainRecord({ attributes: {} }).trades24h, null);
});

test('the trailing intraday chart point is dropped', () => {
  const H = 3_600_000;
  const days = Array.from({ length: 31 }, (_, i) => [i * 24 * H, i]);
  assert.equal(dailyVolumes({ total_volumes: [...days, [30 * 24 * H + 5 * H, 999]] }).at(-1), 30);
  assert.equal(dailyVolumes({ total_volumes: days }).length, 31);
  assert.deepEqual(dailyVolumes({}), []);
});

test('large tokens that mostly live elsewhere are detected from on-chain supply', () => {
  const token = (marketCap, onchain, price = 1) => ({ marketCap, price, onchain });
  assert.equal(isMostlyElsewhere(token(1e9, { supplyValue: 4e5 })), true, 'bridged');
  assert.equal(isMostlyElsewhere(token(1e9, { supplyValue: 9e8 })), false, 'native');
  assert.equal(isMostlyElsewhere(token(2e8, { supplyValue: null, supply: 9.5 }, 14.7)), true, 'no on-chain price, tiny supply');
  assert.equal(isMostlyElsewhere(token(1.5e9, { supplyValue: 0, supply: 3.7e8 })), false, 'no pools, real issuance');
  assert.equal(isMostlyElsewhere(token(4e6, { supplyValue: 1 })), false, 'small caps are never dropped');
  assert.equal(isMostlyElsewhere(token(1e9, null)), false, 'unknown is kept');
  assert.equal(solanaSupplyValue(token(1, { supply: 0 })), null);
});
