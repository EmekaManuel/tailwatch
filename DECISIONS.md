# Decisions and deviations

Choices made where `BUILD.md` was ambiguous, or where the live API differed from the spec.
Live API checks were made on 4 Dec 2026 with a paid-tier key (500 calls/min). Trimmed sample
responses are in `test/fixtures/`.

## What the API actually returns

| Item | Spec said | API returns | What the code does |
|---|---|---|---|
| `/coins/categories/list` | `category_id` or `id` (unconfirmed) | `category_id`, `name` | Reads `category_id`, falls back to `id` |
| `/coins/categories` | `id`, `name`, ... | As described | No change |
| `tokens/multi` | `last_trade_timestamp` | **Field does not exist** | Requests `include=top_pools` on the same call and uses the top pool's 24h buys + sells and unique traders |
| `tokens/multi` | `total_reserve_in_usd`, `volume_usd.h24`, `market_cap_usd`, `coingecko_coin_id` | Present, numbers as strings; `market_cap_usd` can be null | Parsed to numbers, nulls kept as "missing" |
| `tokens/multi` batch size | 50 on Analyst+ | 51 addresses gives HTTP 400 "maximum 50 addresses allowed" | 50 on Pro, 30 on Demo |
| `market_chart` `interval=daily` | 31 days | 31 midnight points plus one intraday point | The trailing intraday point is dropped |
| `COINGECKO_API_KEY` | `.env` uses `CG_API_KEY` | The supplied `.env` used `COINGECKO_API_KEY` | Both names are accepted; `CG_API_KEY` wins |

## Universe and data cleaning

The raw `solana-ecosystem` category is headed by USDT ($172B) and USDC ($68B) and includes
multichain tokens at their global market caps. Used as is, stablecoin volume would swamp the
benchmark turnover and bridged majors would dominate several segments. So:

- **Universe** = `solana-ecosystem` pages (8 × 250) plus members of configured segment categories that have a Solana mint.
- **Excluded categories** (set in `config/segments.json`): `stablecoins`, `wrapped-tokens`.
- **Mostly-off-Solana tokens** are excluded: market cap of at least $5M and a Solana-side supply value under 5% of it. The value is `fdv_usd` on-chain, or `normalized_total_supply` × CoinGecko price when a mint has no DEX price (OHM has 9.5 tokens on Solana against a $218M cap; BUIDL, with 24% of its cap issued on Solana and no pools, is kept). In the live data this separates LINK, AAVE, SUSHI and PAXG (about 0-1%) from native Solana tokens (about 90% or more).
- Live run on 4 Dec 2026: 2,823 tokens kept; 119 off-Solana (many of them tokenized stocks and funds mostly issued elsewhere), 61 stablecoin and 20 wrapped tokens excluded.

## Scoring model

| Topic | Choice |
|---|---|
| One token's 30-day gain | Capped at +200% inside the market-cap-weighted average. One $0.1M token reporting +2,872,366% turned Pump.fun's weighted change into +216% while 83% of its tokens were down more than 20% |
| History coverage | Share of the segment's market cap covered by tokens with 30 days of history |
| Dormant share | Among tokens with on-chain data: no trade in the top pool in 24h, or under $1k of on-chain 24h volume |
| Benchmark | The whole universe, with the two relative components dropped and weights renormalised. Its volume trend uses every token with history |
| Ecosystem score | The benchmark's health score |
| Liquidity change | Compares only tokens present in both snapshots, so membership changes do not look like liquidity leaving |
| "About 7 days ago" | The snapshot nearest to 7 days old, accepted only between 3.5 and 10.5 days old |
| Flag confidence | The segment's confidence, lowered to Low when the component rests on fewer than 5 samples |
| Trend | Improving at +5 or more, Worsening at -5 or less, otherwise Stable |
| Saturated ramps | On live data about 70% of tokens are dormant or thin, so those components sit at or near full stress for most segments. The spec's starting ramps are kept, and the Methodology page says so |

## Solana attestation

| Topic | Choice |
|---|---|
| What is hashed | The whole snapshot record except its `attestation` block, which is written afterwards |
| Canonical form | Sorted keys; integers as integers; other numbers at 12 fixed decimals, so very small prices and ratios are not flattened to zero |
| Verify | Recomputes the hash from the stored file, reads the memo from the transaction, and also checks the recorded signer |
| Retry | A refresh attests the new snapshot and up to 4 older unattested ones. A transaction that was sent but not confirmed is checked before anything is re-sent |
| Devnet airdrop | On 4 Dec 2026 `api.devnet.solana.com` answered airdrops with `410 Gone: The RPC faucet is closed on this cluster`. The app still tries, then asks you to fund the address at https://faucet.solana.com |

## Server and interface

| Topic | Choice |
|---|---|
| Routes beyond the spec | `POST /api/attest`, `GET /api/refresh` (progress) and `GET /api/methodology` |
| Refresh | `POST /api/refresh` answers 202 and runs in the background; `?wait=1` waits. A 30s cooldown (`REFRESH_COOLDOWN_SECONDS`) guards the call budget |
| Safety | Binds to 127.0.0.1; writes from another origin are refused; `READ_ONLY=1` refuses all writes; strict content security policy |
| Token table | Shows 24h trades in the top pool in place of a last-trade time, which the snapshot does not hold |
| Extra files | `src/refresh.js`, `src/insights.js`, `src/notices.js`, and the interface modules below |
| Extra settings | `SOLANA_ATTEST`, `DATA_DIR`, `CG_BASE_URL`, `CG_PER_MINUTE`, `UNIVERSE_PAGES`, `SEGMENT_PAGES`, `HISTORY_TOP_N`, `MAX_ONCHAIN_TOKENS`, `SEGMENTS_FILE` |

## Demo mode

| Topic | Choice |
|---|---|
| Attribution | A "SAMPLE DATA" chip replaces "Data by CoinGecko API", because none of it is CoinGecko data. No CoinGecko token links |
| History | 31 daily snapshots, reseeded on every start, with three segments already on the watchlist |
| Refresh | Moves the story forward one day; only the newest snapshot is attested |
| Solana | Devnet only, never mainnet |

## Interface redesign

| Topic | Choice |
|---|---|
| Modules | `app.js` (boot, routing, keys), `core.js` (state), `ui.js` (components), `charts.js`, `shell.js` (frame and banners), `overlay.js` (focus trap), `actions.js`, and one file per view. Still plain ES modules with no build step |
| Type | Geist and Geist Mono, self-hosted in `public/fonts/` under the OFL. `src/server.js` serves `.woff2` with a long cache |
| Radar motif | A small sweep with one blip per segment sits in the header. The heatmap is the main reading surface |
| Status | Four shapes (circle, half circle, triangle, square) plus a word, so it reads in greyscale |
| Segment sheet | Four tabs (Overview, Flags, Indicators, Tokens). It carries its own sample bar, disclaimer and attribution, because it covers the page's |
| Alerts | The latest alerts first, then earlier ones rebuilt from each segment's history |
| Heatmap tooltips | The driving component comes from the segment detail, fetched on demand and cached per snapshot |
| Reading and share text | `/api/latest` gained `insights` and `share`, computed on the server from the same snapshot |
| Printed brief | `src/brief.js` renders a white report with a masthead and a running footer; sample briefs are never attributed to CoinGecko |
| Stop watching | Asks first, because the baseline is discarded |
| Social card | `public/og.png` carries no data. `og:image` is a relative path: set an absolute URL if the app is hosted |

## Setup

- **`CG_PLAN` defaults to `pro`.** Set `CG_PLAN=demo` for a Demo key.
- **GitHub repository is private** until you choose to publish it.
- **Audit warnings:** `@solana/web3.js@1` pulls in `jayson`, `stream-json` and `uuid` versions with moderate advisories. The only fix offered is the breaking v3 line, and the spec pins v1. The RPC client only parses responses from the configured Solana RPC.
