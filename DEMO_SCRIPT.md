# Demo video script (under 3 minutes)

## Before recording

1. Check that **Verify** shows MATCH on the latest live snapshot and the Explorer link opens. The
   devnet wallet was funded on 4 December 2026; if a snapshot is unattested, top it up at
   https://faucet.solana.com and run `npm run attest`.
2. Collect real history. Leave the live app running with `REFRESH_MINUTES=360 npm start` for as many
   days as possible before recording. With a week of snapshots, trends and sparklines fill in.
3. Open two tabs: the live app (`npm start`, port 8787) and the demo
   (`PORT=8788 npm run demo`). The watchlist part uses the demo unless your live history already
   shows a clear change.
4. Browser at 1440×900 or 1920×1080, zoom 100%, `.env` and terminal history out of frame. Reload
   just before recording so the opening motion plays.
5. Useful keys: `/` jumps to a segment, `j` and `k` move through the heatmap, `Esc` closes.
6. Numbers below are from the 4 December 2026, 20:37 UTC snapshot. **Read what is on screen on the
   day.**

## Script

| Time | On screen | Say |
|---|---|---|
| 0:00-0:20 | Live dashboard, header | "Solana has thousands of small tokens. Which corners are getting quiet? Tailwatch is a smoke detector for the ecosystem, built on the CoinGecko API. Today the ecosystem scores 48 out of 100 across about 2,800 tokens: weakening." |
| 0:20-0:50 | Heatmap, hover one cell, then "What this snapshot says" | "Eleven segments, worst first, on four indicators: value, activity, concentration, depth. And it says what the numbers mean: about 7 in 10 tokens had almost no on-chain trading in the last day. Over seven days, AI and agents did worst, and that is mostly one token." |
| 0:50-1:30 | Click Lending. Overview: shape and concentration. Flags tab: open "Could mean" and "Check on-chain" | "Lending reads weakest, at 23. Against the benchmark you can see where. Its on-chain liquidity behaves as if only 1.3 projects exist. Each flag shows the evidence, other explanations, what to check on-chain and how confident we are: medium, because the segment is small. These are indicators, not proof." |
| 1:30-1:55 | "Mark as investigating", type a note, save. Switch to the demo tab, Watchlist, SAMPLE DATA bar visible | "I mark it as investigating, and today's score becomes the baseline. To show what happens over weeks, this is the demo, on clearly labelled sample data: Gaming recovered, DePIN deteriorated, Lending has not moved. Scan, flag, investigate, watch, see whether it improved." |
| 1:55-2:30 | Live tab. "Attested on Solana", open Explorer, then Verify | "Each snapshot is hashed and written to Solana with the Memo program. Here is the transaction on Explorer. Verify recomputes the hash from the stored data and compares the two, side by side: match. What we flagged, and when, cannot be quietly rewritten." |
| 2:30-2:50 | Export, segment brief; then "Copy as post" | "For grant programs, ecosystem teams and researchers: a ranked list of where to look next, a printable brief with the caveats built in, a post ready to share, and a record anyone can check." |

## Optional terminal shot

```sh
npm run verify
```

## X thread draft

1. Which parts of Solana are getting quiet? I built Tailwatch for the Long Tail hackathon:
   segment health from the CoinGecko API, with each snapshot fingerprinted on Solana.
   @coingecko_api @superteam [ATTACH docs/readme/hero.png]
2. One reading from 4 Dec: about 7 in 10 of some 2,800 Solana tokens had under $1k of on-chain
   volume in 24h, or no trade in their top pool. An indicator worth investigating, not proof of
   inactivity. Data by CoinGecko API.
3. Flags come with evidence, other explanations and on-chain checks, and a watchlist shows whether
   things improve. [ATTACH docs/readme/flags.png, docs/readme/verify.png]
4. Don't take my word for when something was flagged: https://explorer.solana.com/tx/5FezyVKmwKPJQ17cgzQtPgve3ZciZGsLhu3YPEKjouwemNUMNFUmT5ZufkTA98JYVzHsgA7VGsiRyCffRpKw3nJp?cluster=devnet
   [ADD VIDEO LINK]

## Before you submit

- [ ] Re-read the Superteam Earn listing for tracks, rules and required fields.
- [ ] Claim Analyst access by **12 Dec 2026, 23:59 UTC** if you have not.
- [ ] **Make the GitHub repository public** (it is private now), after `npm run check-secrets` passes.
- [ ] Add the video link to `SUBMISSION.md` and the thread.
- [ ] Update the figures if you quote a newer snapshot.
- [ ] Submit before **15 Dec 2026, 23:59 UTC**.
