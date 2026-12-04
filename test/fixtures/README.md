# CoinGecko fixtures

Trimmed copies of real CoinGecko API responses captured on 4 Dec 2026, used by the tests and the
local mock server. API keys are not part of any response and were checked for before saving.

Data by CoinGecko API.

| File | Endpoint | Trimmed to |
|---|---|---|
| `categories-list.json` | `/coins/categories/list` | the categories used by the config, plus two others |
| `categories.json` | `/coins/categories` | same set, `content` text emptied |
| `markets/<category>.json` | `/coins/markets?category=…&price_change_percentage=24h,7d,30d` | a set of about 110 coins, plus a few non-Solana members |
| `coins-list.json` | `/coins/list?include_platform=true` | the same coins |
| `onchain-tokens-multi.json` | `/onchain/networks/solana/tokens/multi/{addresses}?include=top_pools` | their Solana mints |
| `market-chart/<id>.json` | `/coins/{id}/market_chart?days=31&interval=daily` | one file per coin |
| `onchain-pools.json` | `/onchain/networks/solana/pools?page=1` | 3 pools |
| `onchain-dexes.json` | `/onchain/networks/solana/dexes` | 5 DEXes |
