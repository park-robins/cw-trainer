import type { CharResult } from './scoring';

export type Mode = 'koch' | 'words' | 'callsigns' | 'icr';

export interface Settings {
  charWpm: number;
  effWpm: number;
  freq: number;
  volume: number;
  sessionMinutes: number;
  groupSize: number;
  lesson: number;
  focusWeak: boolean;
  advanceThreshold: number;
  icrCount: number;
}

export const DEFAULT_SETTINGS: Settings = {
  charWpm: 20,
  effWpm: 8,
  freq: 600,
  volume: 0.5,
  sessionMinutes: 5,
  groupSize: 5,
  lesson: 1,
  focusWeak: true,
  advanceThreshold: 90,
  icrCount: 50,
};

export interface CharStat {
  seen: number;
  correct: number;
  /** Last RECENT_WINDOW results, 1 = correct. Recent accuracy reflects where you are now. */
  recent: number[];
}

export interface Session {
  id: string;
  date: string; // ISO timestamp
  mode: Mode;
  lesson: number;
  charWpm: number;
  effWpm: number;
  seconds: number;
  sent: number;
  correct: number;
  accuracy: number;
  avgReactionMs?: number;
}

export interface Data {
  version: 1;
  settings: Settings;
  charStats: Record<string, CharStat>;
  /** Recent ICR reaction times in ms, per character. */
  reaction: Record<string, number[]>;
  confusions: Record<string, number>;
  sessions: Session[];
}

const KEY = 'cw-trainer:v1';
export const RECENT_WINDOW = 40;

export function emptyData(): Data {
  return { version: 1, settings: { ...DEFAULT_SETTINGS }, charStats: {}, reaction: {}, confusions: {}, sessions: [] };
}

export function parseData(raw: unknown): Data {
  if (!raw || typeof raw !== 'object' || (raw as Data).version !== 1) throw new Error('Not a CW trainer v1 export');
  const d = raw as Data;
  return {
    ...emptyData(),
    ...d,
    settings: { ...DEFAULT_SETTINGS, ...d.settings },
  };
}

export function loadData(): Data {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? parseData(JSON.parse(raw)) : emptyData();
  } catch {
    return emptyData();
  }
}

export function saveData(d: Data): void {
  localStorage.setItem(KEY, JSON.stringify(d));
}

export function recordResults(d: Data, results: readonly CharResult[]): void {
  for (const { char, ok } of results) {
    const s = (d.charStats[char] ??= { seen: 0, correct: 0, recent: [] });
    s.seen++;
    if (ok) s.correct++;
    s.recent.push(ok ? 1 : 0);
    if (s.recent.length > RECENT_WINDOW) s.recent.shift();
  }
}

export function recordConfusions(d: Data, confusions: Record<string, number>): void {
  for (const [k, v] of Object.entries(confusions)) d.confusions[k] = (d.confusions[k] ?? 0) + v;
}

export function recordReaction(d: Data, char: string, ms: number): void {
  const arr = (d.reaction[char] ??= []);
  arr.push(Math.round(ms));
  if (arr.length > RECENT_WINDOW) arr.shift();
}

export function recentAccuracy(s: CharStat | undefined): number | null {
  if (!s || s.recent.length === 0) return null;
  return s.recent.reduce((a, b) => a + b, 0) / s.recent.length;
}

export function average(xs: readonly number[] | undefined): number | null {
  return xs && xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
}

/**
 * Pick weights per character. The newest character gets extra exposure (it's the one you're learning);
 * with focusWeak on, characters under 90% recent accuracy come up more often in proportion to how weak they are.
 */
export function charWeights(chars: readonly string[], d: Data): number[] {
  const newest = chars[chars.length - 1];
  return chars.map((ch) => {
    let w = 1;
    if (ch === newest && chars.length > 2) w += 1;
    if (d.settings.focusWeak) {
      const s = d.charStats[ch];
      const acc = recentAccuracy(s);
      if (s && s.recent.length >= 10 && acc !== null && acc < 0.9) w += (0.9 - acc) * 10;
    }
    return w;
  });
}

export function newId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}
