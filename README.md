# Tailwatch

**Tailwatch tells Solana grant programs and ecosystem teams which segments of the ecosystem are
going quiet, shows the evidence, and writes each reading to Solana so the call can be checked later.**

Tailwatch reads market and on-chain DEX data for about 2,800 Solana tokens from the CoinGecko API,
scores 11 segments (Lending, DePIN, Gaming and so on) on four indicators, and flags the weak ones
with their evidence. **Status:** the market data is real and live; the proof is written to
**Solana devnet** (free test transactions, no real money). A read-only hosted instance runs at
<https://tailwatch.io>, and it also runs locally with one command.

| | |
|---|---|
| Live app | <https://tailwatch.io> (live CoinGecko data, read-only). Or run it locally: [Run it](#run-it) |
| Demo video | TODO(video link) |
| Proof on Solana | [4 snapshot fingerprints on devnet](#proof), e.g. [this transaction](https://explorer.solana.com/tx/5FezyVKmwKPJQ17cgzQtPgve3ZciZGsLhu3YPEKjouwemNUMNFUmT5ZufkTA98JYVzHsgA7VGsiRyCffRpKw3nJp?cluster=devnet) |
| Docs | [DECISIONS.md](DECISIONS.md) (choices made), [one-page summary (PDF)](docs/Tailwatch-TLDR.pdf), the Methodology page in the app |

The Long Tail hackathon (CoinGecko API × Superteam), **Analytics** track.

**Contents:** [Problem](#the-problem) · [Result](#the-headline-result) ·
[What it does](#what-it-does) · [Check it yourself](#check-it-yourself) ·
[How it works](#how-it-works) · [Track mapping](#track-mapping) · [Proof](#proof) ·
[Run it](#run-it) · [Status](#status-what-is-real-and-what-is-not-yet) ·
[Limitations](#limitations) · [Costs and next](#costs-traction-next) · [Layout](#layout) ·
[Disclosure](#disclosure)

**Judging? Start at [Check it yourself](#check-it-yourself).**

## The problem

A grant program manager funding Solana projects has to decide where to look across thousands of
small tokens. Price pages show one token at a time, mostly from the top of the market. On
6 Dec 2026, 71% of the Solana tokens with on-chain data had no trade in their top pool in 24 hours,
or under $1,000 of on-chain volume. In a market that quiet, a segment's decline is obvious only
after its trading and liquidity have already gone. And when someone says "we flagged this a month
ago", nobody can check.

## The headline result

On live data, Tailwatch flagged **Lending as the weakest of 11 segments**, then showed part of that
signal easing two days later. Both readings are fingerprinted on Solana devnet.

| | 4 Dec 2026, 20:37 UTC | 6 Dec 2026, 19:57 UTC |
|---|---|---|
| Lending score (0 to 100, higher is healthier) | **23, Stressed** (lowest of 11) | **33, Stressed** (still lowest) |
| Share of Lending's DEX liquidity in one token (Kamino) | 86% | 85% |
| Effective number of projects holding that liquidity | 1.3 | 1.4 |
| Last-7-day volume of its largest tokens (5 with 30-day data), vs days 8 to 30 | 0.50× ("Trading volume is fading") | 0.85× (that flag cleared) |
| Whole Solana universe | 48, Weakening, 2,830 tokens | 50, Watch, 2,822 tokens |
| On Solana | [tx 5Fezy…3nJp](https://explorer.solana.com/tx/5FezyVKmwKPJQ17cgzQtPgve3ZciZGsLhu3YPEKjouwemNUMNFUmT5ZufkTA98JYVzHsgA7VGsiRyCffRpKw3nJp?cluster=devnet) | [tx 5y5x…T9Hk](https://explorer.solana.com/tx/5y5x4gpj9KwgYu9EA5UHZ12EymGrqdwo7JjVhUCXjeRu9E33kdim3UhaVmbaqsPnrSPHoop2ZCUMeSQA2eecT9Hk?cluster=devnet) |

Both snapshots returned `MATCH` against the chain again on 7 Dec 2026 (`npm run verify`). The
snapshot files themselves are not in the repo (see [Limitations](#limitations)); with a CoinGecko
key, `npm start` and **Refresh** produce today's version of this table.

Data by CoinGecko API.

> Market signals from CoinGecko API are indicators, not proof of on-chain activity or project health.

## What it does

| Who | What they can do |
|---|---|
| Grant program manager | See 11 segments ranked weakest first, each with a confidence level, and open the evidence behind every flag |
| Ecosystem or BD lead | Mark a segment as investigating; later snapshots say whether it is Improving, No change or Deteriorating since then |
| Researcher or DAO member | Export a brief (printable or Markdown), a CSV, or a post under 280 characters with the caveat and source built in |
| Anyone else | Check on Solana that a past snapshot has not been edited since it was recorded |

![The heatmap: 11 segments weakest first, scored on four indicators with a confidence level and a 30-day trend](docs/readme/heatmap.png)

![Lending's first flag: the observation, the evidence against the benchmark, other explanations, on-chain checks and confidence](docs/readme/flags.png)

![Watchlist in demo mode on sample data: each flagged segment from its baseline to now, and which indicator moved](docs/readme/watch.png)

*The watchlist image is demo mode on sample data, not real market data. Live history covers two
days, so the live watchlist has no verdicts yet.*

## Check it yourself

About five minutes. **No API key, no wallet, no funds.**

0. **Open the live app** at <https://tailwatch.io>: the Radar on today's CoinGecko data. It is
   read-only, so writes are refused with HTTP 403 (`This instance is read-only`).
1. **See a finished record on Solana.** Open
   [snapshot 20261204T203754Z on Solana Explorer](https://explorer.solana.com/tx/5FezyVKmwKPJQ17cgzQtPgve3ZciZGsLhu3YPEKjouwemNUMNFUmT5ZufkTA98JYVzHsgA7VGsiRyCffRpKw3nJp?cluster=devnet).
   The memo is `chr:v1:20261204T203754Z:08e9eafa…c1bd3`: the snapshot id and its SHA-256 hash,
   signed by `2cn6CH8vypaumohtGr1HzaWS3yXX97uHPx5Lzi4SAWj9`.

2. **Don't trust our site or Explorer.** Ask a Solana RPC node directly:

   ```sh
   curl -s https://api.devnet.solana.com -H 'content-type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"getTransaction","params":["5FezyVKmwKPJQ17cgzQtPgve3ZciZGsLhu3YPEKjouwemNUMNFUmT5ZufkTA98JYVzHsgA7VGsiRyCffRpKw3nJp",{"encoding":"jsonParsed","maxSupportedTransactionVersion":0}]}' \
     | grep -o 'chr:v1:[0-9TZ]*:[0-9a-f]*' | head -1
   ```

   You should see
   `chr:v1:20261204T203754Z:08e9eafac13448eed04bbede2345d4f70a9b76b4561f09e8f2646890816c1bd3`.

3. **Watch it refuse.** Change one number in a snapshot and verification fails; writes from another
   site or to a read-only instance are refused.

   ```sh
   git clone https://github.com/EmekaManuel/chain-health-radar && cd chain-health-radar && npm i
   node --test test/e2e.test.js test/server.test.js
   ```

   You should see `ℹ pass 13` and `ℹ fail 0`, including
   `editing the stored file turns verification into MISMATCH`,
   `writes from another origin, without JSON, or with bad input are refused` (HTTP 403,
   `Cross-origin requests are not allowed`) and
   `a read-only instance serves data and refuses every write` (HTTP 403,
   `This instance is read-only`). The same tamper on real data, in the interface:

   ![Verify on live data: the untouched snapshot matches the memo on Solana; with one number changed in a local copy, Verify returns MISMATCH](docs/readme/verify.png)

4. **Run everything offline.**

   ```sh
   npm test          # You should see "ℹ tests 87", "ℹ pass 87", "ℹ fail 0" (about 4 s)
   npm run demo      # You should see "Tailwatch (SAMPLE DATA) → http://127.0.0.1:8787"
   ```

   The tests use a local mock CoinGecko and a fake chain. Demo mode runs on seeded sample data and
   says so on every screen.

## How it works

```
CoinGecko API (REST + on-chain DEX data)
  │  src/coingecko.js: throttle, retry, disk cache, key server-side
  ▼
src/collect.js ─► src/score.js ─► src/snapshot.js ─► data/snapshots/
                                  │
                                  ├─► src/attest.js ─► Solana devnet (SPL Memo)
                                  ▼
            src/server.js (JSON API) ─► public/ (browser UI, no build)
```

1. **Scan** (`src/collect.js`). Pull the Solana universe and 11 segments from CoinGecko, add each
   token's on-chain liquidity and trades by its Solana mint address, and drop stablecoins, wrapped
   tokens and tokens that mostly live on other chains.
2. **Score and flag** (`src/score.js`). Each segment gets four indicators (value, activity,
   concentration, depth), 0 to 100, from 12 components, compared with the whole Solana universe as
   a benchmark. A flag fires when a component's stress reaches 0.6, and carries its evidence, other
   possible explanations, what to check on-chain, and a confidence level.
3. **Explain** (`src/insights.js`, `src/brief.js`). Write what the snapshot says in plain sentences,
   and the brief, CSV and post.
4. **Watch** (`src/snapshot.js`). Marking a segment saves its score as a baseline; later snapshots
   report a verdict (a move of 5 points or more).
5. **Attest** (`src/attest.js`). Hash the snapshot (SHA-256 of canonical JSON) and write
   `chr:v1:<snapshotId>:<sha256>` to Solana with **SPL Memo** (a standard Solana program that
   records a short text in a transaction). There is no custom on-chain program.
6. **Verify**. Recompute the hash from the stored file, fetch the transaction, compare hash and
   signer: `MATCH`, `MISMATCH`, `UNATTESTED` or `ERROR`. This proves the file is unchanged since the
   transaction. It does not prove the market data was right.

Two terms used above: **HHI** (Herfindahl-Hirschman index, the sum of squared liquidity shares) and
**effective number of projects** (1 ÷ HHI: how many equal-sized projects would give the same
concentration).

### CoinGecko API calls

| Product step | Endpoint | What breaks without it |
|---|---|---|
| Resolve segments to categories | `/coins/categories/list` | Segments cannot be built |
| Universe and members: market cap, volume, 24h / 7d / 30d change | `/coins/markets?category=…` | No universe, no value indicator |
| Each token's Solana mint | `/coins/list?include_platform=true` | No on-chain data |
| On-chain liquidity, volume, top-pool trades | `/onchain/networks/solana/tokens/multi/{addresses}?include=top_pools` | No concentration or depth, no dormant or thin flags |
| 30-day volume for the 8 largest tokens per segment | `/coins/{id}/market_chart?days=31&interval=daily` | No volume trend |

Pro plan: `pro-api.coingecko.com`, header `x-cg-pro-api-key`. Demo plan: `api.coingecko.com`,
`x-cg-demo-api-key`, throttled to 25 calls a minute. Responses are cached on disk for 10 minutes to
24 hours by endpoint.

### Where keys live

- The CoinGecko key is read from `.env` by the server only. It is never sent to the browser, logged
  or written under `data/`. Test: `a server that echoes the key cannot get it into responses, logs or data/`.
- The devnet keypair is generated in `data/devnet-keypair.json`, which is git-ignored.
- `npm run check-secrets` scans tracked files and git history. It runs in
  [CI](.github/workflows/ci.yml) and as a pre-commit hook (`git config core.hooksPath .githooks`).
- The app has no user accounts. Keep `HOST=127.0.0.1`, or set `READ_ONLY=1` before exposing it.

### Reading the numbers

- **Real data, devnet proof.** Market data is real Solana mainnet data from CoinGecko; its
  fingerprint goes to devnet.
- **Price change stands in for market-cap change.** Supply changes and unlocks can distort it.
- **Most of the long tail is quiet.** On 6 Dec 2026, 71% of 2,667 tokens with on-chain data were
  dormant (no top-pool trade in 24 hours, or under $1,000 volume), and 70% of 2,751 tokens with
  30-day data were down more than 20%. These components sit near full stress in most segments, so
  segments differ mainly on the others.
- **Cleaning rules change scores.** Stablecoins, wrapped tokens and tokens with under 5% of their
  value on Solana (at $5M market cap or more) are excluded. One token's 30-day gain counts for at
  most +200% in weighted averages. Details in [DECISIONS.md](DECISIONS.md).

## Track mapping

Analytics track. Requirements are quoted from the hackathon listing.

| Requirement (listing's words) | Evidence | Code |
|---|---|---|
| "Coingecko API data must be a core part of the product." | 5 endpoint families joined per refresh: 181 calls on 6 Dec. Without them there is no product; demo mode only shows the interface | `src/coingecko.js`, `src/collect.js` |
| "The project must use Solana: Solana onchain data, or … uses a Solana program." | Solana DEX data keyed by mint; snapshots written with the SPL Memo program, [4 devnet transactions](#proof) | `src/collect.js`, `src/attest.js` |
| "Never commit API keys. Leaked keys or fabricated results take an entry out of the running." | `check-secrets` in CI and pre-commit. Refused: `check-secrets fails when a key-like string or a secret file is tracked`. Sample data never carries CoinGecko attribution: `demo mode needs no key and never presents itself as CoinGecko data` | `scripts/check-secrets.sh`, `test/secrets.test.js`, `test/demo.test.js` |
| "Projects must be built during the hackathon." | First commit 4 Dec 2026 ([f79ad2c](https://github.com/EmekaManuel/chain-health-radar/commit/f79ad2c)); no earlier code | git history |
| "Execution: … a judge can run it from the README." | `npm i && npm run demo`, no key; CI green on every push | [Run it](#run-it) |
| "Show what the numbers mean, not just the numbers." | A plain-language reading of each snapshot; each flag lists other explanations and on-chain checks. Test: `the reading covers standing and the weakest segment, and appears in the brief` | `src/insights.js`, `src/score.js` |
| "Is the insight … accurate, and would people share it?" | Confidence on every score; missing data dropped, never counted as zero (`missing components are dropped, weights renormalised and coverage reported`). Shareable post: `the post always carries its caveat and source, within 280 characters` | `src/score.js`, `src/brief.js` |
| "Usefulness: a real problem for a specific user." | Ranked where-to-look list, and the watchlist answers "did it get better since we stepped in?" | `src/snapshot.js`, `public/watch.js` |

Correctly refused, from the test suite: `editing the stored file turns verification into MISMATCH`,
`a read-only instance serves data and refuses every write`,
`a rejected key produces an error that does not repeat it`,
`no sample flag, alert or brief uses accusatory language`.

## Proof

Every live snapshot so far, each re-verified `MATCH` against devnet on 7 Dec 2026 with
`npm run verify -- <snapshotId>` (about 1 s each).

| Snapshot | Universe score | Lending | Attested (block time, UTC) | Check it |
|---|---|---|---|---|
| 20261204T174133Z | 50 | 29 | 4 Dec, 20:47:08 | [tx](https://explorer.solana.com/tx/44Nq4zN7H5FL6vVE7sC9EVYj2KkinfgNuZgsKJKzQ9JWda5wGNAxgWBbyMBcf1srCaYeehMgDNeC8oTU6jrErKws?cluster=devnet) |
| 20261204T174832Z | 49 | 23 | 4 Dec, 20:47:05 | [tx](https://explorer.solana.com/tx/34KJYkDAEoNMVM79VWLPkT4gjj3ChXrRLNMXdbdr1WnJ1smX7ZGojRJ1JpoR8VEGLSoKiJ62qvv5VFMbHNNiyPQJ?cluster=devnet) |
| 20261204T203754Z | 48, Weakening | 23, Stressed | 4 Dec, 20:47:02 | [tx](https://explorer.solana.com/tx/5FezyVKmwKPJQ17cgzQtPgve3ZciZGsLhu3YPEKjouwemNUMNFUmT5ZufkTA98JYVzHsgA7VGsiRyCffRpKw3nJp?cluster=devnet) |
| 20261206T195723Z | 50, Watch | 33, Stressed | 6 Dec, 19:57:25 | [tx](https://explorer.solana.com/tx/5y5x4gpj9KwgYu9EA5UHZ12EymGrqdwo7JjVhUCXjeRu9E33kdim3UhaVmbaqsPnrSPHoop2ZCUMeSQA2eecT9Hk?cluster=devnet) |

The three 4 Dec snapshots were attested together once the devnet wallet was funded, which is why
their block times are seconds apart and later than the snapshot times.

| Other run | Result | Where |
|---|---|---|
| Full refresh, cold cache | 181 CoinGecko calls, 50 s, 0 retries (6 Dec) | `stats` in the snapshot |
| Refresh, warm cache | 105 calls and 74 cache hits, 30 s (4 Dec) | `stats` in the snapshot |
| Tamper test on real data | One score changed in a local copy: `MISMATCH`; original file: `MATCH` | [verify image](docs/readme/verify.png) |
| Test suite | 87 of 87 pass, about 4 s (7 Dec) | `npm test` |

## Run it

Needs **Node 20 or later**. No key, no wallet:

```sh
git clone https://github.com/EmekaManuel/chain-health-radar && cd chain-health-radar
npm i            # two runtime dependencies: @solana/web3.js, bs58
npm run demo     # sample data; open http://127.0.0.1:8787
```

| Do this | See this |
|---|---|
| Open the Radar | A yellow **SAMPLE DATA, not real market data** bar; DePIN is the weakest segment |
| Click **DePIN**, then the **Flags** tab, open "Could mean" and "Check on-chain" | Evidence, other explanations, what to check on-chain, confidence |
| Open **Watchlist** (press `/` to jump anywhere) | DePIN deteriorated, Lending no change, Gaming recovered |
| Press **Export** on the Radar | A segment brief with the caveats built in |

### Steps that need a key or funds

These use `.env` (copy it from [.env.example](.env.example); never commit it).

| To do this | You need | Commands |
|---|---|---|
| Live market data | A CoinGecko API key (a Demo key works with `CG_PLAN=demo`, but is slow) | Set `CG_API_KEY`, then `npm start` and press **Refresh**, or `npm run refresh` |
| Attest on devnet | A little devnet SOL | Press **Attest now**: it fails and shows the wallet address. Fund it at <https://faucet.solana.com> (the RPC faucet was closed on 6 Dec 2026), then `npm run attest` and `npm run verify` |
| Attest on mainnet | Your own funded keypair | `SOLANA_CLUSTER=mainnet-beta`, `SOLANA_KEYPAIR=<path>`. Never tested |

| Variable | Default | What it does |
|---|---|---|
| `CG_API_KEY` | none | CoinGecko key, server side only (`COINGECKO_API_KEY` also accepted) |
| `CG_PLAN` | `pro` | `pro` (Analyst and above) or `demo` |
| `SOLANA_CLUSTER` | `devnet` | `devnet` or `mainnet-beta` |
| `SOLANA_RPC_URL` | public RPC | Custom RPC endpoint |
| `SOLANA_KEYPAIR`, `SOLANA_SECRET_KEY` | generated on devnet | Keypair file path, or base58 secret key |
| `SOLANA_ATTEST` | on | `0` turns attestation off |
| `REFRESH_MINUTES` | `0` | Refresh on a schedule |
| `PORT`, `HOST` | `8787`, `127.0.0.1` | Where the server listens |
| `READ_ONLY` | off | `1` refuses refresh, attest and watchlist changes |

Command line: `npm run refresh`, `npm run attest`, `npm run verify [-- <snapshotId>]`,
`npm run brief -- <segment>`.

## Status: what is real and what is not yet

| Part | State |
|---|---|
| CoinGecko collection, scoring, flags, briefs | **Live data**, run 4 times by hand (4 and 6 Dec 2026) |
| Attestation and verify | **Live on Solana devnet**, 4 transactions, all `MATCH` |
| Watchlist verdicts | Built and tested; **shown on sample data**, because live history is 2 days |
| Demo mode | **Simulated** (seeded sample data), labelled on every screen |
| Mainnet attestation | Built, **never run** |
| Scheduled refresh (`REFRESH_MINUTES`) | Built, not run for long |
| Hosted instance | **Live** at <https://tailwatch.io>, read-only, live data. TODO(fund its devnet wallet `3qBqp6AzmDQxmazEgPkf4vXMuf55noEXjkaBzupWbDb2`: its snapshots are `UNATTESTED` until then) |
| Alert agent, Solana Action | **Not built** |

## Limitations

- **A stranger cannot re-run `MATCH` on our snapshots.** The snapshot files (1.6 MB each, derived
  from CoinGecko data) are not committed. You can read each memo on-chain, but to see `MATCH`
  yourself you must make and attest your own snapshot.
- **The attester wallet is ours.** Verify proves a file is unchanged since the transaction and who
  signed it, not that the market data was right. The proof is on devnet, not mainnet.
- **We trust CoinGecko's data and categories.** Categories are curated and incomplete. DEX reserves
  exclude centralised exchanges. The volume trend covers only the 8 largest tokens per segment;
  trade counts come from each token's top pool only.
- **Thresholds are judgement-based,** not calibrated against known failures, and the dormant, thin
  and breadth measures saturate for most segments on live data.
- **Live history is short:** four snapshots over two days. Trends and the live watchlist need about
  seven days.
- **A fresh clone cannot attest without devnet SOL.** The web faucet may ask you to sign in; we have
  not tested that path.
- **Market indicators cannot see** users, revenue, developer activity or treasury health.
- **Testing gaps:** Solana is a test double in the suite (the real chain was checked by hand). The
  browser interface has no automated tests. Only Chromium was tested; phone layouts only in an
  emulator.

## Costs, traction, next

- **Costs:** a full refresh is about 180 CoinGecko calls (181 on 6 Dec, inside the Analyst plan's
  500 calls a minute). Each attestation costs a 5,000-lamport (0.000005 SOL) fee, paid by the
  attester wallet; on devnet that SOL is free.
- **Who pays us:** nobody yet. There is no revenue model built.
- **Traction:** TODO(outside users or feedback, with who and when).
- **Next:**
  1. Recalibrate the saturated thresholds against a few weeks of long-tail history.
  2. Mainnet attestations from the hosted instance.
  3. A Solana Action (Blink) so anyone can verify a snapshot from a post.
  4. An alert agent that posts new flags, with their caveats, to a team channel.

## Layout

| Path | What it is |
|---|---|
| `src/` | CoinGecko client, collector, scoring, insights, snapshot store, attestation, server, CLI, briefs, demo data |
| `public/` | Interface: plain HTML, CSS and ES modules, hand-written SVG charts, no build step |
| `config/segments.json` | Universe and segment definitions |
| `test/` | `node:test` suites, mock CoinGecko, fake chain, recorded fixtures |
| `scripts/check-secrets.sh` | Secret scan for CI and the pre-commit hook |
| `demo-video/` | The demo video project (screen recordings of the real app, scenes, narration, mix) |
| `docs/` | README images, brand assets, one-page PDF |
| `data/` | Snapshots, watchlist, cache, devnet keypair (git-ignored) |

## Disclosure

- **Built during the hackathon.** The first commit is 4 Dec 2026
  ([f79ad2c](https://github.com/EmekaManuel/chain-health-radar/commit/f79ad2c)). No earlier code is
  reused.
- **AI use.** Written with help from an AI coding assistant, reviewed and tested by me. The demo
  video's narration, music and sound effects are AI-generated (ElevenLabs); its screen footage is
  recorded from the real app.
- **Libraries.** Runtime: `@solana/web3.js` v1 and `bs58`. Fonts: Geist, self-hosted under the SIL
  Open Font License. Demo video: Remotion and Playwright.
- **Data.** Market data from the CoinGecko API, under its terms. The memo prefix `chr:` comes from
  an earlier working name and is kept so existing attestations still verify.

## License

MIT, see [LICENSE](LICENSE).

---

Data by CoinGecko API. Built on Solana.
