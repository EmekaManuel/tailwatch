# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **First audience: hackathon judges and grant teams.** The first impression decides: in a three-minute demo the app must read as a serious, modern product, then hold up when someone actually works in it.
- **Grant program managers** asking "which segments are losing momentum?"
- **Ecosystem leads** asking "is the cohort we backed recovering?"
- **Researchers** who want a brief with the caveats built in.

## Product Purpose

Chain Health Radar is an early-warning radar for the Solana long tail. It:
- reads CoinGecko API market data and on-chain DEX data;
- scores 11 ecosystem segments against the whole Solana universe;
- flags the segments that look like they are weakening;
- tracks whether a flagged segment recovers;
- writes each snapshot's fingerprint to Solana, so anyone can check what was flagged and when.

Success: the visitor sees at once where the ecosystem is going quiet, can open the evidence, and can mark a segment to investigate and watch.

## Positioning

- Segment-level health, not token prices.
- Every flag is an indicator with its evidence, benchmark and what to check. It is never a verdict.
- Each snapshot is fingerprinted on Solana (SPL Memo) and can be verified: MATCH, MISMATCH, UNATTESTED or ERROR.

## Operating Context

- **Radar:** overall health, the heatmap of segments by four indicators, the written reading, and alerts.
- **Segment sheet:** a deep link per segment, with flags, indicators, tokens and score history.
- **Watchlist:** the baseline score against the score now.
- **Methodology:** rendered from the scoring code.
- **Printable brief:** a version of the radar for print.
- **Data modes:** live, or demo mode on seeded sample data, which must stay clearly labelled as sample data.
- **Read-only mode** for public instances.
- **Keyboard shortcuts:** `/` to jump to a segment, `j`/`k` to move through the heatmap, `r` to refresh.

## Capabilities and Constraints

- Plain HTML, CSS and JavaScript ES modules with hand-written SVG charts and no build step. This stays.
- Ships the Geist and Geist Mono font files locally.
- **Status bands:** Healthy 70+, Watch 50–69, Weakening 35–49, Stressed below 35. Each status is shown by a shape as well as a colour.
- **Indicators:** value erosion 30%, activity drying up 30%, liquidity concentration 20%, liquidity depth 20%.
- **Confidence:** High, Medium or Low.

## Brand Commitments

- The name is Chain Health Radar.
- This caveat must stay visible: "Market signals from CoinGecko API are indicators, not proof of on-chain activity or project health."
- The attribution "Data by CoinGecko API" stays.

## Evidence on Hand

- Screenshots of the live data from 4 Dec 2026 in `docs/`.
- The devnet attestation transaction.
- The demo film in `demo-video/`.
- There are no testimonials, user counts or partnerships, and none may be invented.

## Product Principles

1. Indicators, not verdicts: always pair a score with its evidence and caveat.
2. Worst first: the interface leads with what is weakening.
3. Verifiable: what was flagged, and when, can be checked by anyone.
4. Calm density: a lot of data, shown without clutter.

## Accessibility & Inclusion

- Status is never shown by colour alone.
- Keyboard navigation throughout.
- `prefers-reduced-motion` is respected.
- Touch targets of at least 44px on mobile.

## Visual Direction (confirmed by the user, 6 Dec 2026)

- **Dark theme.**
- **Benchmarks:**
  - Linear and Vercel, for polish and micro-motion.
  - Phantom and Jupiter, for a Solana-native gradient accent.
  - Nansen, Arkham and Dune, for pro analytics density, charts and tables.
  - Stripe and Mercury, for clarity and trust.
- **Rejected:** the night-city illustration, generic navy-card dashboards, clutter, and weak typography.
