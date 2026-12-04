import { player, START_OFFSET } from '../audio';
import { weightedPick } from '../content';
import { $, fill, h, pct, sleep } from '../dom';
import { charsForLesson } from '../morse';
import type { CharResult } from '../scoring';
import { currentTiming, state, toneOpts } from '../state';
import { charWeights, recordReaction } from '../store';
import { buildTimeline } from '../timing';
import { addSessionAndStats } from './shared';

/** How long after a character ends before it counts as "no answer". */
const ANSWER_WINDOW_MS = 3000;

export function initIcrView(): void {
  const startBtn = $<HTMLButtonElement>('icr-start');
  const stopBtn = $<HTMLButtonElement>('icr-stop');
  const status = $('icr-status');
  const display = $('icr-display');
  const result = $('icr-result');

  let running = false;
  let pending: ((key: string | null) => void) | null = null;

  document.addEventListener('keydown', (e) => {
    if (!pending || e.key.length !== 1 || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    const p = pending;
    pending = null;
    p(e.key.toUpperCase());
  });

  function waitForKey(timeoutMs: number): Promise<string | null> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        if (pending === done) {
          pending = null;
          resolve(null);
        }
      }, timeoutMs);
      const done = (k: string | null) => {
        clearTimeout(timer);
        resolve(k);
      };
      pending = done;
    });
  }

  startBtn.onclick = async () => {
    const s = state.data.settings;
    const chars = charsForLesson(s.lesson);
    const timing = currentTiming();
    const results: CharResult[] = [];
    const reactions: Array<[string, number]> = [];
    const confusions: Record<string, number> = {};
    const started = performance.now();

    running = true;
    startBtn.disabled = true;
    stopBtn.disabled = false;
    result.classList.add('hidden');
    (document.activeElement as HTMLElement | null)?.blur(); // so keypresses don't hit buttons

    for (let i = 0; i < s.icrCount && running; i++) {
      const ch = weightedPick(chars, charWeights(chars, state.data));
      const tl = buildTimeline(ch, timing, 0);
      const charEndMs = (START_OFFSET + tl.chars[0].end) * 1000;
      status.textContent = `${i + 1} / ${s.icrCount}`;
      display.className = 'icr-display listening';
      display.textContent = '·';

      const t0 = performance.now();
      const playing = player.play(tl, toneOpts());
      const answer = await waitForKey(charEndMs + ANSWER_WINDOW_MS);
      if (!running) break;
      const rt = Math.max(0, performance.now() - t0 - charEndMs);
      const ok = answer === ch;
      results.push({ char: ch, ok });

      if (ok) {
        reactions.push([ch, rt]);
        display.className = 'icr-display good';
        display.textContent = `${ch}  ${Math.round(rt)} ms`;
        await playing;
        if (running) await sleep(350);
      } else {
        if (answer) confusions[`${ch}>${answer}`] = (confusions[`${ch}>${answer}`] ?? 0) + 1;
        display.className = 'icr-display poor';
        display.textContent = answer ? `${ch}  (you: ${answer})` : `${ch}  (no answer)`;
        await playing;
        if (running) await sleep(250);
        // Replay the missed character so the sound gets linked to the right letter.
        if (running) await player.play(tl, toneOpts());
        if (running) await sleep(700);
      }
    }

    running = false;
    pending = null;
    startBtn.disabled = false;
    stopBtn.disabled = true;
    status.textContent = '';
    display.className = 'icr-display';
    display.textContent = 'Press Start';
    if (results.length === 0) return;

    for (const [ch, ms] of reactions) recordReaction(state.data, ch, ms);
    const correct = results.filter((r) => r.ok).length;
    const avgRt = reactions.length ? reactions.reduce((a, [, ms]) => a + ms, 0) / reactions.length : undefined;
    addSessionAndStats(
      {
        mode: 'icr',
        lesson: s.lesson,
        charWpm: s.charWpm,
        effWpm: s.charWpm,
        seconds: Math.round((performance.now() - started) / 1000),
        sent: results.length,
        correct,
        accuracy: correct / results.length,
        avgReactionMs: avgRt === undefined ? undefined : Math.round(avgRt),
      },
      results,
      confusions,
    );

    // Slowest characters this session (avg reaction, correct answers only)
    const byChar = new Map<string, number[]>();
    for (const [ch, ms] of reactions) byChar.set(ch, [...(byChar.get(ch) ?? []), ms]);
    const slowest = [...byChar.entries()]
      .map(([ch, xs]) => [ch, xs.reduce((a, b) => a + b, 0) / xs.length] as const)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);
    const missed = [...new Set(results.filter((r) => !r.ok).map((r) => r.char))];

    fill(result,
      h('div', { class: 'big' }, pct(correct / results.length)),
      h('div', {}, `${correct} / ${results.length} correct`, avgRt !== undefined ? ` · avg ${Math.round(avgRt)} ms` : ''),
      slowest.length ? h('h4', {}, 'Slowest') : null,
      slowest.length ? h('div', { class: 'mono' }, slowest.map(([c, ms]) => `${c} ${Math.round(ms)}ms`).join('   ')) : null,
      missed.length ? h('h4', {}, 'Missed') : null,
      missed.length ? h('div', { class: 'mono' }, missed.join(' ')) : null,
      h('p', { class: 'hint' }, 'Aim for under ~500 ms. That is recognizing a sound instead of decoding it.'),
    );
    result.classList.remove('hidden');
  };

  stopBtn.onclick = () => {
    running = false;
    player.stop();
    if (pending) {
      const p = pending;
      pending = null;
      p(null);
    }
  };

}
