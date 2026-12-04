import { h } from '../dom';
import type { AlignOp, CharResult } from '../scoring';
import { emit, persist, state } from '../state';
import { buildDetail, newId, rebuildStats, type Session } from '../store';

export function addSessionAndStats(
  session: Omit<Session, 'id' | 'date' | 'detail'>,
  results: readonly CharResult[],
  confusions: Record<string, number>,
  reactions: ReadonlyArray<readonly [string, number]> = [],
  extra: Partial<Session> = {},
): Session {
  const full: Session = {
    id: newId(),
    date: new Date().toISOString(),
    ...session,
    detail: buildDetail(results, confusions, reactions),
    ...extra,
  };
  state.data.sessions.push(full);
  rebuildStats(state.data);
  persist();
  emit();
  return full;
}

/** Sent text with each character colored: correct, wrong (hover shows what was written), or missed. */
export function renderDiff(sent: string, ops: AlignOp[]): HTMLElement {
  const aligned = ops.filter((o) => o.type !== 'extra');
  const out = h('div', { class: 'mono diff' });
  let k = 0;
  for (const ch of sent) {
    if (ch === ' ') {
      out.append(' ');
      continue;
    }
    const op = aligned[k++];
    if (!op) break;
    if (op.type === 'match') out.append(h('span', { class: 'ok' }, ch));
    else if (op.type === 'sub') out.append(h('span', { class: 'bad', title: `you wrote ${op.got}` }, ch));
    else out.append(h('span', { class: 'miss', title: 'missed' }, ch));
  }
  return out;
}
