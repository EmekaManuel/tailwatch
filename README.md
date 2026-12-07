# Tailwatch

**Tailwatch shows which corners of the Solana ecosystem are going quiet, so grant programs and
ecosystem teams can step in before a segment goes dark, and it writes each reading to Solana so the
call can be checked later.**

Teams that fund Solana projects spread attention across hundreds of small tokens, but price pages
show one token at a time and mostly the top of the market. By the time a segment's decline is
obvious, the trading and liquidity have already left. And when someone says "we flagged this a
month ago", nobody can check.

## What it found

On live CoinGecko data for **6 December 2026**, across **2,822 Solana tokens**:

- **71% had almost no on-chain trading in the last 24 hours,** and 70% were down more than 20% over
  30 days.
- The ecosystem scored **50 of 100 (Watch)**, and **Lending was the one segment of 11 slipping.**
  Its on-chain liquidity behaved as if only 1.3 projects held it (4 Dec snapshot).
- Each snapshot was hashed and written to **Solana devnet**; three were later verified `MATCH`
  against the chain.

Data by CoinGecko API.

> Market signals from CoinGecko API are indicators, not proof of on-chain activity or project health.

## Check it yourself (under a minute)

1. **Read the record on Solana.** Open
   [snapshot 20261204T203754Z on Solana Explorer](https://explorer.solana.com/tx/5FezyVKmwKPJQ17cgzQtPgve3ZciZGsLhu3YPEKjouwemNUMNFUmT5ZufkTA98JYVzHsgA7VGsiRyCffRpKw3nJp?cluster=devnet).
   The memo reads `chr:v1:<snapshotId>:<sha256>`: the snapshot's fingerprint and its time, signed by
   `2cn6CH8vypaumohtGr1HzaWS3yXX97uHPx5Lzi4SAWj9`.
2. **Run the tests.** `npm test` runs 87 tests offline in a few seconds, including the full
   collect, score, attest and verify pipeline against a mock CoinGecko and a fake chain.
3. **See tampering caught.** In the app, **Verify** recomputes the hash from the stored file and
   compares it with the memo: `MATCH` if untouched, `MISMATCH` if one number changed.

**Links:** Demo video: *coming soon* ·
Repository: <https://github.com/EmekaManuel/chain-health-radar> · Live URL: *none, run it locally* ·
Network: **Solana devnet** · Hackathon: The Long Tail (CoinGecko API × Superteam), Analytics track

## Run it (no key, no wallet)

Needs Node 20 or later.

```sh
git clone https://github.com/EmekaManuel/chain-health-radar && cd chain-health-radar
npm i && npm run demo      # open http://127.0.0.1:8787
```

This runs on a **seeded synthetic dataset** with 30 days of history. Every screen carries a yellow
**SAMPLE DATA, not real market data** bar. Try, in this order:

1. **Radar:** read the headline, then the heatmap. DePIN is the weakest segment.
2. Click **DePIN**. Open the **Flags** tab and expand "Could mean" and "Check on-chain".
3. Open **Watchlist** (press `/` to jump anywhere). DePIN has deteriorated since it was flagged,
   Gaming has recovered, Lending is unchanged.
4. **Export** a brief from the Radar page.

### What needs keys or funds

| To do this | You need | How |
|---|---|---|
| Live market data | A CoinGecko API key (a Demo key works with `CG_PLAN=demo`, but is slow) | `cp .env.example .env`, set `CG_API_KEY`, `npm start`, press **Refresh** |
| Attest a snapshot on devnet | A little devnet SOL | Press **Attest now**; it fails and shows the wallet address. Fund it at <https://faucet.solana.com> (the public RPC faucet is closed as of 6 Dec 2026), then `npm run attest` and `npm run verify` |
| Attest on mainnet | Your own funded keypair | `SOLANA_CLUSTER=mainnet-beta`, `SOLANA_KEYPAIR=<path>`. Untested |

## How it works

1. **Scan.** A refresh pulls the Solana universe and 11 segments from the CoinGecko API, adds
   on-chain liquidity and trades, and drops stablecoins, wrapped tokens and mostly off-Solana assets.
2. **Score and flag.** Each segment gets four indicators (0 to 100, higher is healthier) from 12
   components. A flag fires when a component's stress is 0.6 or more, and carries its evidence, the
   benchmark, other possible explanations and what to check on-chain.
3. **Investigate.** Open a segment for its shape against the benchmark, score history, liquidity
   concentration, every component and every token. Mark it as investigating, with a note.
4. **Watch.** Marking saves today's score as a baseline. Later snapshots show Improving, No change or
   Deteriorating (a move of 5 points or more).
5. **Attest.** The snapshot is hashed and the hash goes on Solana in an SPL Memo transaction.
6. **Verify and share.** Verify recomputes the hash and compares it with the memo. Export a printable
   or Markdown brief, a CSV, or a short post.

![The heatmap: 11 segments weakest first, scored on four indicators with a confidence level and a 30-day trend](docs/readme/heatmap.png)

![Lending's first flag: the observation, the evidence against the benchmark, other explanations, on-chain checks and confidence](docs/readme/flags.png)

![Watchlist in demo mode on sample data: each flagged segment from its baseline to now, and which indicator moved](docs/readme/watch.png)

*The watchlist is shown in demo mode on sample data, not real market data. Live history was two days
old when this was written, so the live watchlist is still empty.*

## CoinGecko API

Every number comes from these calls, made by the server (`src/coingecko.js`, `src/collect.js`).
Without them there is no product: demo mode exists only to show the interface.

| Product step | Endpoint | What breaks without it |
|---|---|---|
| Resolve segments such as "DePIN" to categories | `/coins/categories/list` | Segments cannot be built; they are skipped and listed as unresolved |
| Universe and segment members: market cap, volume, 24h / 7d / 30d change | `/coins/markets?category=…` | No universe, no value indicator |
| Find each token's Solana mint address | `/coins/list?include_platform=true` | No on-chain data; confidence drops and on-chain components are dropped |
| On-chain liquidity, volume, supply, top-pool trades | `/onchain/networks/solana/tokens/multi/{addresses}?include=top_pools` | No concentration or depth indicators, no "dormant" or "thin" flags |
| 30-day volume trend for the 8 largest tokens per segment | `/coins/{id}/market_chart?days=31&interval=daily` | The volume-trend component is dropped |

Pro plan: `https://pro-api.coingecko.com/api/v3`, header `x-cg-pro-api-key`. Demo plan:
`api.coingecko.com`, `x-cg-demo-api-key`, throttled to 25 calls a minute. Responses are cached on
disk (10 minutes to 24 hours by endpoint). On a paid plan the first refresh took about 70 seconds and
180 calls (4 Dec 2026). The attribution **Data by CoinGecko API** appears on every screen that shows
real data, and never on sample data.

## Solana

Solana is how a snapshot becomes checkable by someone who does not trust the person showing it.

| Product step | What the code calls | What breaks without it |
|---|---|---|
| Attest | `@solana/web3.js` v1 builds a transaction with one **SPL Memo** instruction (`MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr`), memo `chr:v1:<snapshotId>:<sha256>`, signed by the attester wallet (`src/attest.js`) | No tamper-evident record. Scoring, flags and briefs still work, and a failed attestation never fails a refresh |
| Verify | `getTransaction` for the signature, then compare memo hash, signer and recomputed hash | "Check what was flagged and when" is no longer possible |
| Fund (devnet) | Airdrop request, falling back to <https://faucet.solana.com> | Attestation waits until the wallet has SOL |

Remove Solana and the radar still runs; what disappears is the proof that a record was not edited.
That makes Solana the trust layer, not the data source. (The memo prefix `chr:` comes from an
earlier working name and is kept so existing attestations still verify.)

Verify returns `MATCH`, `MISMATCH`, `UNATTESTED` or `ERROR`. It shows that the stored file is
unchanged since the transaction and who signed it. It does not show that the market data was right.

![Verify on live data: the untouched snapshot matches the memo on Solana; with one number changed in a local copy, every hash chunk changes and Verify returns MISMATCH](docs/readme/verify.png)

## Architecture and where keys live

```
CoinGecko API ──► src/coingecko.js (throttle, retry, cache) ──► src/collect.js ──► src/score.js
                                                                                        │
public/ (plain JS, no build) ◄── src/server.js (node:http, JSON API) ◄── src/snapshot.js (data/)
                                                  │
                                                  └─► src/attest.js ──► Solana devnet, SPL Memo
```

- **Network:** Solana **devnet** by default. Mainnet needs `SOLANA_CLUSTER=mainnet-beta` and your own
  funded keypair. Mainnet has not been tested.
- **Programs:** only the SPL Memo program. There is no custom on-chain program.
- **Attester wallet used for the example:** `2cn6CH8vypaumohtGr1HzaWS3yXX97uHPx5Lzi4SAWj9` (devnet).
- **Keys:** the CoinGecko key is read from `.env` by the server only. It is never sent to the
  browser, logged or written under `data/`; API responses are redacted before parsing. The devnet
  keypair is generated in `data/devnet-keypair.json`, which is git-ignored.
- **Checks:** tests run the app against a mock server that echoes the key and search every response,
  log line and file under `data/` for it. `npm run check-secrets` scans tracked files and git history,
  runs in CI and as a pre-commit hook (`git config core.hooksPath .githooks`).
- The app has no user accounts. Keep `HOST=127.0.0.1`, or set `READ_ONLY=1` before exposing it.

## Things worth knowing about the data

- **Real data, devnet proof.** The market data is real Solana mainnet data from CoinGecko. The
  attestation of it is written to **devnet**, so the transaction is a free test record, not a
  mainnet one.
- **Demo mode is synthetic.** Tokens, numbers and history are generated. It is labelled on every
  screen, is never attributed to CoinGecko, and has no CoinGecko links.
- **Price change stands in for market-cap change.** Supply changes and unlocks can distort it.
- **Most of the long tail is quiet.** On 6 Dec 2026, 71% of 2,822 tokens had almost no on-chain
  trading in 24 hours, and 70% were down more than 20% over 30 days. The dormant, thin and
  breadth components sit near full stress in most segments, so segments differ mainly on the others.
- **Cleaning rules change scores.** Stablecoins, wrapped tokens and tokens with under 5% of their
  value on Solana (at $5M market cap or more) are excluded. One token's 30-day gain counts for at
  most +200% in weighted averages. Details: [DECISIONS.md](DECISIONS.md) and the Methodology page.
- **Thresholds are judgement-based starting points,** not calibrated against known failures.

## Setup

Backend and interface are one Node process. There is nothing to build and no contracts to deploy.

```sh
npm i
cp .env.example .env     # add CG_API_KEY for live data
npm start                # live data, http://127.0.0.1:8787
npm run demo             # synthetic data, no key needed
```

| Variable | Required? | What it does |
|---|---|---|
| `CG_API_KEY` | For live data | CoinGecko API key, server side only (`COINGECKO_API_KEY` also accepted) |
| `CG_PLAN` | No, default `pro` | `pro` (Analyst and above) or `demo` |
| `SOLANA_CLUSTER` | No, default `devnet` | `devnet` or `mainnet-beta` |
| `SOLANA_RPC_URL` | No | Custom RPC endpoint |
| `SOLANA_KEYPAIR` | Mainnet only | Path to a funded keypair file |
| `SOLANA_SECRET_KEY` | No | Base58 secret key, instead of a keypair file |
| `SOLANA_ATTEST` | No, default on | `0` turns attestation off |
| `REFRESH_MINUTES` | No, default `0` | Refresh on a schedule, in minutes |
| `PORT`, `HOST` | No, `8787`, `127.0.0.1` | Where the server listens |
| `READ_ONLY` | No | `1` refuses refresh, attest and watchlist changes |

Command line: `npm run refresh`, `npm run attest`, `npm run verify [-- <snapshotId>]`,
`npm run brief -- <segment>`.

## Tests

```sh
npm test
```

**87 tests, 87 passing** on 6 Dec 2026 (about 10 seconds). They cover each metric and component,
including missing data; collection against recorded API responses; the whole pipeline (collect,
score, snapshot, attest, verify) against a local mock CoinGecko; the API-key leak checks; the server;
and demo mode. **Solana is replaced by a test double in these tests.** The real chain was exercised
by hand, not by the test suite: three snapshots were verified `MATCH` against devnet (two with `npm run verify` on 4 Dec, one in the interface on 6 Dec).
The browser interface has no automated tests. I checked it by hand in Chromium, and with an
accessibility checker on an earlier build of the interface.

## Limitations, and what you are trusting

- **Verify cannot be repeated by a stranger on my snapshots.** The snapshot files are in `data/`,
  which is not committed (1.6 MB each, and derived from CoinGecko data). A judge can read the memo on
  Explorer, but to see `MATCH` they must run their own refresh or demo and attest it.
- **A fresh clone cannot attest without devnet SOL,** and the public RPC faucet is closed. The web
  faucet may ask you to sign in. I have not tested that path.
- **No hosted instance.** There is no live URL; the app runs locally.
- **Live history is short.** Trends, the week-on-week change and the live watchlist need snapshots
  from about 7 days ago. At the time of writing there are four, over two days.
- **Browsers:** only Chromium was tested. Layouts for phones were checked in an emulator, not on a
  device, and I have not re-checked them since the latest interface redesign.
- **Mainnet attestation is untested.**
- **Coverage depends on CoinGecko's categories,** which are curated and incomplete. The volume trend
  covers only the 8 largest tokens per segment. Trade counts come from each token's top pool only.
  DEX reserves exclude centralised exchanges.
- **Market indicators cannot see** users, revenue, developer activity or treasury health.

What you are trusting:

- **CoinGecko's data and categories.** Tailwatch does not check prices or pool reserves itself.
- **My thresholds.** They are judgement-based starting points, not calibrated against known failures,
  and they saturate for most segments on live long-tail data.
- **The attester wallet.** Verify proves a file is unchanged since it was written and who signed it.
  It does not prove the market data was right, and the attestations are on devnet, not mainnet.

## What's next

1. Recalibrate the saturated thresholds against a few weeks of long-tail history.
2. A scheduled hosted instance with mainnet attestations.
3. A Solana Action (Blink) so anyone can verify a snapshot from a post.
4. An alert agent that posts new flags, with their caveats, to a team channel.

## Repository layout

| Path | Contents |
|---|---|
| `src/` | CoinGecko client, collector, scoring, snapshot store, attestation, server, CLI, briefs, demo data |
| `public/` | Interface: plain HTML, CSS and ES modules with hand-written SVG charts; no build step |
| `config/segments.json` | Universe and segment definitions |
| `test/` | `node:test` suites, mock CoinGecko, fake chain, recorded fixtures |
| `scripts/check-secrets.sh` | Secret scan used by CI and the pre-commit hook |
| `docs/` | README images in `docs/readme/`, brand assets in `docs/brand/`, one-page PDF summary |
| `data/` | Snapshots, watchlist, cache, devnet keypair (git-ignored) |
| `DECISIONS.md`, `SUBMISSION.md`, `DEMO_SCRIPT.md`, `PROGRESS.md` | Choices made, submission text, demo script, status |

Runtime dependencies: `@solana/web3.js@1` and `bs58`. Fonts: Geist, self-hosted under the SIL Open
Font License.

## Built during the hackathon

Written for The Long Tail hackathon (CoinGecko API × Superteam). The first commit is dated
4 December 2026.

---

Data by CoinGecko API. Built on Solana.
