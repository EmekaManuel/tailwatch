# Chain Health Radar

An early-warning radar for the Solana ecosystem. It reads CoinGecko API market and on-chain DEX
data, flags the segments that look like they are weakening, tracks whether they recover, and writes
each snapshot's fingerprint to Solana so that anyone can check what was flagged and when.

![Dashboard on live data: ecosystem health, segment heatmap, the written reading and alerts](docs/dashboard.png)

*Live data, 4 Dec 2026. Data by CoinGecko API.*

> Market signals from CoinGecko API are indicators, not proof of on-chain activity or project health.

**Built for** grant program managers ("which segments are losing momentum?"), ecosystem leads ("is
the cohort we backed recovering?") and researchers ("give me a brief with the caveats built in").

**Core loop:** Scan → Flag → Investigate → Watch → See whether it improved.

## 60-second quickstart

Needs Node 20 or later.

```sh
cp .env.example .env      # add your CoinGecko API key as CG_API_KEY
npm i && npm start        # then open http://127.0.0.1:8787 and press Refresh
```

No key? `npm i && npm run demo` opens the full interface on a seeded synthetic dataset with 30 days
of history. Every screen in that mode says **SAMPLE DATA, not real market data**.

Set `CG_PLAN=demo` if your key is a free Demo key. On a paid plan a first refresh took about 70
seconds and 180 API calls for 2,800 tokens; later refreshes reuse the disk cache. On a Demo key the
client throttles to 25 calls a minute, so expect a first refresh of several minutes.

## What you see

| Screen | What it answers |
|---|---|
| **Radar** | Which of 11 Solana segments look weakest right now, on four indicators, with confidence, a plain-language reading you can copy as a post, and an alerts timeline |
| **Segment detail** | Why: its shape against the benchmark, score history and liquidity concentration; each flag with its value, the benchmark, other possible explanations and what to check on-chain; every indicator component; every token |
| **Watchlist** | Whether the segments you marked as investigating are improving, unchanged or deteriorating since you marked them |
| **Methodology** | Every threshold and weight in use, the cleaning rules, category mapping and limits |
| **Briefs and CSV** | A printable or Markdown brief per segment or for the ecosystem, and the token table as CSV |

Keyboard: `/` or `⌘K` jumps to a segment, `j` `k` and the arrows move through the heatmap, `Enter`
opens, `Esc` closes, `r` refreshes. It also works on a phone, and status is shown by shape and word
as well as colour.

![Segment flags with evidence](docs/segment-evidence.png)

![Watchlist, shown in demo mode on sample data](docs/watchlist.png)

*Watchlist shown in demo mode: sample data, not real market data.*

## How scoring works

Each segment gets four indicators scored 0-100 (higher is healthier). Every component maps a metric
onto a stress level with a straight ramp between two thresholds.

| Indicator | Weight | Components |
|---|---|---|
| Value erosion | 30% | 30-day market-cap-weighted price change; the same against the benchmark; share of tokens down more than 20% |
| Activity drying up | 30% | 7-day ÷ prior 23-day volume; turnover against the benchmark; share of tokens with almost no trading in 24h |
| Liquidity concentration | 20% | Liquidity HHI; top-3 liquidity share; volume HHI |
| Liquidity depth | 20% | Share of tokens under $50k liquidity; median liquidity ÷ market cap; liquidity change over about 7 days |

- **Status:** Healthy 70+, Watch 50-69, Weakening 35-49, Stressed below 35.
- **Flags** appear when a component's stress reaches 0.6. Each says "indicator", gives the evidence
  and benchmark, and lists what to check.
- **Missing data** drops that component and re-weights the rest. It is never counted as zero.
- **Confidence** (High, Medium, Low) reflects token count and how much of the segment has on-chain
  and history data.
- **Benchmark:** the whole Solana universe.
- **Cleaning:** stablecoins and wrapped tokens are excluded, as are large tokens with under 5% of
  their value on Solana. One token's 30-day gain counts for at most +200% in weighted averages.

Segments are mapped to CoinGecko categories in [config/segments.json](config/segments.json).
Thresholds live in [src/score.js](src/score.js), and the Methodology page renders them from there.

### CoinGecko API endpoints used

| Endpoint | Used for |
|---|---|
| `/coins/categories/list` | Resolving segment categories |
| `/coins/markets?category=…` | Universe and segment members, market cap, volume, 24h / 7d / 30d change |
| `/coins/list?include_platform=true` | Solana mint addresses |
| `/coins/{id}/market_chart` | 30 days of daily volume for the 8 largest tokens per segment |
| `/onchain/networks/solana/tokens/multi/{addresses}?include=top_pools` | Liquidity, on-chain volume, supply, top-pool trades |

Where the live API differed from the spec is recorded in [DECISIONS.md](DECISIONS.md).

## How Solana is used

Solana is how a snapshot becomes checkable by someone who does not trust the person showing it.

1. The snapshot is serialised canonically (sorted keys, fixed number format) and hashed with SHA-256.
2. A transaction with the **SPL Memo program** records `chr:v1:<snapshotId>:<sha256>`.
3. **Verify** recomputes the hash from the stored file, reads the memo from the transaction and
   checks the signer. The result is `MATCH`, `MISMATCH`, `UNATTESTED` or `ERROR`.

```sh
npm run refresh                 # collect, score, save, attest
npm run attest                  # attest anything still unattested
npm run verify                  # check the latest snapshot
npm run verify -- <snapshotId>  # or any other
```

The same check is available as the **Verify** button and as `GET /api/verify/<snapshotId>`.

![Verify on live data: the recomputed hash and the memo on Solana match](docs/verify.png)

A real example on devnet: [the memo for snapshot 20261204T203754Z](https://explorer.solana.com/tx/5FezyVKmwKPJQ17cgzQtPgve3ZciZGsLhu3YPEKjouwemNUMNFUmT5ZufkTA98JYVzHsgA7VGsiRyCffRpKw3nJp?cluster=devnet).

It shows that the file has not changed since the transaction was recorded, and who signed it. It
does not show that the underlying market data is correct.

**Devnet** is the default. A keypair is generated in `data/devnet-keypair.json` (git-ignored) on
first use. The public devnet RPC may refuse airdrops; if so the app prints the address to fund at
<https://faucet.solana.com>, and keeps the snapshot until you run `npm run attest`. A refresh never
fails because of an attestation problem.

**Mainnet** needs `SOLANA_CLUSTER=mainnet-beta` and your own funded keypair in `SOLANA_KEYPAIR` or
`SOLANA_SECRET_KEY`. Each attestation costs one transaction fee.

## Keeping the API key safe

- The key is read from `.env` by the server only. It is never sent to the browser, logged or written
  under `data/`, and responses from the API are redacted before they are parsed.
- Tests run the app against a mock server that deliberately echoes the key back, then search every
  HTTP response, log line, process output and file under `data/` for it.
- `npm run check-secrets` fails on tracked secrets, key-like strings in git history, or your actual
  `.env` values appearing anywhere they should not. It runs in CI, and as a pre-commit hook after
  `git config core.hooksPath .githooks`.

## Configuration

| Variable | Default | Meaning |
|---|---|---|
| `CG_API_KEY` | none | CoinGecko API key (`COINGECKO_API_KEY` also accepted) |
| `CG_PLAN` | `pro` | `pro` (Analyst and above) or `demo` |
| `REFRESH_MINUTES` | `0` | Refresh automatically at this interval |
| `PORT`, `HOST` | `8787`, `127.0.0.1` | Where the server listens |
| `READ_ONLY` | off | `1` refuses refresh, attest and watchlist changes; use it for a public instance |
| `SOLANA_CLUSTER` | `devnet` | `devnet` or `mainnet-beta` |
| `SOLANA_RPC_URL` | public RPC | Custom RPC endpoint |
| `SOLANA_KEYPAIR`, `SOLANA_SECRET_KEY` | generated on devnet | Signer for attestations |
| `SOLANA_ATTEST` | on | `0` turns attestation off |

The app has no user accounts. Keep the default `HOST`, or set `READ_ONLY=1` before exposing it.

## Tests and layout

```sh
npm test
```

Unit tests cover each metric and component, including missing data. The end-to-end test runs
collect → score → snapshot → attest → verify against a local mock CoinGecko serving responses
captured from the real API. Solana is replaced by a test double there.

| Path | Contents |
|---|---|
| `src/` | API client, collector, health model, snapshot store, attestation, server, CLI, demo data |
| `public/` | Interface in plain HTML, CSS and JavaScript with hand-written SVG charts; no build step |
| `config/segments.json` | Universe and segment definitions |
| `data/` | Snapshots, watchlist, cache, devnet keypair (git-ignored) |

Runtime dependencies: `@solana/web3.js@1` and `bs58`.

## Built during the hackathon

Everything here was written for The Long Tail hackathon (CoinGecko API × Superteam). The first
commit is dated 4 December 2026.

## Limits

- CoinGecko category membership is curated and incomplete. Segments are only as good as the
  categories.
- Price change stands in for market-cap change. Supply changes and unlocks can distort it.
- DEX reserves do not include centralised exchange liquidity or order books.
- The volume trend covers only the 8 largest tokens in each segment, to keep the call budget down.
- On-chain trade counts come from each token's top pool only.
- Thresholds are judgement-based starting points. On live long-tail data the dormant and thin-token
  components sit at or near full stress for most segments, so they separate segments less than the
  others do.
- Trends, liquidity change and the watchlist need history: they fill in as snapshots accumulate.
- These are market indicators. They cannot see users, revenue, developer activity or treasury health.

---

Data by CoinGecko API.
