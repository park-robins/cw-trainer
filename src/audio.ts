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

/**
 * By default iOS puts Web Audio in the "ambient" audio-session category, which the silent switch
 * mutes. A trainer should play like a media app, so ask for the "playback" category:
 *  - Safari 17+: navigator.audioSession.type = 'playback'
 *  - older iOS: playing any HTML <audio> element (here, a looping silent WAV) during a user
 *    gesture switches the page's session to playback, and Web Audio follows it.
 * Must be called from inside a tap/click handler (the first play() always is).
 */
const IS_IOS =
  /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform));
let silentEl: HTMLAudioElement | null = null;

/**
 * Make tones play with the iPhone in silent mode. Both methods run every time (cheap and idempotent),
 * because either one alone has been unreliable in home-screen (standalone) apps:
 *  1. navigator.audioSession.type = 'playback' (Safari 17+): marks the page as a media player.
 *  2. A looping silent <audio> element. While a media element plays, iOS puts the page in the
 *     playback category, which the silent switch doesn't mute, and Web Audio goes along with it.
 * Must run inside a tap/key handler the first time. After that iOS allows play() without one.
 */
function unlockIosAudio(): void {
  const nav = navigator as Navigator & { audioSession?: { type: string } };
  if (nav.audioSession) {
    try {
      if (nav.audioSession.type !== 'playback') nav.audioSession.type = 'playback';
    } catch {
      /* ignore */
    }
  }
  if (!IS_IOS) return;
  if (!silentEl) {
    silentEl = document.createElement('audio');
    silentEl.src = silentWav();
    silentEl.loop = true;
    silentEl.preload = 'auto';
    silentEl.setAttribute('playsinline', '');
    silentEl.setAttribute('x-webkit-airplay', 'deny');
  }
  if (silentEl.paused) void silentEl.play().catch(() => {});
}

/** Throw the silent loop away. A fresh element is made on the next tap. */
function dropSilentLoop(): void {
  if (!silentEl) return;
  silentEl.pause();
  silentEl.removeAttribute('src');
  silentEl.load(); // releases the media session
  silentEl = null;
}

/** 1 s of 8 kHz, 16-bit mono silence as a WAV data URI (16-bit PCM is the most widely supported). */
function silentWav(): string {
  const rate = 8000;
  const bytes = rate * 2;
  const buf = new ArrayBuffer(44 + bytes); // zero-filled = digital silence
  const v = new DataView(buf);
  const str = (o: number, t: string) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF'); v.setUint32(4, 36 + bytes, true); str(8, 'WAVE');
  str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, bytes, true);
  let bin = '';
  const u8 = new Uint8Array(buf);
  for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return 'data:audio/wav;base64,' + btoa(bin);
}

let shared: AudioContext | null = null;
const stateListeners = new Set<() => void>();

export function onAudioState(fn: () => void): void {
  stateListeners.add(fn);
}
const notify = () => stateListeners.forEach((fn) => fn());

export function audioRunning(): boolean {
  return shared?.state === 'running';
}

function create(): AudioContext {
  unlockIosAudio();
  const ctx = new AudioContext();
  ctx.onstatechange = notify;
  shared = ctx;
  notify();
  return ctx;
}

/**
 * One AudioContext for the whole app. Must be first called from a user gesture (iOS).
 * See installAudioKeepAlive for why it's thrown away whenever the app goes to the background.
 */
export function audioContext(): AudioContext {
  if (!shared || shared.state === 'closed') return create();
  unlockIosAudio();
  if (shared.state !== 'running') void shared.resume().catch(() => {});
  return shared;
}

/** Hard reset from a tap: brand-new context plus a short beep so you know sound works. */
export function resetAudio(opts: ToneOptions): void {
  const old = shared;
  shared = null;
  if (old) void old.close().catch(() => {});
  const ctx = create();
  void ctx.resume().catch(() => {});
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.frequency.value = opts.freq;
  osc.connect(gain);
  gain.connect(ctx.destination);
  const t = ctx.currentTime + 0.03;
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(Math.max(opts.volume, 0.2), t + 0.005);
  gain.gain.setValueAtTime(Math.max(opts.volume, 0.2), t + 0.15);
  gain.gain.linearRampToValueAtTime(0, t + 0.155);
  osc.start(t);
  osc.stop(t + 0.2);
}

/**
 * Close all audio when the app is hidden (switching apps, locking the phone).
 *
 * After iOS backgrounds a page, the old AudioContext and <audio> element often come back broken.
 * Sometimes the context even reports 'running' while staying silent, so checking its state can't
 * catch it. A fresh launch always works, so on every return we act like a fresh launch: the first
 * tap builds a brand-new context and silent loop.
 */
function releaseAudio(): void {
  player.stop();
  const old = shared;
  shared = null;
  if (old) {
    old.onstatechange = null;
    void old.close().catch(() => {});
  }
  dropSilentLoop();
}

/**
 * Wire app-wide audio housekeeping: any tap/key wakes audio (so it's ready before you hit Start),
 * and hiding the app releases it so the next tap starts clean.
 */
export function installAudioKeepAlive(): void {
  // Every tap: wake/replace the context if needed and make sure the silent-mode loop is playing.
  const wake = () => void audioContext();
  for (const ev of ['touchend', 'pointerdown', 'click', 'keydown'] as const) {
    document.addEventListener(ev, wake, { capture: true, passive: true });
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') releaseAudio();
    notify();
  });
}

/**
 * Live sidetone for keying: a continuously running oscillator whose gain is ramped up/down on
 * key down/up. The same ~4 ms shaping as playback keeps it click-free.
 */
export class Sidetone {
  private osc: OscillatorNode | null = null;
  private gain: GainNode | null = null;
  private ctx: AudioContext | null = null;

  down(opts: ToneOptions): void {
    const ctx = audioContext();
    if (this.ctx !== ctx) this.dispose(); // context was replaced (iOS recovery): rebuild nodes
    if (!this.osc || !this.gain) {
      this.ctx = ctx;
      this.osc = ctx.createOscillator();
      this.osc.type = 'sine';
      this.gain = ctx.createGain();
      this.gain.gain.value = 0;
      this.osc.connect(this.gain);
      this.gain.connect(ctx.destination);
      this.osc.start();
    }
    this.osc.frequency.value = opts.freq;
    this.ramp(ctx, opts.volume);
  }

  up(): void {
    if (shared && this.gain) this.ramp(shared, 0);
  }

  private ramp(ctx: AudioContext, to: number): void {
    const g = this.gain!.gain;
    const t = ctx.currentTime;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(to, t + 0.004);
  }

  dispose(): void {
    try {
      this.osc?.stop();
    } catch {
      /* not started */
    }
    this.osc?.disconnect();
    this.gain?.disconnect();
    this.osc = null;
    this.gain = null;
    this.ctx = null;
  }
}

interface Current {
  ctx: AudioContext;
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
    this.ctx = audioContext();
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
      const cur: Current = { ctx, osc, gain, t0, duration: tl.duration, resolve };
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
    if (!this.current) return 0;
    return Math.max(0, Math.min(this.current.ctx.currentTime - this.current.t0, this.current.duration));
  }

  stop(): void {
    const cur = this.current;
    if (!cur) return;
    const elapsed = this.elapsed();
    this.current = null;
    cur.osc.onended = null;
    const now = cur.ctx.currentTime;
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
