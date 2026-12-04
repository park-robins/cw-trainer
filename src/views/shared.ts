import type { CharResult } from '../scoring';
import { emit, persist, state } from '../state';
import { buildDetail, newId, rebuildStats, type Session } from '../store';

export function addSessionAndStats(
  session: Omit<Session, 'id' | 'date' | 'detail'>,
  results: readonly CharResult[],
  confusions: Record<string, number>,
  reactions: ReadonlyArray<readonly [string, number]> = [],
): Session {
  const full: Session = {
    id: newId(),
    date: new Date().toISOString(),
    ...session,
    detail: buildDetail(results, confusions, reactions),
  };
  state.data.sessions.push(full);
  rebuildStats(state.data);
  persist();
  emit();
  return full;
}
