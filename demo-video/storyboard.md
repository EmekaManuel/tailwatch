# Storyboard

Final length 2:52 (172.1 s), 1920x1080, 30 fps. Scene lengths are driven by the narration (src/vo-timing.json).

| # | Scene | Start | Length | What is on screen | Honesty tags and attribution | Music |
|---|---|---|---|---|---|---|
| 1 | cold | 0:00 | 18.4 s | Dramatised. Amara (fictional) and her committee deadline, a one-token price page, eleven segment tiles, one goes quiet. Cut to black. | DRAMATISED tag | uneasy |
| 2 | problem | 0:18 | 14.8 s | A field of 2,822 dots, one per real Solana token (snapshot 20261206T195723Z); 71% turn amber. A quote card: "We flagged this early." Can anyone check? | LIVE DATA tag, Data by CoinGecko API band | tense |
| 3 | reveal | 0:33 | 11.8 s | Logo and name, tagline, sponsor roles: CoinGecko API supplies the data, Solana keeps the receipts. | none (no market data on screen) | warm |
| 4 | scan | 0:45 | 21.4 s | Real recording of the dashboard on live data: hero score, heatmap, Lending row, plain-language summary. Typed card shows the real GET /api/latest response. | REAL SCREEN RECORDING + LIVE DATA tags, attribution band | warm |
| 5 | flag | 1:06 | 20.2 s | Real recording: open Lending, shape vs benchmark, liquidity concentration (1.4 projects), Flags tab, Could mean / Check on-chain folds. Typed card from GET /api/segment/lending. | REAL SCREEN RECORDING + LIVE DATA, attribution band | warm |
| 6 | watch | 1:27 | 21.7 s | Real recording: Mark as investigating, note, Save (baseline 33). Then the demo watchlist on sample data: DePIN deteriorating, Lending no change, Gaming improving. | LIVE DATA, then SAMPLE DATA bar (yellow) with no CoinGecko credit | warm |
| 7 | hero | 1:48 | 16.8 s | Real Verify on the live snapshot: hashes match the Solana memo (MATCH). A local copy of the snapshot file has one number edited; Verify again: MISMATCH with differing hash chunks. Narration steps aside. | REAL SCREEN RECORDING, SOLANA DEVNET, LIVE DATA; LOCAL TEST card | danger |
| 8 | proof | 2:05 | 21.5 s | Real recording of the whole loop with a checklist: Scan, Flag, Investigate, Watch, Verify (MATCH). Idle waits cut, typing sped up 3x. | REAL SCREEN RECORDING (edits stated), SOLANA DEVNET | resolve |
| 9 | hood | 2:27 | 16.8 s | Diagram: five CoinGecko endpoints (~180 calls) into scores, SHA-256, SPL Memo on Solana devnet, Verify. Real memo string shown. | SOLANA DEVNET, attribution band | resolve |
| 10 | close | 2:43 | 8.8 s | Logo, "Know which corner went quiet, before the money does.", repo link, hackathon credit, attribution and disclaimer. | Data by CoinGecko API + disclaimer | resolve |

## Where the footage comes from

- **Screen recordings** are the real Tailwatch UI, driven by scripts/record.mjs through Chrome (frames from Chrome's own screencast, re-timed to 30 fps). They run against *copies* of the data folder with no CoinGecko key, so recording spent no API calls and left the real watchlist untouched.
- **Live data** is snapshot 20261206T195723Z from a real CoinGecko refresh (181 API calls, 50 s), attested on Solana devnet.
- **Sample data** appears only in the watchlist part of scene 4c and is labelled on screen.
- **Dramatised**: scene 1 (Amara and her committee) is fictional and tagged as such. The price page there is illustrative, not a real product.
- The only edit to a recording is time: waits are cut and the note typing in scene 6 is sped up 3x, which is stated on screen. Overlays (cursor, click ripples, spotlights, cards) are added on top; the UI itself is never redrawn.
- The tamper test in scene 5 edits one number in a local copy of the stored snapshot file; the card says so. The edit is reverted after recording.
