# CW Trainer

A personal Morse trainer using the Koch method with Farnsworth timing. Vite + TypeScript, no framework, no backend.

```sh
npm install
npm run dev      # http://localhost:5173
npm test         # timing + scoring + content tests
npm run build
```

## Modes
- **Copy:** listen to Koch groups, words/abbreviations, or callsigns and type what you hear. Scoring uses edit-distance alignment, so one dropped character costs one point. It tracks confusions ("V heard as 4") and offers to advance a lesson at ≥90% on a full-length session.
- **Send:** on-screen dual paddle (touch, squeeze both) or keyboard (`[` `]`, arrows, `Z` `X`, Left/Right Ctrl from a Vail adapter). It drives an iambic A/B keyer with live sidetone and decoding. Prompts are learned characters, words, callsigns or QSO phrases. Scored per character, with letter/word spacing feedback. 6+ dits erases the last word.
- **Instant Recognition:** one character at a time, measuring reaction time. Missed characters replay.
- **Progress:** per-character recent accuracy (last 40), weakest first, plus session history, streak, and "Copy today as PROGRESS.md row".
- **Settings:** speeds, tone, lesson, session length, weak-character weighting. Shows the computed Farnsworth gaps.

## Layout
| File | What |
|---|---|
| `src/morse.ts` | Code table, LCWO Koch order |
| `src/timing.ts` | PARIS/Farnsworth math → tone timeline |
| `src/audio.ts` | Web Audio player: scheduled on the audio clock, raised-cosine keying envelope |
| `src/keyer.ts` | Iambic A/B keyer state machine (injectable clock) + pattern decoder |
| `src/scoring.ts` | Levenshtein alignment, per-character results |
| `src/content.ts` | Koch groups, callsigns, CW words |
| `src/store.ts` | Data model, stats rebuild, merge, weak-character weighting |
| `src/sync.ts` | GitHub Gist pull → merge → push |
| `src/views/*` | UI for each tab |

## Data and sync
Sessions are the source of truth: each one stores its raw per-character results, and all stats are rebuilt from them (`rebuildStats`). That makes `mergeData` a union of sessions plus last-writer-wins settings, which is commutative and idempotent. Two devices can sync in any order, any number of times, without double counting.

Optional sync uses a private GitHub Gist (`cw-trainer.json`). Each device needs a classic token with only the `gist` scope (Settings → Sync). It syncs on open, when you return to the app, after each session, and when the device comes back online. "Reset all" sets `resetAt`, which removes older sessions on every device.
