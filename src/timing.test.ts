import { describe, expect, it } from 'vitest';
import { buildTimeline, charDuration, computeTiming } from './timing';

const end = (text: string, t: ReturnType<typeof computeTiming>) => buildTimeline(text, t, 0).duration - 0.1;

describe('timing', () => {
  it('unit is 1.2/WPM (PARIS standard)', () => {
    expect(computeTiming(20, 20).unit).toBeCloseTo(0.06);
  });

  it('PARIS at standard timing is 43 units of sound+gaps (50 incl. trailing word gap)', () => {
    const t = computeTiming(20, 20);
    expect(end('PARIS', t)).toBeCloseTo(43 * t.unit);
  });

  it.each([
    [20, 20],
    [20, 8],
    [20, 13],
    [25, 10],
  ])('one PARIS word period equals 60/effWPM seconds at %i/%i', (c, s) => {
    const t = computeTiming(c, s);
    expect(end('PARIS PARIS', t) - end('PARIS', t)).toBeCloseTo(60 / s);
  });

  it('Farnsworth keeps character shape at char speed', () => {
    expect(charDuration('K', computeTiming(20, 8))).toBeCloseTo(charDuration('K', computeTiming(20, 20)));
    expect(charDuration('K', computeTiming(20, 20))).toBeCloseTo(9 * 0.06); // dah dit dah = 3+1+1+1+3
  });

  it('effective faster than char speed falls back to standard', () => {
    expect(computeTiming(20, 30)).toEqual(computeTiming(20, 20));
  });

  it('skips unknown characters without breaking spacing', () => {
    const t = computeTiming(20, 20);
    expect(buildTimeline('K#M', t).chars.map((c) => c.char)).toEqual(['K', 'M']);
  });
});
