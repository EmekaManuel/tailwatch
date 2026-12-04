# Chain Health Radar

**Track:** Analytics, data and media

**One line:** A smoke detector for the Solana ecosystem. It tells grant programs which corners are
getting quiet before they go dark, and keeps a tamper-evident record of what it saw.

**Repository:** https://github.com/EmekaManuel/chain-health-radar
**Demo video (under 3 min):** [ADD VIDEO LINK]
**Example attestation on Solana (devnet):** [snapshot 20261204T203754Z, the memo in Solana Explorer](https://explorer.solana.com/tx/5FezyVKmwKPJQ17cgzQtPgve3ZciZGsLhu3YPEKjouwemNUMNFUmT5ZufkTA98JYVzHsgA7VGsiRyCffRpKw3nJp?cluster=devnet)

## The problem

Grant programs, ecosystem teams and DAOs have to decide where to spend attention and money across
hundreds of small Solana projects. Price pages cover one token at a time and mostly the top of the
market. By the time a segment's decline is obvious, the volume and liquidity have already left. And
when someone says "we flagged this a month ago", nobody can check.

## The solution

Chain Health Radar scans the Solana ecosystem through the CoinGecko API, groups it into 11 segments
and scores each on four indicators: market value, trading activity, liquidity concentration and
liquidity depth. The core loop is **Scan → Flag → Investigate → Watch → See whether it improved.**

- A heatmap ranks segments, worst first, with a confidence level on every score.
- Each flag shows its evidence against the whole-Solana benchmark, other possible explanations and a
  checklist of what to verify on-chain.
- Mark a segment as investigating and the watchlist reports whether it is improving, unchanged or
  deteriorating since that moment.
- One click produces a brief (printable or Markdown) with the caveats built in, or a CSV.
- Every snapshot is fingerprinted on Solana, so what was flagged, and when, can be checked.

## What it showed on 4 December 2026

Across about 2,800 Solana tokens, after removing stablecoins, wrapped tokens and assets that mostly
live on other chains:

- About 7 in 10 had under $1,000 of 24-hour on-chain volume, or no trade in their top pool. This is
  an indicator worth investigating, not proof that those projects are inactive.
- Lending scored lowest (23 of 100). Its on-chain liquidity behaved as if only 1.3 projects held it,
  and recent daily volume among its largest tokens was about half its earlier level. That may suggest
  where to look next.

Data by CoinGecko API. Market signals from CoinGecko API are indicators, not proof of on-chain
activity or project health.

## CoinGecko API endpoints used

| Endpoint | Used for |
|---|---|
| `/coins/categories/list` | Resolving segment categories |
| `/coins/markets` (by category, with 24h / 7d / 30d change) | Universe and segment members, market cap, volume, price change |
| `/coins/list?include_platform=true` | Solana mint addresses |
| `/coins/{id}/market_chart` | 30-day daily volume for the largest tokens in each segment |
| `/onchain/networks/solana/tokens/multi/{addresses}?include=top_pools` | On-chain liquidity, volume, supply and top-pool trades for every mint |

These are joined into metrics no single endpoint returns: liquidity concentration by segment, the
share of dormant and thinly traded tokens, liquidity relative to market cap, and the change in
matched-token liquidity between snapshots. A full refresh uses about 180 calls, with throttling,
retry and a disk cache.

## Solana integration

- **Attestation:** each snapshot is serialised canonically, hashed with SHA-256 and written through
  the SPL Memo program as `chr:v1:<snapshotId>:<sha256>` (devnet by default).
- **Verification:** `npm run verify`, an API route and a button recompute the hash from the stored
  file, read the memo from the chain and check the signer, returning MATCH or MISMATCH.
- **Solana-native data:** the universe is keyed on Solana mints, and liquidity and activity come
  from Solana DEX pools.

## Who it is for

- **Grant program managers:** which segments are losing momentum, and where to dig.
- **Ecosystem and BD leads:** whether a backed cohort is recovering since they stepped in.
- **Community and DAO researchers:** an evidence-backed brief they can post, caveats included.

## What is novel

- Health scored by **segment and long tail**, where thin liquidity and dormancy are first-class
  signals.
- A **follow-through loop:** it does not stop at the alert, it records the baseline and reports
  whether things improved.
- **Accountable analytics:** a public fingerprint of each snapshot, so a past call cannot be quietly
  rewritten.
- **Careful by design:** neutral language, confidence on every score, missing data never counted as
  zero, and every threshold published in the app.

## Honest limits

CoinGecko category membership is curated and incomplete. DEX reserves exclude centralised exchange
liquidity. Thresholds are judgement-based starting points, and on live long-tail data the dormant
and thin-token measures saturate for most segments. Attestation shows that a record is unchanged,
not that the market data was right. Market data cannot see users, revenue or developer activity.

## What is next

1. Recalibrate the saturated thresholds against a few weeks of long-tail history.
2. A scheduled hosted instance with mainnet attestations.
3. A Solana Action (Blink) so anyone can verify a snapshot from a post.
4. An alert agent that posts new flags, with their caveats, to a team channel.

## Run it

```sh
cp .env.example .env && npm i && npm start   # live, with a CoinGecko API key
npm i && npm run demo                        # sample data, no key
```

Node 20 or later. Runtime dependencies: `@solana/web3.js` and `bs58`.
