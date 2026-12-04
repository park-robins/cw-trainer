import type { CharResult } from './scoring';

export type Mode = 'koch' | 'words' | 'callsigns' | 'icr' | 'send';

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
  sendWpm: number;
  keyerMode: 'A' | 'B';
  swapPaddles: boolean;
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
  sendWpm: 15,
  keyerMode: 'B',
  swapPaddles: false,
};

export interface CharStat {
  seen: number;
  correct: number;
  /** Last RECENT_WINDOW results, 1 = correct. Recent accuracy reflects where you are now. */
  recent: number[];
}

/** Per-character raw results for one session. Stats are always rebuilt from these. */
export interface SessionDetail {
  /** char -> results in order, e.g. "1101" = right, right, wrong, right. */
  results: Record<string, string>;
  /** "sent>got" -> count */
  confusions?: Record<string, number>;
  /** char -> ICR reaction times (ms), correct answers only */
  reactions?: Record<string, number[]>;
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
  /** Send sessions: average silence between letters / words, in ms. */
  gaps?: { charMs: number | null; wordMs: number | null };
  detail?: SessionDetail;
}

/**
 * Sessions are the source of truth. charStats / reaction / confusions are derived caches,
 * rebuilt by rebuildStats(). Syncing two devices is then just a union of sessions.
 * Running totals would double-count on every merge.
 */
export interface Data {
  version: 1;
  settings: Settings;
  /** When settings last changed. On merge, the newer settings win (last-writer-wins). */
  settingsUpdatedAt: string;
  /** "Reset all" time. Sessions older than this are dropped on every device during merge. */
  resetAt?: string;
  sessions: Session[];
  charStats: Record<string, CharStat>;
  reaction: Record<string, number[]>;
  confusions: Record<string, number>;
}

const KEY = 'cw-trainer:v1';
export const RECENT_WINDOW = 40;

export function emptyData(): Data {
  return {
    version: 1,
    settings: { ...DEFAULT_SETTINGS },
    settingsUpdatedAt: '',
    sessions: [],
    charStats: {},
    reaction: {},
    confusions: {},
  };
}

export function parseData(raw: unknown): Data {
  if (!raw || typeof raw !== 'object' || (raw as Data).version !== 1) throw new Error('Not a CW trainer v1 export');
  const d = raw as Partial<Data>;
  const out: Data = {
    ...emptyData(),
    settings: { ...DEFAULT_SETTINGS, ...d.settings },
    settingsUpdatedAt: d.settingsUpdatedAt ?? '',
    resetAt: d.resetAt,
    sessions: Array.isArray(d.sessions) ? d.sessions : [],
  };
  rebuildStats(out);
  return out;
}

/** What gets stored/synced. Derived stats are left out. */
export function serialize(d: Data): string {
  const { charStats: _c, reaction: _r, confusions: _f, ...rest } = d;
  return JSON.stringify(rest);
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
  localStorage.setItem(KEY, serialize(d));
}

export function buildDetail(
  results: readonly CharResult[],
  confusions: Record<string, number>,
  reactions: ReadonlyArray<readonly [string, number]> = [],
): SessionDetail {
  const r: Record<string, string> = {};
  for (const { char, ok } of results) r[char] = (r[char] ?? '') + (ok ? '1' : '0');
  const detail: SessionDetail = { results: r };
  if (Object.keys(confusions).length) detail.confusions = { ...confusions };
  if (reactions.length) {
    detail.reactions = {};
    for (const [ch, ms] of reactions) (detail.reactions[ch] ??= []).push(Math.round(ms));
  }
  return detail;
}

/** Recompute all derived stats from sessions, oldest first so "recent" windows are correct. */
export function rebuildStats(d: Data): void {
  d.sessions.sort((a, b) => a.date.localeCompare(b.date));
  d.charStats = {};
  d.reaction = {};
  d.confusions = {};
  for (const s of d.sessions) {
    // Per-character stats measure receiving; sending is scored separately.
    if (!s.detail || s.mode === 'send') continue;
    for (const [ch, seq] of Object.entries(s.detail.results)) {
      const st = (d.charStats[ch] ??= { seen: 0, correct: 0, recent: [] });
      for (const bit of seq) {
        const ok = bit === '1' ? 1 : 0;
        st.seen++;
        st.correct += ok;
        st.recent.push(ok);
      }
      if (st.recent.length > RECENT_WINDOW) st.recent = st.recent.slice(-RECENT_WINDOW);
    }
    for (const [k, v] of Object.entries(s.detail.confusions ?? {})) d.confusions[k] = (d.confusions[k] ?? 0) + v;
    for (const [ch, xs] of Object.entries(s.detail.reactions ?? {})) {
      const arr = (d.reaction[ch] = [...(d.reaction[ch] ?? []), ...xs]);
      if (arr.length > RECENT_WINDOW) d.reaction[ch] = arr.slice(-RECENT_WINDOW);
    }
  }
}

/**
 * Merge two copies of the data (e.g. phone + laptop). Commutative and idempotent:
 * merge(a, b) == merge(b, a), and merging again changes nothing, so sync can run any time.
 */
export function mergeData(a: Data, b: Data): Data {
  const resetAt = [a.resetAt, b.resetAt].filter(Boolean).sort().pop();
  const byId = new Map<string, Session>();
  for (const s of [...a.sessions, ...b.sessions]) {
    const prev = byId.get(s.id);
    if (!prev || (!prev.detail && s.detail)) byId.set(s.id, s);
  }
  const sessions = [...byId.values()].filter((s) => !resetAt || s.date > resetAt);
  // Tie-break on content so the result doesn't depend on argument order.
  const newer =
    a.settingsUpdatedAt !== b.settingsUpdatedAt
      ? a.settingsUpdatedAt > b.settingsUpdatedAt
        ? a
        : b
      : JSON.stringify(a.settings) >= JSON.stringify(b.settings)
        ? a
        : b;
  const out: Data = {
    ...emptyData(),
    settings: { ...DEFAULT_SETTINGS, ...newer.settings },
    settingsUpdatedAt: newer.settingsUpdatedAt,
    resetAt,
    sessions,
  };
  rebuildStats(out);
  return out;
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
