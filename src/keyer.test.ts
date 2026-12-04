import { describe, expect, it } from 'vitest';
import { decodePattern, IambicKeyer, isErasePattern, type KeyerIO } from './keyer';

const U = 60; // unit ms (20 WPM)

/** Fake clock + keyer harness that records the element pattern it sends. */
function harness(mode: 'A' | 'B' = 'B') {
  let now = 0;
  let timers: Array<{ at: number; fn: () => void; id: number }> = [];
  let id = 0;
  let out = '';
  let idles = 0;
  const io: KeyerIO = {
    setTimer: (ms, fn) => {
      timers.push({ at: now + ms, fn, id: ++id });
      return id;
    },
    clearTimer: (h) => {
      timers = timers.filter((t) => t.id !== h);
    },
    keyDown: (e) => (out += e === 'dit' ? '.' : '-'),
    keyUp: () => {},
    idle: () => idles++,
  };
  const keyer = new IambicKeyer(io, U, mode);
  const advance = (ms: number) => {
    const end = now + ms;
    for (;;) {
      timers.sort((a, b) => a.at - b.at);
      const t = timers[0];
      if (!t || t.at > end) break;
      timers.shift();
      now = t.at;
      t.fn();
    }
    now = end;
  };
  return { keyer, advance, out: () => out, idles: () => idles };
}

describe('IambicKeyer', () => {
  it('a quick tap sends exactly one dit', () => {
    const h = harness();
    h.keyer.press('dit', true);
    h.advance(20);
    h.keyer.press('dit', false);
    h.advance(500);
    expect(h.out()).toBe('.');
    expect(h.idles()).toBe(1);
  });

  it('holding a paddle repeats the element', () => {
    const h = harness();
    h.keyer.press('dah', true);
    h.advance(4 * U * 3 - 1); // three full dah+space periods, just short of the 4th start
    h.keyer.press('dah', false);
    h.advance(1000);
    expect(h.out()).toBe('---');
  });

  it('mode B squeeze: release during the 3rd element and the 4th still comes = C (-.-.)', () => {
    const h = harness('B');
    h.keyer.press('dah', true);
    h.advance(10);
    h.keyer.press('dit', true);
    h.advance(4 * U + 2 * U + 10); // into the 3rd element (dah)
    h.keyer.press('dah', false);
    h.keyer.press('dit', false);
    h.advance(1000);
    expect(h.out()).toBe('-.-.');
  });

  it('mode B squeeze: releasing during the 4th element adds an extra dah (the classic Mode B gotcha)', () => {
    const h = harness('B');
    h.keyer.press('dah', true);
    h.advance(10);
    h.keyer.press('dit', true);
    h.advance(4 * U + 2 * U + 4 * U + 10); // into the 4th element (dit)
    h.keyer.press('dah', false);
    h.keyer.press('dit', false);
    h.advance(1000);
    expect(h.out()).toBe('-.-.-');
  });

  it('mode A squeeze: release during the 4th element = C (-.-.)', () => {
    const h = harness('A');
    h.keyer.press('dah', true);
    h.advance(10);
    h.keyer.press('dit', true);
    h.advance(4 * U + 2 * U + 4 * U + 10);
    h.keyer.press('dah', false);
    h.keyer.press('dit', false);
    h.advance(1000);
    expect(h.out()).toBe('-.-.');
  });

  it('mode B memory: a dit tapped during a dah is not lost (-. = N)', () => {
    const h = harness('B');
    h.keyer.press('dah', true);
    h.advance(30);
    h.keyer.press('dah', false);
    h.keyer.press('dit', true);
    h.advance(20);
    h.keyer.press('dit', false); // released long before the dah ends
    h.advance(1000);
    expect(h.out()).toBe('-.');
  });

  it('mode B sends one extra opposite element after releasing a squeeze mid-element', () => {
    const h = harness('B');
    h.keyer.press('dit', true);
    h.keyer.press('dah', true); // squeeze from the start
    h.advance(U / 2); // mid first dit
    h.keyer.press('dit', false);
    h.keyer.press('dah', false);
    h.advance(1000);
    expect(h.out()).toBe('.-');
  });

  it('mode A stops when the squeeze is released mid-element', () => {
    const h = harness('A');
    h.keyer.press('dit', true);
    h.keyer.press('dah', true);
    h.advance(U / 2);
    h.keyer.press('dit', false);
    h.keyer.press('dah', false);
    h.advance(1000);
    expect(h.out()).toBe('.');
  });

  it('reset stops output', () => {
    const h = harness();
    h.keyer.press('dit', true);
    h.advance(U / 2);
    h.keyer.reset();
    h.advance(1000);
    expect(h.out()).toBe('.');
    expect(h.keyer.busy).toBe(false);
  });
});

describe('decoding', () => {
  it('maps patterns back to characters', () => {
    expect(decodePattern('-.-')).toBe('K');
    expect(decodePattern('-...-')).toBe('=');
    expect(decodePattern('......-')).toBeNull();
  });
  it('recognizes the erase signal', () => {
    expect(isErasePattern('........')).toBe(true);
    expect(isErasePattern('.....')).toBe(false); // that's a 5
  });
});
