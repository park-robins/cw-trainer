import { computeTiming, type Timing } from './timing';
import { loadData, saveData, type Data } from './store';
import type { ToneOptions } from './audio';

export const state: { data: Data } = { data: loadData() };

const listeners: Array<() => void> = [];

export function persist(): void {
  saveData(state.data);
}

export function onChange(fn: () => void): void {
  listeners.push(fn);
}

/** Notify all views that data changed so they re-render. */
export function emit(): void {
  for (const fn of listeners) fn();
}

export function currentTiming(): Timing {
  const s = state.data.settings;
  return computeTiming(s.charWpm, Math.min(s.effWpm, s.charWpm));
}

export function toneOpts(): ToneOptions {
  const s = state.data.settings;
  return { freq: s.freq, volume: s.volume };
}
