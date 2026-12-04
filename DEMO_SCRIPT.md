# Demo video script (2 minutes)

## Before recording

1. Fund the devnet attestation address shown in the app at https://faucet.solana.com, then run
   `npm run attest`. Check that **Verify** shows MATCH and the Explorer link opens.
2. Collect real history. Leave the live app running with `REFRESH_MINUTES=360 npm start` for as many
   days as possible before recording.
3. Open two tabs: the live app (`npm start`, port 8787) and the demo
   (`PORT=8788 npm run demo`). The watchlist part uses the demo unless your live history already
   shows a clear change.
4. Browser at 1280×720 or 1920×1080, zoom 100%, `.env` and terminal history out of frame.
5. Numbers below are from 4 December 2026. **Read what is on screen on the day.**

## Script

| Time | On screen | Say |
|---|---|---|
| 0:00-0:10 | Live dashboard | "Solana has thousands of small tokens. Which corners are getting quiet? Chain Health Radar is a smoke detector for the ecosystem, built on the CoinGecko API." |
| 0:10-0:30 | Heatmap, then the radar scope | "Eleven segments, worst first, across about 2,800 tokens. Four indicators: value, activity, concentration, depth. Today Lending scores lowest at 23, against 49 for Solana as a whole." |
| 0:30-1:00 | Click Lending. Radar shape, then a flag; expand "Possible explanations and on-chain checks"; scroll to concentration and tokens | "Every flag shows its evidence against the benchmark. Liquidity here behaves as if only 1.3 projects hold it. This is an indicator, not proof, so it lists other explanations, what to check on-chain, and how confident we are: medium, because the segment is small." |
| 1:00-1:25 | Mark as investigating on live. Switch to the demo tab, Watchlist, with the SAMPLE DATA banner visible | "I mark it as investigating, and that score becomes the baseline. To show what happens over weeks, here is the demo, on clearly labelled sample data: Gaming was flagged 18 days ago and has recovered; DePIN has deteriorated; Lending has not moved. Scan, flag, investigate, watch, see whether it improved." |
| 1:25-1:45 | Back to the live tab. Attestation panel, Explorer link, then Verify | "Each snapshot is hashed and written to Solana with the Memo program. Here is the transaction on Explorer. Verify recomputes the hash from the stored data and compares: MATCH. Nobody can quietly rewrite what we flagged, or when." |
| 1:45-2:00 | Export brief | "For grant programs, ecosystem teams and researchers: a ranked list of where to look next, a brief with the caveats built in, and a record anyone can check." |

## Optional terminal shot

```sh
npm run verify
```

## X thread draft

1. Which parts of Solana are getting quiet? I built Chain Health Radar for the Long Tail hackathon:
   segment health from the @coingecko API, with each snapshot fingerprinted on Solana.
   @SuperteamEarn [ATTACH docs/dashboard.png]
2. One finding from 4 Dec: about 7 in 10 of some 2,800 Solana tokens had under $1k of on-chain
   volume in 24h, or no trade in their top pool. An indicator worth investigating, not proof of
   inactivity. Data by CoinGecko API.
3. Flags come with evidence, other explanations and on-chain checks, and a watchlist shows whether
   things improve. [ATTACH docs/segment-evidence.png]
4. Don't take my word for when something was flagged: [ADD EXPLORER LINK] [ADD VIDEO LINK]

## Before you submit

- [ ] Re-read the Superteam Earn listing for tracks, rules and required fields.
- [ ] **Make the GitHub repository public** (it is private now), after `npm run check-secrets` passes.
- [ ] Add the video and Explorer links to `SUBMISSION.md` and the thread.
- [ ] Update the figures if you quote a newer snapshot.
- [ ] Submit before **15 Dec 2026, 23:59 UTC**.
