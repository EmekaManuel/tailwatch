// A local stand-in for the CoinGecko Pro API, serving the responses captured in test/fixtures/.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const FIXTURES = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
const read = (...parts) => JSON.parse(fs.readFileSync(path.join(FIXTURES, ...parts), 'utf8'));
const optional = (...parts) => {
  try {
    return read(...parts);
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
};

/**
 * `hostile` makes the server repeat the caller's key back, in successful bodies and in errors,
 * so tests can show that it still never leaves the client.
 * `failChartFor` answers 400 for those coin ids.
 */
export async function mockCoinGecko({ apiKey, header = 'x-cg-pro-api-key', hostile = false, failChartFor = [] } = {}) {
  const requests = [];

  function route(url, sentKey) {
    const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
    const at = parts.join('/');
    if (at === 'coins/categories/list') return read('categories-list.json');
    if (at === 'coins/categories') return read('categories.json');
    if (at === 'coins/list') return read('coins-list.json');
    if (at === 'coins/markets') {
      const perPage = Number(url.searchParams.get('per_page') ?? 100);
      const page = Number(url.searchParams.get('page') ?? 1);
      const rows = optional('markets', `${path.basename(url.searchParams.get('category') ?? '')}.json`) ?? [];
      const slice = rows.slice((page - 1) * perPage, page * perPage);
      return hostile ? slice.map((r, i) => (i === 0 ? { ...r, name: `${r.name} ${sentKey}` } : r)) : slice;
    }
    if (parts[0] === 'coins' && parts[2] === 'market_chart') {
      if (failChartFor.includes(parts[1])) return { status: 400 };
      return optional('market-chart', `${path.basename(parts[1])}.json`) ?? { status: 404 };
    }
    if (at.startsWith('onchain/networks/solana/tokens/multi/')) {
      const wanted = new Set(parts.at(-1).split(','));
      const all = read('onchain-tokens-multi.json');
      const data = all.data.filter((d) => wanted.has(d.attributes.address));
      const pools = new Set(data.flatMap((d) => (d.relationships?.top_pools?.data ?? []).map((p) => p.id)));
      return { data, included: (all.included ?? []).filter((i) => pools.has(i.id)) };
    }
    return { status: 404 };
  }

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const sentKey = req.headers[header];
    requests.push({ path: url.pathname, query: url.search, key: sentKey });
    const reply = (status, body) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    const echo = hostile ? ` you sent ${JSON.stringify(req.headers)}` : '';
    if (apiKey && sentKey !== apiKey) return reply(401, { error: `invalid key.${echo}` });
    const body = route(url, sentKey);
    if (!Array.isArray(body) && body.status) return reply(body.status, { error: `request refused.${echo}` });
    return reply(200, body);
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    requests,
    close: () => new Promise((resolve) => {
      server.closeAllConnections();
      server.close(resolve);
    }),
  };
}
