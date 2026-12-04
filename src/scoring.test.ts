import { describe, expect, it } from 'vitest';
import { score, truncateToChars } from './scoring';

describe('score', () => {
  it('perfect copy, ignoring case and spacing', () => {
    const r = score('KMKMM MMKKM', 'kmkmmmm kkm');
    expect(r.accuracy).toBe(1);
    expect(r.sentCount).toBe(10);
  });

  it('a dropped character costs one, not everything after it', () => {
    const r = score('KMURE', 'KURE');
    expect(r.correct).toBe(4);
    expect(r.results.find((x) => !x.ok)?.char).toBe('M');
  });

  it('records substitutions as confusions', () => {
    const r = score('VVVSS', 'V4VSS');
    expect(r.confusions).toEqual({ 'V>4': 1 });
    expect(r.correct).toBe(4);
  });

  it('counts extras without crediting them', () => {
    const r = score('KM', 'KXM');
    expect(r.correct).toBe(2);
    expect(r.extras).toBe(1);
  });

  it('empty copy is 0%', () => {
    expect(score('KMK', '').accuracy).toBe(0);
  });
});

describe('truncateToChars', () => {
  it('keeps group spacing', () => {
    expect(truncateToChars('KMKMM MMKKM KK', 7)).toBe('KMKMM MM');
    expect(truncateToChars('KMKMM MMKKM', 5)).toBe('KMKMM');
  });
});
