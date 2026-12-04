import { MORSE } from './morse';

export type Paddle = 'dit' | 'dah';

/** Side effects the keyer needs. Injected so tests can drive it with a fake clock. */
export interface KeyerIO {
  setTimer(ms: number, fn: () => void): unknown;
  clearTimer(handle: unknown): void;
  keyDown(e: Paddle): void;
  keyUp(e: Paddle): void;
  /** Called after an element's trailing space when there is nothing more to send. */
  idle(): void;
}

/**
 * Iambic keyer, the same logic as the keyer inside a radio like the IC-7300.
 *
 * - Each element is followed by a 1-unit space. The paddles are only "read" at the end of that space.
 * - Holding one paddle repeats that element. Squeezing both alternates (dah-dit-dah-dit = C).
 * - Mode B (common default): element memory. A paddle tapped while an element is sounding is
 *   queued, and if the opposite paddle is held when an element starts, one opposite element is
 *   guaranteed to follow even if you release both mid-element. So when squeezing a C, release
 *   during the 3rd element. Release during the 4th and you get an extra dah.
 * - Mode A: no memory. Only what you're holding at the end of each space counts. It's less
 *   forgiving of quick taps, but you release on the last element.
 */
export class IambicKeyer {
  private held: Record<Paddle, boolean> = { dit: false, dah: false };
  private mem: Record<Paddle, boolean> = { dit: false, dah: false };
  private current: Paddle | null = null;
  private last: Paddle | null = null;
  private timer: unknown = null;

  constructor(
    private io: KeyerIO,
    public unitMs: number,
    public mode: 'A' | 'B' = 'B',
  ) {}

  get busy(): boolean {
    return this.current !== null;
  }

  press(p: Paddle, down: boolean): void {
    if (this.held[p] === down) return;
    this.held[p] = down;
    if (!down) return;
    if (this.busy) {
      if (this.mode === 'B') this.mem[p] = true;
      return;
    }
    this.last = null;
    this.next();
  }

  /** Stop immediately (e.g. leaving the screen). */
  reset(): void {
    if (this.timer !== null) this.io.clearTimer(this.timer);
    this.timer = null;
    if (this.current) this.io.keyUp(this.current);
    this.current = null;
    this.last = null;
    this.held = { dit: false, dah: false };
    this.mem = { dit: false, dah: false };
  }

  private pick(): Paddle | null {
    const { dit, dah } = this.held;
    if (!this.last) return dit ? 'dit' : dah ? 'dah' : null;
    const opp: Paddle = this.last === 'dit' ? 'dah' : 'dit';
    if (this.mem[opp]) return opp;
    if (dit && dah) return opp;
    if (this.mem[this.last] || this.held[this.last]) return this.last;
    if (this.held[opp]) return opp;
    return null;
  }

  private next(): void {
    const e = this.pick();
    if (!e) {
      this.current = null;
      this.timer = null;
      this.mem = { dit: false, dah: false };
      this.io.idle();
      return;
    }
    this.send(e);
  }

  private send(e: Paddle): void {
    const opp: Paddle = e === 'dit' ? 'dah' : 'dit';
    this.current = e;
    this.last = e;
    this.mem[e] = false;
    if (this.mode === 'B' && this.held[opp]) this.mem[opp] = true;
    this.io.keyDown(e);
    this.timer = this.io.setTimer((e === 'dit' ? 1 : 3) * this.unitMs, () => {
      this.io.keyUp(e);
      this.timer = this.io.setTimer(this.unitMs, () => this.next());
    });
  }
}

const REVERSE: Record<string, string> = Object.fromEntries(Object.entries(MORSE).map(([ch, code]) => [code, ch]));

/** "-.-" -> "K". Unknown patterns return null. */
export function decodePattern(pattern: string): string | null {
  return REVERSE[pattern] ?? null;
}

/** Six or more dits = "error, disregard last word" (operators send 8 dits; anything 6+ counts). */
export function isErasePattern(pattern: string): boolean {
  return /^\.{6,}$/.test(pattern);
}
