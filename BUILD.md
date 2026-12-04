# Chain Health Radar — Build Spec

> An early-warning radar for the Solana ecosystem. It reads CoinGecko API market and on-chain DEX data, flags the segments that look like they are weakening, and tracks whether they recover. It writes each snapshot's fingerprint to Solana so that anyone can check what was flagged and when.
>
> **Hackathon:** Long Tail, a CoinGecko API hackathon on Solana (Superteam Earn). Build window 1–15 Dec 2026; submissions close **15 Dec 2026, 23:59 UTC**; results 22 Dec.
> **Target track:** Analytics, data and media. A secondary angle (an optional alert agent) fits the AI agents track.

---

## 1. Why this wins

| What judges are likely to reward | How Chain Health Radar answers it |
|---|---|
| Real use of CoinGecko data, beyond reskinning a starter recipe | It joins five endpoint families (markets, categories, coin platforms, market charts, on-chain token data) into new metrics that no single endpoint gives you |
| The "long tail" theme | It scores hundreds of small Solana tokens, not just the top 20. Thin liquidity and dormant tokens are first-class signals |
| A working product that uses Solana | Snapshots are hashed and attested through the Solana Memo program, with a `verify` command and a "Verified on Solana" badge |
| Real users | Grant programs, ecosystem teams, DAOs and researchers get a "where should we look next?" list, plus investigation briefs they can export |
| Honesty and rigour | Every flag is labelled an **indicator, not proof**, carries a confidence level, and lists what to check on-chain |

**One-line pitch:** *"A smoke detector for the Solana ecosystem. It tells grant programs which corners are getting quiet before they go dark, and keeps a tamper-proof record of what it saw."*

---

## 2. Hard requirements (from the hackathon)

- [ ] It is a working product that **uses Solana**. Here that means Memo attestations, plus Solana mints and Solana DEX data.
- [ ] Every screen that shows data carries the text **"Data by CoinGecko API"**.
- [ ] **No leaked API keys.** Entries with leaked keys are disqualified. Keys stay server-side and are read from `.env`. `.env` is listed in `.gitignore`. A pre-commit or CI grep checks for keys.
- [ ] It is not a starter recipe with a new skin.
- [ ] It is submitted on Superteam Earn before 15 Dec, 23:59 UTC.
- [ ] Get the free Analyst plan key through the hackathon's Tally form. It includes REST and WebSocket access until 31 Dec.

> Note: the track names and the attribution and no-leaked-keys rules come from a Solana Compass write-up of the listing. Re-read the Superteam Earn page before you submit, in case the rules changed.

---

## 3. Users and core jobs

1. **Grant program manager:** "Which Solana segments are losing momentum, so I know where to put the next round or where to dig?"
2. **Ecosystem or BD lead:** "Is the DePIN or gaming cohort we backed recovering since we stepped in?"
3. **Community or DAO researcher:** "Give me an evidence-backed brief I can post, with the caveats built in."

Core loop: **Scan → Flag → Investigate → Watch → See whether it improved.**

---

## 4. Data sources (CoinGecko API)

Base URL for Pro or Analyst: `https://pro-api.coingecko.com/api/v3`, with header `x-cg-pro-api-key`.
Base URL for Demo: `https://api.coingecko.com/api/v3`, with header `x-cg-demo-api-key`.

| Purpose | Endpoint | Key fields |
|---|---|---|
| Category ids and names | `GET /coins/categories/list` | `category_id`, `name` *(confirm the field names on first call)* |
| Category-level market cap and volume | `GET /coins/categories` | `id`, `name`, `market_cap`, `market_cap_change_24h`, `volume_24h`, `top_3_coins_id` |
| Coins in a category | `GET /coins/markets?vs_currency=usd&category=<id>&per_page=250&page=N&price_change_percentage=24h,7d,30d` | `id`, `symbol`, `market_cap`, `total_volume`, `price_change_percentage_{24h,7d,30d}_in_currency`, `market_cap_rank` |
| Solana mint addresses | `GET /coins/list?include_platform=true` | `platforms.solana` |
| 30-day daily history | `GET /coins/{id}/market_chart?vs_currency=usd&days=31&interval=daily` | `prices`, `market_caps`, `total_volumes` |
| On-chain liquidity and activity | `GET /onchain/networks/solana/tokens/multi/{addr,addr,...}` (50 addresses on Analyst+, 30 on Demo) | `total_reserve_in_usd`, `volume_usd.h24`, `market_cap_usd`, `last_trade_timestamp`, `coingecko_coin_id` |
| *(optional)* DEX-level concentration | `GET /onchain/networks/solana/pools?page=N`, `/onchain/networks/solana/dexes` | `reserve_in_usd`, `volume_usd.h24`, `relationships.dex` |

**Rate limits:** Analyst allows 500 calls per minute and Demo about 30. Throttle to 300/min (Pro) or 25/min (Demo). Retry on 429 or 5xx with backoff, and honour `retry-after`. Cache on disk: 10 minutes for market data, 6 hours for charts, 24 hours for lists.

**Call budget per refresh** (defaults): about 8 universe pages, 11 segments × up to 4 pages, 1 coin list, about 40 on-chain batches, and history for the top 8 coins in each segment (cached for 6 hours). That is roughly 100–200 calls, comfortably inside Analyst limits.

---

## 5. Domain model

- **Universe:** all coins in the `solana-ecosystem` category (top N pages by market cap), plus any coin with a `platforms.solana` mint.
- **Segment:** a configurable group of CoinGecko categories intersected with the universe, for example "DeFi on Solana" = (DeFi category) ∩ (Solana). Configure segments in `config/segments.json`. Each `match` entry can be a category **id or exact name**, resolved against `/coins/categories/list`. Unresolved entries are shown in the UI and skipped, so you never hard-fail on a wrong slug.
- **Default segments:** Memecoins, Pump.fun launches, DeFi, DEX & AMMs, Lending, Liquid staking, AI & agents, DePIN, Gaming, RWA, Infrastructure.
- **Benchmark:** the whole Solana universe, scored with the same functions. Segments are judged both in absolute terms and relative to it.

---

## 6. Health model (the core IP)

Each segment gets four **indicators**. Each indicator is built from weighted components. Each component maps a raw metric to a **stress** value from 0 to 1 with a linear ramp. Components with missing data are dropped and their weight is spread over the rest, and that coverage is reported.

`ramp(x, lo, hi)` = 0 at `lo` and 1 at `hi`, clamped.

### 6.1 Value erosion: "the segment's tokens are losing market value"
| Component | Metric | Stress ramp | Weight |
|---|---|---|---|
| Absolute drawdown | market-cap-weighted 30-day price change | 0% → −40% | 0.35 |
| Relative weakness | segment 30-day change minus the benchmark's | 0 → −25 percentage points | 0.35 |
| Breadth | share of tokens down more than 20% over 30 days | 25% → 75% | 0.30 |

### 6.2 Activity drying up: "trading activity is fading"
| Component | Metric | Stress ramp | Weight |
|---|---|---|---|
| Volume trend | average of the last 7 days ÷ average of days 8–30, summed over the top-N coins (from `market_chart`) | 1.0 → 0.4 | 0.45 |
| Relative turnover | (segment 24h volume ÷ market cap) ÷ benchmark turnover | 1.0 → 0.3 | 0.25 |
| Dormant share | share of tokens with no on-chain trade in 24h, or 24h volume under $1k | 10% → 50% | 0.30 |

### 6.3 Liquidity concentration: "liquidity is pooling in a few projects"
| Component | Metric | Stress ramp | Weight |
|---|---|---|---|
| Liquidity HHI | HHI of `total_reserve_in_usd` across segment tokens | 0.15 → 0.50 | 0.50 |
| Top-3 liquidity share | share of liquidity held by the top 3 tokens | 60% → 95% | 0.25 |
| Volume HHI | HHI of `total_volume` | 0.15 → 0.50 | 0.25 |

Also show the **effective number of projects** (1 ÷ HHI). It is the most readable form of this metric: "liquidity behaves as if only 2.3 projects exist".

### 6.4 Liquidity depth: "the long tail is getting thin"
| Component | Metric | Stress ramp | Weight |
|---|---|---|---|
| Thin-token share | share of tokens with on-chain liquidity under $50k | 20% → 70% | 0.35 |
| Depth ratio | median of liquidity ÷ market cap | 2% → 0.2% | 0.35 |
| Liquidity change | total segment liquidity versus the snapshot about 7 days ago | 0% → −40% | 0.30 (dropped until history exists) |

### 6.5 Rolling up
- Indicator score = `round(100 × (1 − stress))`.
- Segment **Health Score** = weighted mean of the available indicators: Value 0.30, Activity 0.30, Concentration 0.20, Depth 0.20.
- **Status:** 70 or above is Healthy, 50–69 Watch, 35–49 Weakening, below 35 Stressed.
- **Confidence:** High when there are at least 15 tokens, at least 60% on-chain coverage and at least 50% history coverage. Medium when there are at least 8 tokens and at least 30% on-chain coverage. Otherwise Low. Show this beside every score.
- **Trend:** the score change against the snapshot nearest to 7 days ago, labelled Improving, Stable or Worsening at ±5 points.
- Keep every threshold in one exported `THRESHOLDS` object. The Methodology page must show them.

### 6.6 Flags and alerts
- A **flag** fires when any component's stress is 0.6 or higher. Each flag has:
  - a plain-English observation, e.g. *"7-day trading volume for the top 8 DePIN tokens is 46% below their prior-3-week average."*
  - its **"Could mean"** list: several neutral hypotheses, e.g. a rotation to other sectors, a market-wide drawdown, a single large project unwinding, or wash-volume ending.
  - its **"Check on-chain"** list: concrete next steps, e.g. unique wallets and transactions in the top pools, DEX pool migrations, team or treasury wallet flows, and the project's social or dev activity.
  - its **confidence** level and the **evidence numbers**.
- An **alert** is a flag that is new since the previous snapshot, or a status change. Show it in the Alerts feed.

### 6.7 Language rules
Never write "is dying", "rug" or "proven". Use "indicator", "may suggest", "worth investigating". The UI carries a persistent banner: *"Market signals from CoinGecko API are indicators, not proof of on-chain activity or project health."*

---

## 7. Solana integration: attested snapshots

1. After each refresh, build a canonical snapshot JSON with sorted keys and fixed decimals, then take its **SHA-256**.
2. Send a transaction to the **SPL Memo program** (`MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr`) with the memo text `chr:v1:<snapshotId>:<sha256>`.
3. Default to **devnet**. On first run, auto-generate a keypair in `data/` (git-ignored) and request an airdrop. Support mainnet through `SOLANA_CLUSTER=mainnet-beta` and a funded keypair.
4. Store the transaction signature with the snapshot. The UI shows "✓ Attested on Solana" and links to Solana Explorer (with `?cluster=devnet` on devnet).
5. `npm run verify -- <snapshotId>` recomputes the hash from the stored file, fetches the transaction, parses the memo and prints MATCH or MISMATCH. The UI has a Verify button that calls `/api/verify/:id`.

**Why it matters (put this in the pitch):** grant committees can prove *when* a weakness was visible and that the historical record was not edited after the fact.

**Stretch goals** (only if time allows):
- **Solana Action / Blink:** "Subscribe to alerts for segment X", or "Fund this segment's grant pool", from the segment card.
- Publish segment scores to a tiny Anchor program PDA so other programs can read them on-chain.

---

## 8. Product surface

### Dashboard (`/`)
- **Header:** the ecosystem Health Score, counts by status, last refresh time, the attestation badge, the "Data by CoinGecko API" label and the indicators-not-proof banner.
- **Radar heatmap:** segments as rows and the four indicators as columns, coloured by score, sorted worst first. Click a row to open it.
- **Segment cards:** score, status pill, confidence, a 7-day trend arrow, a sparkline of past scores, and the top flag in one line.
- **Alerts feed:** new flags and status changes since the last snapshot.

### Segment detail (a drawer or `/segment/:key`)
- A radar (spider) chart of the four indicators, plus the benchmark overlaid.
- An indicator breakdown: each component's raw value, benchmark, stress bar and plain-English evidence.
- **Concentration bar:** liquidity share per token (top 10 plus "rest"), and the effective number of projects.
- **Token table:** name, market cap, 7d and 30d change, volume trend, on-chain liquidity, liquidity ÷ market cap, last trade and a "thin" badge. Sortable. Each row links to the CoinGecko coin page.
- Flags with their Could mean and Check on-chain lists.
- **Watch button:** "Mark as investigating" with a note. This stores the date flagged and the baseline score.
- A score history chart with flag markers.

### Watchlist (`/watch`)
- Each watched segment shows its baseline score at flag time, the current score, the change, and days since flagged. Its verdict is **Improving**, **No change** or **Deteriorating**. This is the "tracks whether conditions improve" feature, so make it prominent.

### Briefs
- "Export brief" produces a Markdown or printable page for one segment or the whole ecosystem. It covers the summary, the flags with evidence, the caveats, the on-chain checks, the attestation link and the attribution. Add CSV export of the token table.

### Methodology (`/methodology`)
- All formulas, thresholds and weights, plus data sources, refresh cadence, known limits and the indicators-not-proof statement.

### Visual direction
- Dark "radar console" look: deep navy background, one accent colour, and a status scale (green, amber, orange, red) that is also readable without colour (icons and labels).
- Monospace numbers, generous whitespace, no chart junk. It must look great in a 2-minute demo video and in a single screenshot on X.

---

## 9. Architecture

```
chain-health-radar/
├─ src/
│  ├─ config.js        env + defaults (no dotenv dependency needed)
│  ├─ coingecko.js     client: auth header, throttle, retry, disk cache
│  ├─ collect.js       universe → segments → mints → on-chain → history  ⇒ dataset
│  ├─ metrics.js       pure helpers: ramp, median, weightedMean, hhi, topShare, windowRatio
│  ├─ score.js         indicators, components, THRESHOLDS, flags, confidence  (pure)
│  ├─ snapshot.js      persist snapshots, history, trend, alerts diff, watchlist
│  ├─ attest.js        canonical hash, Memo tx, verify
│  ├─ brief.js         markdown brief generator
│  ├─ demo.js          synthetic dataset generator for DEMO=1 (clearly labelled)
│  ├─ server.js        node:http server, JSON API, static files, optional scheduler
│  └─ cli.js           refresh | attest | verify | brief
├─ public/             index.html, app.js, styles.css (vanilla JS, SVG charts)
├─ config/segments.json
├─ data/               snapshots/, cache/, watch.json, keypair  (git-ignored)
├─ test/               node:test unit + e2e against a mock CoinGecko server
├─ .env.example        CG_API_KEY=, CG_PLAN=pro|demo, SOLANA_CLUSTER=devnet, ...
├─ README.md  SUBMISSION.md  DEMO_SCRIPT.md
```

- **Runtime:** Node 20 or later, ESM. Dependencies: `@solana/web3.js@1` and `bs58` only. No frontend framework, which means a fast build, nothing to break, and easy hosting.
- **API routes:** `GET /api/latest`, `GET /api/history`, `GET /api/segment/:key`, `POST /api/refresh`, `GET|POST|DELETE /api/watch`, `GET /api/verify/:id`, `GET /api/brief/:key?format=md`, `GET /api/export/:key.csv`.
- **The browser never sees the API key.** All CoinGecko calls go through the server.
- **Demo mode (`npm run demo`):** a seeded synthetic dataset, so judges can click around without a key. Every screen shows a **"SAMPLE DATA, not real market data"** banner, and this mode must not show the CoinGecko attribution as if the data were real.
- **Deployment:** Render, Railway or Fly (needs a persistent disk for `data/`), or a VPS. Set the key as an environment secret.

---

## 10. Build plan (about 10 days)

| Day | Deliverable |
|---|---|
| 1 | Claim the Analyst key. Write the client and cache. Log real responses for every endpoint and confirm the field names |
| 2 | `collect.js` end to end. Category resolution by name or id. Mint mapping and on-chain batches |
| 3 | `metrics.js` + `score.js` with unit tests (each component, renormalisation, HHI edge cases) |
| 4 | Snapshots, trend, alerts diff, watchlist, CLI |
| 5 | Solana Memo attestation + verify on devnet |
| 6–7 | Dashboard, heatmap, segment drawer, charts |
| 8 | Watchlist page, briefs, CSV, methodology page, demo mode |
| 9 | Calibrate thresholds on real data (are the statuses sensible?), polish, deploy |
| 10 | README, SUBMISSION.md, 2-minute demo video, X thread, submit **before 15 Dec, 23:59 UTC** |

---

## 11. Testing and quality bar

- Unit tests for every metric and component. Include missing-data paths, single-token segments and all-zero volume.
- An e2e test that runs the full pipeline against a local mock CoinGecko server with fixture responses shaped like the real API, and asserts on the snapshot schema.
- A test that the key never appears in any HTTP response, log line or file under `data/`.
- A CI or pre-commit grep that fails on strings that look like a CoinGecko key.
- A manual check that the heatmap ranking matches intuition on real data. Write down calibration changes in the methodology.

---

## 12. Submission kit

- **README:** what it is, a screenshot, a 60-second quickstart (`cp .env.example .env && npm i && npm start`), the methodology summary, how Solana is used, the limits.
- **SUBMISSION.md:** the track, the problem, the solution, the CoinGecko endpoints used, the Solana integration, the users, what's novel, what's next.
- **Demo video (2 minutes):** hook (10s) → the heatmap shows the worst segment (20s) → drill into evidence and caveats (30s) → mark as investigating, then the watchlist shows improvement over time (25s) → attestation, Explorer and verify MATCH (20s) → close on who it's for (15s).
- **X thread:** a screenshot of the heatmap, one surprising real finding (stated as an indicator), the attestation proof, and a tag for @coingecko and @SuperteamEarn.

---

## 13. Known limits (state them openly)

- CoinGecko category membership is curated and incomplete. Segments are only as good as the categories.
- Price change is used as a proxy for market-cap change. Supply changes and unlocks can distort it.
- DEX reserves do not include CEX liquidity or order books.
- The volume trend covers only the top-N coins per segment, to keep the call budget down.
- Thresholds are judgement-based starting points. They can be configured and are documented.
- These are market indicators. They cannot see users, revenue, developer activity or treasury health.
