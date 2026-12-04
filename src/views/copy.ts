import { player } from '../audio';
import { generateContent, MIN_WORDS, type ContentMode } from '../content';
import { $, fill, fmtTime, h, pct } from '../dom';
import { charsForLesson, KOCH_ORDER, MAX_LESSON } from '../morse';
import { score, truncateToChars, type AlignOp, type ScoreResult } from '../scoring';
import { currentTiming, emit, onChange, persist, state, toneOpts, touchSettings } from '../state';
import { addSessionAndStats } from './shared';
import { charWeights } from '../store';
import { buildTimeline, type Timeline } from '../timing';

export function initCopyView(): void {
  const chipsEl = $('char-chips');
  const lessonNum = $('lesson-num');
  const modeSel = $<HTMLSelectElement>('content-mode');
  const startBtn = $<HTMLButtonElement>('copy-start');
  const stopBtn = $<HTMLButtonElement>('copy-stop');
  const scoreBtn = $<HTMLButtonElement>('copy-score');
  const status = $('copy-status');
  const input = $<HTMLTextAreaElement>('copy-input');
  const result = $('copy-result');

  let sentText = '';
  let timeline: Timeline | null = null;
  let sessionMode: ContentMode = 'koch';
  let sessionLesson = 1;
  let playedSeconds = 0;
  let plannedSeconds = 0;
  let statusTimer = 0;

  function render(): void {
    const s = state.data.settings;
    const chars = charsForLesson(s.lesson);
    lessonNum.textContent = `${s.lesson} / ${MAX_LESSON}`;
    chipsEl.replaceChildren(
      ...chars.map((c, i) => {
        const b = h('button', { class: 'chip' + (i === chars.length - 1 ? ' newest' : ''), title: `Play ${c}` }, c);
        b.onclick = () => playChar(c);
        return b;
      }),
    );
  }

  function playChar(c: string): void {
    if (timeline && player.isPlaying) return; // don't interrupt a session
    void player.play(buildTimeline(`${c} ${c} ${c}`, currentTiming(), 0.05), toneOpts());
  }

  startBtn.onclick = async () => {
    const s = state.data.settings;
    const timing = currentTiming();
    const chars = charsForLesson(s.lesson);
    sessionMode = modeSel.value as ContentMode;
    sessionLesson = s.lesson;
    const text = generateContent(sessionMode, chars, charWeights(chars, state.data), {
      seconds: s.sessionMinutes * 60,
      groupSize: s.groupSize,
      timing,
    });
    if (!text) {
      status.textContent = `Fewer than ${MIN_WORDS} words can be spelled with your characters yet. Use Koch groups for now.`;
      return;
    }
    sentText = text;
    timeline = buildTimeline(text, timing);
    plannedSeconds = timeline.duration;
    input.value = '';
    result.classList.add('hidden');
    scoreBtn.disabled = true;
    startBtn.disabled = true;
    stopBtn.disabled = false;
    input.focus();
    statusTimer = window.setInterval(() => {
      status.textContent = `${fmtTime(player.elapsed())} / ${fmtTime(plannedSeconds)}`;
    }, 250);

    const { completed, elapsed } = await player.play(timeline, toneOpts());
    clearInterval(statusTimer);
    startBtn.disabled = false;
    stopBtn.disabled = true;

    const played = completed ? timeline.chars.length : timeline.chars.filter((c) => c.end <= elapsed).length;
    sentText = truncateToChars(sentText, played);
    playedSeconds = elapsed;
    if (played === 0) {
      status.textContent = 'Stopped before anything played.';
      timeline = null;
      return;
    }
    scoreBtn.disabled = false;
    status.textContent = completed ? 'Done. Finish writing, then Score.' : `Stopped after ${played} characters. Finish writing, then Score.`;
    input.focus();
  };

  stopBtn.onclick = () => player.stop();

  function doScore(): void {
    if (scoreBtn.disabled || !timeline) return;
    scoreBtn.disabled = true;
    const r = score(sentText, input.value);
    const s = state.data.settings;
    addSessionAndStats(
      {
        mode: sessionMode,
        lesson: sessionLesson,
        charWpm: s.charWpm,
        effWpm: Math.min(s.effWpm, s.charWpm),
        seconds: Math.round(playedSeconds),
        sent: r.sentCount,
        correct: r.correct,
        accuracy: r.accuracy,
      },
      r.results,
      r.confusions,
    );
    renderResult(r);
    timeline = null;
    status.textContent = '';
  }

  scoreBtn.onclick = doScore;
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      doScore();
    }
  });

  function renderResult(r: ScoreResult): void {
    const s = state.data.settings;
    const accPct = Math.round(r.accuracy * 100);
    const fullLength = playedSeconds >= 0.6 * plannedSeconds;
    const canAdvance =
      sessionMode === 'koch' && accPct >= s.advanceThreshold && fullLength && sessionLesson === s.lesson && s.lesson < MAX_LESSON;

    const topConf = Object.entries(r.confusions)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([k, v]) => {
        const [sent, got] = k.split('>');
        return h('li', {}, h('strong', {}, sent), ' heard as ', h('strong', {}, got), v > 1 ? ` ×${v}` : '');
      });

    let advanceEl: HTMLElement | null = null;
    if (canAdvance) {
      const next = KOCH_ORDER[s.lesson + 1];
      const btn = h('button', { class: 'primary' }, `Advance to lesson ${s.lesson + 1} (adds “${next}”)`);
      btn.onclick = () => {
        state.data.settings.lesson++;
        touchSettings();
        persist();
        emit();
        btn.replaceWith(h('span', { class: 'status' }, `Lesson ${state.data.settings.lesson}. Listen to your new character:`));
        playChar(next);
      };
      advanceEl = btn;
    } else if (sessionMode === 'koch' && s.lesson < MAX_LESSON) {
      advanceEl = h(
        'p',
        { class: 'hint' },
        !fullLength
          ? 'Session was too short to count toward advancing.'
          : `Stay on this lesson. Advance at ≥${s.advanceThreshold}%. Consistency beats speed.`,
      );
    }

    fill(result,
      h('div', { class: 'big ' + (accPct >= s.advanceThreshold ? 'good' : accPct >= 75 ? 'fair' : 'poor') }, pct(r.accuracy)),
      h('div', {}, `${r.correct} / ${r.sentCount} correct`, r.extras ? ` · ${r.extras} extra` : '', ` · ${fmtTime(playedSeconds)}`),
      advanceEl,
      h('h4', {}, 'Sent'),
      renderDiff(sentText, r.ops),
      h('h4', {}, 'You copied'),
      h('div', { class: 'mono' }, input.value.toUpperCase() || '(nothing)'),
      topConf.length ? h('h4', {}, 'Confusions') : null,
      topConf.length ? h('ul', { class: 'confusions' }, ...topConf) : null,
    );
    result.classList.remove('hidden');
  }

  onChange(render);
  render();
}

function renderDiff(sent: string, ops: AlignOp[]): HTMLElement {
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
