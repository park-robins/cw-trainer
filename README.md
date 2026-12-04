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
- **Instant Recognition:** one character at a time, measuring reaction time. Missed characters replay.
- **Progress:** per-character recent accuracy (last 40), weakest first, plus session history, streak, and "Copy today as PROGRESS.md row".
- **Settings:** speeds, tone, lesson, session length, weak-character weighting. Shows the computed Farnsworth gaps.

## Layout
| File | What |
|---|---|
| `src/morse.ts` | Code table, LCWO Koch order |
| `src/timing.ts` | PARIS/Farnsworth math → tone timeline |
| `src/audio.ts` | Web Audio player: scheduled on the audio clock, raised-cosine keying envelope |
| `src/scoring.ts` | Levenshtein alignment, per-character results |
| `src/content.ts` | Koch groups, callsigns, CW words |
| `src/store.ts` | localStorage data model, stats, weak-character weighting |
| `src/views/*` | UI for each tab |

Data lives in the browser's localStorage. Use Export JSON for backups.
