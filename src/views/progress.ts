import { $, accClass, h, localDate, pct } from '../dom';
import { charsForLesson, MAX_LESSON } from '../morse';
import { emit, onChange, persist, state } from '../state';
import { average, emptyData, mergeData, parseData, recentAccuracy, type Session } from '../store';

const MODE_LABEL: Record<Session['mode'], string> = { koch: 'Koch', words: 'Words', callsigns: 'Calls', icr: 'ICR', send: 'Send' };

export function initProgressView(): void {
  const summary = $('progress-summary');
  const charTable = $('char-table');
  const sessionTable = $('session-table');
  const statusEl = $('progress-status');

  function render(): void {
    const d = state.data;
    const s = d.settings;
    const chars = charsForLesson(s.lesson);
    const totalMin = d.sessions.reduce((a, x) => a + x.seconds, 0) / 60;
    const today = localDate();
    const todayMin = d.sessions.filter((x) => localDate(new Date(x.date)) === today).reduce((a, x) => a + x.seconds, 0) / 60;

    summary.replaceChildren(
      stat('Lesson', `${s.lesson} / ${MAX_LESSON}`),
      stat('Characters', String(chars.length)),
      stat('Today', `${todayMin.toFixed(0)} min`),
      stat('Streak', `${streak(d.sessions)} days`),
      stat('Total', `${totalMin.toFixed(0)} min`),
      stat('Sessions', String(d.sessions.length)),
    );

    // Per-character table, weakest first so the problem characters are on top.
    const rows = chars
      .map((ch) => {
        const st = d.charStats[ch];
        const acc = recentAccuracy(st);
        const rt = average(d.reaction[ch]);
        const conf = Object.entries(d.confusions)
          .filter(([k]) => k.startsWith(ch + '>'))
          .sort((a, b) => b[1] - a[1])[0];
        return { ch, st, acc, rt, conf };
      })
      .sort((a, b) => (a.acc ?? 2) - (b.acc ?? 2));

    charTable.replaceChildren(
      h(
        'table',
        {},
        h('thead', {}, h('tr', {}, ...['Char', 'Recent', 'All-time', 'Seen', 'ICR avg', 'Confused with'].map((t) => h('th', {}, t)))),
        h(
          'tbody',
          {},
          ...rows.map(({ ch, st, acc, rt, conf }) =>
            h(
              'tr',
              {},
              h('td', { class: 'mono strong' }, ch),
              h('td', { class: accClass(acc) }, acc === null ? '—' : pct(acc)),
              h('td', {}, st && st.seen ? pct(st.correct / st.seen) : '—'),
              h('td', {}, st?.seen ?? 0),
              h('td', {}, rt === null ? '—' : `${Math.round(rt)} ms`),
              h('td', { class: 'mono' }, conf ? `${conf[0].split('>')[1]} ×${conf[1]}` : ''),
            ),
          ),
        ),
      ),
    );

    const recent = [...d.sessions].reverse().slice(0, 40);
    sessionTable.replaceChildren(
      recent.length === 0
        ? h('p', { class: 'hint' }, 'No sessions yet.')
        : h(
            'table',
            {},
            h('thead', {}, h('tr', {}, ...['Date', 'Mode', 'Lesson', 'WPM', 'Accuracy', 'Time', ''].map((t) => h('th', {}, t)))),
            h(
              'tbody',
              {},
              ...recent.map((x) =>
                h(
                  'tr',
                  {},
                  h('td', {}, new Date(x.date).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })),
                  h('td', {}, MODE_LABEL[x.mode]),
                  h('td', {}, x.lesson),
                  h('td', {}, x.mode === 'icr' || x.mode === 'send' ? `${x.charWpm}` : `${x.charWpm}/${x.effWpm}`),
                  h('td', { class: accClass(x.accuracy) }, pct(x.accuracy)),
                  h('td', {}, `${Math.round(x.seconds / 60)}m`),
                  h('td', {}, x.avgReactionMs ? `${x.avgReactionMs} ms` : ''),
                ),
              ),
            ),
          ),
    );
  }

  $('copy-log-line').onclick = async () => {
    const line = progressRow(state.data.sessions);
    if (!line) {
      flash('No sessions today.');
      return;
    }
    await navigator.clipboard.writeText(line);
    flash('Copied. Paste it into PROGRESS.md (or just paste it to me).');
  };

  $('export-data').onclick = () => {
    const blob = new Blob([JSON.stringify(state.data, null, 2)], { type: 'application/json' });
    const a = h('a', { href: URL.createObjectURL(blob), download: `cw-trainer-${localDate()}.json` });
    a.click();
    URL.revokeObjectURL(a.href);
  };

  $<HTMLInputElement>('import-data').onchange = async (e) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    try {
      // Merge rather than replace, so importing never loses sessions already on this device.
      state.data = mergeData(state.data, parseData(JSON.parse(await file.text())));
      persist();
      emit();
      flash('Imported and merged.');
    } catch (err) {
      flash(`Import failed: ${(err as Error).message}`);
    }
  };

  $('reset-data').onclick = () => {
    if (!confirm('Erase all progress and settings? With sync on, this erases it on every device. Export first if you want a backup.')) return;
    const now = new Date().toISOString();
    state.data = { ...emptyData(), resetAt: now, settingsUpdatedAt: now };
    persist();
    emit();
  };

  function flash(msg: string): void {
    statusEl.textContent = msg;
    setTimeout(() => (statusEl.textContent = ''), 4000);
  }

  onChange(render);
  render();
}

function stat(label: string, value: string): HTMLElement {
  return h('div', { class: 'stat' }, h('div', { class: 'stat-value' }, value), h('div', { class: 'stat-label' }, label));
}

function streak(sessions: readonly Session[]): number {
  const days = new Set(sessions.map((x) => localDate(new Date(x.date))));
  const d = new Date();
  if (!days.has(localDate(d))) d.setDate(d.getDate() - 1); // streak survives until you skip a full day
  let n = 0;
  while (days.has(localDate(d))) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

/** Today's sessions as a row matching the Morse table in PROGRESS.md. */
function progressRow(sessions: readonly Session[]): string | null {
  const today = localDate();
  const todays = sessions.filter((x) => localDate(new Date(x.date)) === today);
  if (todays.length === 0) return null;
  const copy = todays.filter((x) => x.mode !== 'icr' && x.mode !== 'send');
  const icr = todays.filter((x) => x.mode === 'icr');
  const send = todays.filter((x) => x.mode === 'send');
  const last = todays[todays.length - 1];
  const chars = charsForLesson(last.lesson);
  const weighted = (xs: readonly Session[]) => {
    const sent = xs.reduce((a, x) => a + x.sent, 0);
    return sent ? xs.reduce((a, x) => a + x.correct, 0) / sent : null;
  };
  const copyAcc = weighted(copy);
  const minutes = Math.round(todays.reduce((a, x) => a + x.seconds, 0) / 60);
  const notes = [
    `${copy.length} copy`,
    icr.length ? `${icr.length} ICR @ ${pct(weighted(icr) ?? 0)}, avg ${Math.round(average(icr.map((x) => x.avgReactionMs ?? 0)) ?? 0)} ms` : '',
    send.length ? `${send.length} send @ ${pct(weighted(send) ?? 0)}` : '',
    `newest ${chars[chars.length - 1]}`,
  ]
    .filter(Boolean)
    .join('; ');
  return `| ${today} | ${last.lesson} | ${chars.length} | ${last.charWpm}/${last.effWpm} | ${copyAcc === null ? '—' : pct(copyAcc)} | ${minutes} | ${notes} |`;
}
