import { MORSE } from './morse';

/**
 * Timing in seconds.
 *
 * Standard ("PARIS") timing: the word PARIS plus its trailing word gap is exactly 50 units,
 * so at W words per minute one unit = 60 / (50 * W) = 1.2 / W seconds.
 * dit = 1u, dah = 3u, gap inside a character = 1u, between characters = 3u, between words = 7u.
 *
 * Farnsworth timing (ARRL, Jon Bloom KE3Z): characters keep their full character-speed shape,
 * but the gaps between characters and words are stretched so that the overall rate equals the
 * effective speed. Per word, PARIS has 31u of "inside character" time at char speed c, so the
 * total stretched gap time per word is
 *     ta = 60/s - 37.2/c = (60c - 37.2s) / (c * s)
 * and it is split in the same 3:7 ratio as normal: charGap = 3ta/19, wordGap = 7ta/19
 * (a word has 4 character gaps + 1 word gap = 4*3 + 7 = 19 parts).
 */
export interface Timing {
  unit: number;
  charGap: number;
  wordGap: number;
}

export function computeTiming(charWpm: number, effWpm: number): Timing {
  const unit = 1.2 / charWpm;
  if (effWpm >= charWpm) return { unit, charGap: 3 * unit, wordGap: 7 * unit };
  const ta = (60 * charWpm - 37.2 * effWpm) / (charWpm * effWpm);
  return { unit, charGap: (3 * ta) / 19, wordGap: (7 * ta) / 19 };
}

/** Length of one character's sound, from the start of the first element to the end of the last. */
export function charDuration(ch: string, timing: Timing): number {
  const code = MORSE[ch];
  if (!code) return 0;
  let d = 0;
  [...code].forEach((el, i) => {
    if (i > 0) d += timing.unit;
    d += el === '.' ? timing.unit : 3 * timing.unit;
  });
  return d;
}

export interface ToneEvent {
  start: number;
  end: number;
}

export interface CharSpan {
  char: string;
  /** When the character finishes sounding, relative to timeline start. */
  end: number;
}

export interface Timeline {
  tones: ToneEvent[];
  chars: CharSpan[];
  duration: number;
}

/** Turn text into a schedule of key-down intervals. Unknown characters are skipped. */
export function buildTimeline(text: string, timing: Timing, leadIn = 0.25): Timeline {
  const tones: ToneEvent[] = [];
  const chars: CharSpan[] = [];
  let t = leadIn;

  const words = text
    .toUpperCase()
    .split(/\s+/)
    .map((w) => [...w].filter((c) => c in MORSE))
    .filter((w) => w.length > 0);

  words.forEach((word, wi) => {
    if (wi > 0) t += timing.wordGap;
    word.forEach((ch, ci) => {
      if (ci > 0) t += timing.charGap;
      [...MORSE[ch]].forEach((el, ei) => {
        if (ei > 0) t += timing.unit;
        const d = el === '.' ? timing.unit : 3 * timing.unit;
        tones.push({ start: t, end: t + d });
        t += d;
      });
      chars.push({ char: ch, end: t });
    });
  });

  return { tones, chars, duration: t + 0.1 };
}
