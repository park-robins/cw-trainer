import type { CharResult } from '../scoring';
import { emit, persist, state } from '../state';
import { newId, recordConfusions, recordResults, type Session } from '../store';

export function addSessionAndStats(
  session: Omit<Session, 'id' | 'date'>,
  results: readonly CharResult[],
  confusions: Record<string, number>,
): Session {
  const full: Session = { id: newId(), date: new Date().toISOString(), ...session };
  recordResults(state.data, results);
  recordConfusions(state.data, confusions);
  state.data.sessions.push(full);
  persist();
  emit();
  return full;
}
