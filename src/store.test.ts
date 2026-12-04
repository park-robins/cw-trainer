import { describe, expect, it } from 'vitest';
import { buildDetail, emptyData, mergeData, parseData, rebuildStats, serialize, type Data, type Session } from './store';

let n = 0;
function session(date: string, results: Array<[string, boolean]>, extra: Partial<Session> = {}): Session {
  const correct = results.filter(([, ok]) => ok).length;
  return {
    id: `s${n++}`,
    date,
    mode: 'koch',
    lesson: 1,
    charWpm: 20,
    effWpm: 8,
    seconds: 300,
    sent: results.length,
    correct,
    accuracy: correct / results.length,
    detail: buildDetail(results.map(([char, ok]) => ({ char, ok })), {}),
    ...extra,
  };
}
function data(sessions: Session[], patch: Partial<Data> = {}): Data {
  const d = { ...emptyData(), sessions, ...patch };
  rebuildStats(d);
  return d;
}

const phone = data([session('2026-12-04T10:00:00Z', [['K', true], ['M', false], ['K', true]])], {
  settingsUpdatedAt: '2026-12-04T10:05:00Z',
  settings: { ...emptyData().settings, lesson: 2 },
});
const laptop = data([session('2026-12-04T12:00:00Z', [['K', false], ['M', true]])], {
  settingsUpdatedAt: '2026-12-04T09:00:00Z',
});

describe('mergeData', () => {
  it('unions sessions and rebuilds stats without double counting', () => {
    const m = mergeData(phone, laptop);
    expect(m.sessions).toHaveLength(2);
    expect(m.charStats.K).toMatchObject({ seen: 3, correct: 2 });
    expect(m.charStats.M).toMatchObject({ seen: 2, correct: 1 });
  });

  it('is idempotent: syncing repeatedly changes nothing', () => {
    const once = mergeData(phone, laptop);
    const twice = mergeData(once, laptop);
    const thrice = mergeData(twice, once);
    expect(serialize(thrice)).toBe(serialize(once));
    expect(thrice.charStats.K.seen).toBe(3);
  });

  it('is commutative', () => {
    expect(serialize(mergeData(phone, laptop))).toBe(serialize(mergeData(laptop, phone)));
  });

  it('newest settings win', () => {
    expect(mergeData(laptop, phone).settings.lesson).toBe(2);
  });

  it('settings with a timestamp beat old data without one', () => {
    const legacy = data([], { settingsUpdatedAt: '' });
    expect(mergeData(legacy, phone).settings.lesson).toBe(2);
  });

  it('reset propagates: sessions before resetAt are dropped everywhere', () => {
    const reset = data([], { resetAt: '2026-12-04T11:00:00Z', settingsUpdatedAt: '2026-12-04T11:00:00Z' });
    const m = mergeData(mergeData(phone, laptop), reset);
    expect(m.sessions.map((s) => s.date)).toEqual(['2026-12-04T12:00:00Z']);
    expect(m.charStats.K.seen).toBe(1);
  });

  it('recent window keeps chronological order across sessions', () => {
    const a = data([session('2026-12-01T00:00:00Z', Array.from({ length: 40 }, () => ['K', false] as [string, boolean]))]);
    const b = data([session('2026-12-02T00:00:00Z', Array.from({ length: 10 }, () => ['K', true] as [string, boolean]))]);
    const m = mergeData(b, a);
    expect(m.charStats.K.recent).toHaveLength(40);
    expect(m.charStats.K.recent.slice(-10)).toEqual(Array(10).fill(1));
    expect(m.charStats.K.recent[0]).toBe(0);
  });
});

describe('serialize / parseData', () => {
  it('round-trips and rebuilds derived stats', () => {
    const back = parseData(JSON.parse(serialize(phone)));
    expect(back.charStats.K).toMatchObject({ seen: 2, correct: 2 });
    expect(JSON.parse(serialize(phone)).charStats).toBeUndefined();
  });
});
