import { describe, expect, it } from 'vitest';
import { fillToDuration, kochGroup, randomCallsign, wordDuration, wordsFor } from './content';
import { computeTiming } from './timing';

describe('content', () => {
  it('Koch groups only use given characters', () => {
    const g = Array.from({ length: 200 }, () => kochGroup(['K', 'M'], [1, 1], 5)).join('');
    expect(g).toMatch(/^[KM]+$/);
  });

  it('callsigns look like callsigns', () => {
    for (let i = 0; i < 500; i++) expect(randomCallsign()).toMatch(/^[A-Z0-9]{1,3}\d?[A-Z]{1,3}(\/(P|M|QRP|4))?$/);
  });

  it('words are filtered to learned characters', () => {
    const w = wordsFor(['K', 'M', 'U', 'R', 'E', 'S', 'N', 'A']);
    expect(w).toContain('NAME');
    expect(w.every((x) => /^[KMURESNA]+$/.test(x))).toBe(true);
  });

  it('fills roughly to the requested duration', () => {
    const t = computeTiming(20, 8);
    const text = fillToDuration(() => 'KMKMK', 60, t);
    const words = text.split(' ');
    const total = words.reduce((a, w) => a + wordDuration(w, t), 0) + (words.length - 1) * t.wordGap;
    expect(total).toBeGreaterThanOrEqual(60);
    expect(total).toBeLessThan(60 + wordDuration('KMKMK', t) + t.wordGap + 0.001);
  });
});

describe('sending prompts', () => {
  it('phrases only contain sendable characters', async () => {
    const { randomPhrase } = await import('./content');
    const { MORSE } = await import('./morse');
    for (let i = 0; i < 300; i++) {
      for (const ch of randomPhrase()) expect(ch === ' ' || ch in MORSE).toBe(true);
    }
  });
});
