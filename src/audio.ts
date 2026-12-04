import type { Timeline } from './timing';

export interface ToneOptions {
  freq: number;
  volume: number;
}

export interface PlayResult {
  completed: boolean;
  /** Seconds of the timeline that played before completion or stop. */
  elapsed: number;
}

/**
 * Rise/fall time for each element. Hard on/off keying makes broadband "key clicks", the same
 * splatter a badly shaped transmitter puts on the band. A raised-cosine edge of ~5 ms keeps the
 * tone clean. Real rigs shape their CW the same way.
 */
const RAMP = 0.005;
/** Scheduling headroom so the first element isn't clipped. */
export const START_OFFSET = 0.05;

function rampCurve(from: number, to: number, n = 32): Float32Array {
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) c[i] = from + ((to - from) * (1 - Math.cos((Math.PI * i) / (n - 1)))) / 2;
  return c;
}

interface Current {
  osc: OscillatorNode;
  gain: GainNode;
  t0: number;
  duration: number;
  resolve: (r: PlayResult) => void;
}

/**
 * Everything is scheduled up front on the audio clock (AudioContext.currentTime), not with
 * setTimeout. JS timers drift and jitter by milliseconds; the audio clock is sample-accurate,
 * so the code timing is exact even while the UI thread is busy.
 */
export class MorsePlayer {
  private ctx: AudioContext | null = null;
  private current: Current | null = null;

  private context(): AudioContext {
    this.ctx ??= new AudioContext();
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  get isPlaying(): boolean {
    return this.current !== null;
  }

  play(tl: Timeline, opts: ToneOptions): Promise<PlayResult> {
    this.stop();
    const ctx = this.context();
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = opts.freq;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    osc.connect(gain);
    gain.connect(ctx.destination);

    const t0 = ctx.currentTime + START_OFFSET;
    const up = rampCurve(0, opts.volume);
    const down = rampCurve(opts.volume, 0);
    for (const tone of tl.tones) {
      const r = Math.min(RAMP, (tone.end - tone.start) / 3);
      gain.gain.setValueCurveAtTime(up, t0 + tone.start, r);
      gain.gain.setValueCurveAtTime(down, t0 + tone.end - r, r);
    }
    osc.start(t0);
    osc.stop(t0 + tl.duration);

    return new Promise((resolve) => {
      const cur: Current = { osc, gain, t0, duration: tl.duration, resolve };
      this.current = cur;
      osc.onended = () => {
        if (this.current !== cur) return;
        this.current = null;
        osc.disconnect();
        gain.disconnect();
        resolve({ completed: true, elapsed: tl.duration });
      };
    });
  }

  elapsed(): number {
    if (!this.current || !this.ctx) return 0;
    return Math.max(0, Math.min(this.ctx.currentTime - this.current.t0, this.current.duration));
  }

  stop(): void {
    const cur = this.current;
    if (!cur || !this.ctx) return;
    const elapsed = this.elapsed();
    this.current = null;
    cur.osc.onended = null;
    const now = this.ctx.currentTime;
    cur.gain.gain.cancelScheduledValues(now);
    cur.gain.gain.setTargetAtTime(0, now, 0.002); // quick fade, no click
    try {
      cur.osc.stop(now + 0.02);
    } catch {
      /* already stopped */
    }
    setTimeout(() => {
      cur.osc.disconnect();
      cur.gain.disconnect();
    }, 50);
    cur.resolve({ completed: false, elapsed });
  }
}

export const player = new MorsePlayer();
