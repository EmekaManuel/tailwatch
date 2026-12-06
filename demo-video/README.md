# Tailwatch demo video: how to rebuild

Output: `final-demo.mp4` (1920×1080, 30 fps, H.264 + AAC, about −16 LUFS, under 3:00) and `final-demo.srt`.
This folder is separate from the app: nothing here is a runtime dependency of Tailwatch.

## What is real

- Screen recordings are the real Tailwatch UI, recorded by a script, not screenshots and not redrawn.
- Numbers on screen come from live snapshot `20261206T195723Z` (a real CoinGecko refresh, attested on Solana devnet).
- Sample data appears only in the labelled watchlist part; scene 1 is a tagged, fictional dramatisation.
- Full list of what is real, edited, or dramatised: [storyboard.md](storyboard.md).

## Rebuild

Needs Node 20+, ffmpeg, and (for audio) an ElevenLabs key in `demo-video/.env` (git-ignored, never printed):

```
ELEVENLABS_API_KEY=...
```

```sh
cd demo-video && npm install
# from the repo root, with the app's data/ folder present (snapshots are not committed):
npm run data        # saves real API responses to assets/data (needs the live app on :8792)
npm run record      # records the real UI into assets/clips (spins up throwaway servers on copies of data/)
node scripts/audio.mjs     # narration + word timings -> src/vo-timing.json (cached per line)
node scripts/music.mjs     # five music cues (cached)
node scripts/sfx.mjs       # sound effects (cached)
npm run render      # silent picture -> out/video-silent.mp4 (Remotion, via @remotion/renderer)
npm run mix         # narration + ducked music + effects, -16 LUFS, mux -> out/final.mp4
npm run srt         # final-demo.srt from word timings
npm run qa          # speech-to-text of every line, the mix and the music; loudness
npm run stills      # review stills -> out/stills
node scripts/readme-images.mjs  # designed README images -> ../docs/readme (real UI, framed and annotated)
```

Audio-only change (a line, a cue, levels)? Edit, then `node scripts/audio.mjs && npm run mix`; no re-render is needed
unless a line's length changed scene timing (then re-run `npm run render` too).

## Layout

| Path | What |
|---|---|
| `src/vo.json` | Narration, per scene and line (source of truth) |
| `src/vo-timing.json` | Word timings from ElevenLabs text-to-speech with timestamps |
| `src/timeline.mjs` | Scene lengths and cue times, shared by the visuals and the mixer |
| `src/scenes.jsx`, `src/components.jsx` | Remotion scenes and shared pieces (camera, spotlight, cursor, typed API card, kinetic text, honest tags) |
| `scripts/record.mjs`, `scripts/lib/recorder.mjs` | Recording of the real UI |
| `assets/data/` | Real API responses quoted in the video |
| `assets/clips/` | Recordings (large, git-ignored) and their event logs |
| `assets/audio/` | Narration, music and effects (git-ignored; regenerate) |

## Notes

- Remotion downloads Chrome Headless Shell on first render. If that fails, point `REMOTION_CHROME` at any Chrome or a Playwright `chrome-headless-shell`.
- If the app's UI changes, re-record (`npm run record`); camera and spotlight boxes are read from the recording's event log.
- The Remotion "Demo" composition is rendered through scripts, not the CLI.
