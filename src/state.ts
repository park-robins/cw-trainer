import { computeTiming, type Timing } from './timing';
import { loadData, mergeData, saveData, serialize, type Data } from './store';
import { loadSyncConfig, syncNow } from './sync';
import type { ToneOptions } from './audio';

export const state: { data: Data } = { data: loadData() };

const listeners: Array<() => void> = [];

/** Save locally and schedule a background sync (if sync is set up). */
export function persist(): void {
  saveData(state.data);
  requestSync();
}

export function onChange(fn: () => void): void {
  listeners.push(fn);
}

/** Notify all views that data changed so they re-render. */
export function emit(): void {
  for (const fn of listeners) fn();
}

/** Call whenever settings change, so the newest settings win when devices merge. */
export function touchSettings(): void {
  state.data.settingsUpdatedAt = new Date().toISOString();
}

export function currentTiming(): Timing {
  const s = state.data.settings;
  return computeTiming(s.charWpm, Math.min(s.effWpm, s.charWpm));
}

export function toneOpts(): ToneOptions {
  const s = state.data.settings;
  return { freq: s.freq, volume: s.volume };
}

// --- Sync orchestration --------------------------------------------------------------------------

export type SyncState = 'off' | 'syncing' | 'ok' | 'error';
export const syncStatus: { state: SyncState; message: string } = { state: 'off', message: '' };
const syncListeners: Array<() => void> = [];

export function onSyncStatus(fn: () => void): void {
  syncListeners.push(fn);
}

function setSync(s: SyncState, message = ''): void {
  syncStatus.state = s;
  syncStatus.message = message;
  for (const fn of syncListeners) fn();
}

let timer = 0;
let running = false;
let again = false;

export function requestSync(delayMs = 1500): void {
  if (!loadSyncConfig()) return;
  clearTimeout(timer);
  timer = window.setTimeout(() => void runSync(), delayMs);
}

export async function runSync(): Promise<void> {
  if (!loadSyncConfig()) {
    setSync('off');
    return;
  }
  if (running) {
    again = true;
    return;
  }
  running = true;
  setSync('syncing', 'Syncing…');
  try {
    const before = serialize(state.data);
    const { data } = await syncNow(state.data);
    // Fold in anything recorded locally while the network call was in flight.
    const changedMeanwhile = serialize(state.data) !== before;
    state.data = changedMeanwhile ? mergeData(state.data, data) : data;
    saveData(state.data);
    emit();
    if (changedMeanwhile) again = true;
    setSync('ok', `Synced ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`);
  } catch (err) {
    setSync('error', navigator.onLine ? (err as Error).message : 'Offline. Will sync when you are back online.');
  } finally {
    running = false;
    if (again) {
      again = false;
      requestSync(500);
    }
  }
}
