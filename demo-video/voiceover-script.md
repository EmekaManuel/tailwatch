# Voiceover script

Voice: ElevenLabs "George" (model eleven_multilingual_v2). Source of truth is `src/vo.json`; word timings are in `src/vo-timing.json`. The hero moment is deliberately quiet: the product sounds carry it.

## 1. Cold open (dramatised)

- **c1** (6.8 s): Amara runs grants for a Solana ecosystem fund. Tomorrow, her committee decides where the next round goes.
- **c2** (2.9 s): She opens a price page. It shows one token.
- **c3** (6.2 s): Eleven corners to cover. Last quarter, one of them went quiet, and nobody saw it until the volume was gone.

## 2. The problem

- **p1** (2.5 s): Price pages show one token at a time.
- **p2** (6.4 s): Across 2,800 Solana tokens, seven in ten had almost no on-chain trading in the last day.
- **p3** (3.7 s): And when someone says, we flagged this early, nobody can check.

## 3. Reveal

- **r1** (3.9 s): This is Tailwatch. A smoke detector for the Solana long tail.
- **r2** (5.2 s): The CoinGecko API supplies the market data. Solana keeps the receipts.

## 4a. Product: Scan

- **s1** (7.1 s): Tailwatch scans about 2,800 tokens through the CoinGecko API, and sorts them into eleven segments.
- **s2** (6.7 s): Each gets a score out of one hundred, on four indicators: value, activity, concentration and depth.
- **s3** (5.9 s): Today, the whole ecosystem reads 50: Watch. Lending reads lowest, at 33.

## 4b. Product: Flag

- **f1** (8.2 s): Open Lending. Its on-chain liquidity behaves as if only 1.4 projects exist. Three tokens hold ninety-five percent.
- **f2** (4.7 s): Each flag shows its evidence, what else it could mean, and what to check on-chain.
- **f3** (5.6 s): Confidence is medium, because the segment is small. These are indicators, not proof.

## 4c. Product: Investigate and watch

- **w1** (4.7 s): Amara marks Lending as investigating. Today's score becomes her baseline.
- **w2** (9.8 s): Weeks later, the watchlist shows whether it improved. This is labelled sample data: DePIN deteriorated, Lending hasn't moved, Gaming recovered.
- **w3** (3.0 s): Scan. Flag. Investigate. Watch.

## 5. Hero moment

- **h1** (5.2 s): Anyone can say they saw it early. So every snapshot is hashed, and written to Solana.
- **h2** (2.4 s): Change one number, and the match breaks.

## 6. Live proof

- **l1** (2.8 s): Here is the whole loop, running on the real build.
- **l2** (3.4 s): Real build. Real snapshot. Real devnet check.

## 7. Under the hood

- **u1** (8.3 s): Under the hood: five CoinGecko endpoints, about 180 calls a refresh, joined into scores no single endpoint returns.
- **u2** (6.5 s): A SHA-256 fingerprint goes on Solana through the Memo program. Verify recomputes it.

## 8. Close

- **k1** (3.7 s): Tailwatch. Know which corner went quiet, before the money does.

Total: 306 words, 125 s of speech.
