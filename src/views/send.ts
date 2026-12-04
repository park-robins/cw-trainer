import { player, Sidetone } from '../audio';
import { sendPrompt, type SendMode } from '../content';
import { $, fill, h, pct } from '../dom';
import { decodePattern, IambicKeyer, isErasePattern, type KeyerIO, type Paddle } from '../keyer';
import { charsForLesson } from '../morse';
import { score, type CharResult } from '../scoring';
import { onChange, state, toneOpts } from '../state';
import { charWeights } from '../store';
import { buildTimeline, computeTiming } from '../timing';
import { addSessionAndStats, renderDiff } from './shared';

const PROMPTS_PER_SESSION = 10;
const clean = (s: string) => s.toUpperCase().replace(/\s+/g, '');

/**
 * Sending practice: on-screen / keyboard dual paddle -> iambic keyer -> sidetone + live decoder.
 *
 * Decoding works from the silence after each element. The keyer makes elements perfect, so
 * what's being measured is your spacing:
 *   silence >= 2 units                 -> end of character (standard gap is 3)
 *   silence >= midpoint of the
 *   Farnsworth letter/word gaps        -> end of word (relaxed to match the spacing you hear)
 */
export function initSendView(): void {
  const modeSel = $<HTMLSelectElement>('send-mode');
  const promptEl = $('send-prompt');
  const decodedEl = $('send-decoded');
  const feedback = $('send-feedback');
  const status = $('send-status');
  const result = $('send-result');
  const ditBtn = $<HTMLButtonElement>('paddle-left');
  const dahBtn = $<HTMLButtonElement>('paddle-right');
  const tab = $('tab-send');

  const sidetone = new Sidetone();
  let prompt: string | null = null;
  let pattern = '';
  let decoded = '';
  let lastKeyUp = 0;
  let silence: 'none' | 'char' | 'word' = 'none';
  let charTimer = 0;
  let wordTimer = 0;
  let evaluating = false;

  // Session accumulators
  let results: CharResult[] = [];
  let confusions: Record<string, number> = {};
  let attempts = 0;
  let sessionStart = 0;
  let charGaps: number[] = [];
  let wordGaps: number[] = [];

  const s = () => state.data.settings;
  const unitMs = () => 1200 / s().sendWpm;
  const farnsworth = () => computeTiming(s().sendWpm, Math.min(s().effWpm, s().sendWpm));
  const wordThresholdMs = () => {
    const t = farnsworth();
    return Math.max(5 * unitMs(), ((t.charGap + t.wordGap) / 2) * 1000);
  };

  const io: KeyerIO = {
    setTimer: (ms, fn) => window.setTimeout(fn, ms),
    clearTimer: (hd) => clearTimeout(hd as number),
    keyDown: () => {
      clearTimeout(charTimer);
      clearTimeout(wordTimer);
      const now = performance.now();
      const gap = now - lastKeyUp;
      // Pauses much longer than a word gap are thinking/reading time, not spacing.
      if (gap < 3 * wordThresholdMs()) {
        if (silence === 'char') charGaps.push(gap);
        if (silence === 'word') wordGaps.push(gap);
      }
      silence = 'none';
      if (!sessionStart) sessionStart = now;
      sidetone.down(toneOpts());
    },
    keyUp: (e: Paddle) => {
      sidetone.up();
      pattern += e === 'dit' ? '.' : '-';
      lastKeyUp = performance.now();
    },
    idle: () => {
      const since = performance.now() - lastKeyUp;
      charTimer = window.setTimeout(endChar, Math.max(0, 2 * unitMs() - since));
      wordTimer = window.setTimeout(endWord, Math.max(0, wordThresholdMs() - since));
    },
  };
  const keyer = new IambicKeyer(io, unitMs(), s().keyerMode);

  function endChar(): void {
    if (!pattern) return;
    if (isErasePattern(pattern)) {
      decoded = decoded.trimEnd().replace(/\S+$/, '').trimEnd();
      if (decoded) decoded += ' ';
    } else {
      decoded += decodePattern(pattern) ?? '*';
    }
    pattern = '';
    silence = 'char';
    render();
  }

  function endWord(): void {
    endChar();
    if (decoded && !decoded.endsWith(' ')) decoded += ' ';
    silence = 'word';
    render();
    if (prompt && clean(decoded).length >= clean(prompt).length) evaluate();
  }

  function render(): void {
    // Live coloring against the prompt (simple position compare; full alignment happens on evaluate).
    const target = prompt ? clean(prompt) : '';
    let k = 0;
    const spans = [...decoded].map((ch) => {
      if (ch === ' ') return ' ';
      const ok = !prompt || target[k] === ch;
      k++;
      return h('span', { class: prompt ? (ok ? 'ok' : 'bad') : '' }, ch);
    });
    fill(decodedEl, ...spans, h('span', { class: 'caret' }, '▌'));
    status.textContent = prompt ? `${attempts} / ${PROMPTS_PER_SESSION}` : attempts ? `${attempts} sent` : '';
  }

  function newPrompt(): void {
    const st = s();
    const mode = modeSel.value as SendMode;
    const chars = charsForLesson(st.lesson);
    const p = sendPrompt(mode, chars, charWeights(chars, state.data), st.groupSize);
    if (mode === 'words' && !p) {
      prompt = null;
      promptEl.textContent = 'Not enough words from your characters yet. Try Characters or Phrases.';
      promptEl.className = 'send-prompt hint';
    } else {
      prompt = p;
      promptEl.textContent = p ?? 'Free send: key anything';
      promptEl.className = 'send-prompt' + (p ? '' : ' hint');
    }
    decoded = '';
    pattern = '';
    silence = 'none'; // the pause while reading a new prompt isn't spacing
    feedback.textContent = '';
    render();
  }

  function evaluate(): void {
    if (!prompt || evaluating) return;
    evaluating = true;
    const r = score(prompt, decoded);
    results.push(...r.results);
    for (const [k, v] of Object.entries(r.confusions)) confusions[k] = (confusions[k] ?? 0) + v;
    attempts++;
    fill(
      feedback,
      h('span', { class: r.accuracy === 1 ? 'good' : r.accuracy >= 0.8 ? 'fair' : 'poor' }, r.accuracy === 1 ? '✓ ' : `${pct(r.accuracy)} `),
      renderDiff(prompt, r.ops),
    );
    render();
    setTimeout(() => {
      evaluating = false;
      if (attempts >= PROMPTS_PER_SESSION) finish();
      else newPrompt();
    }, 1400);
  }

  function finish(): void {
    if (attempts === 0 && !(modeSel.value === 'free' && decoded.trim())) return;
    const st = s();
    const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
    const correct = results.filter((x) => x.ok).length;
    const seconds = sessionStart ? Math.round((performance.now() - sessionStart) / 1000) : 0;
    const gaps = { charMs: avg(charGaps), wordMs: avg(wordGaps) };
    if (results.length) {
      addSessionAndStats(
        {
          mode: 'send',
          lesson: st.lesson,
          charWpm: st.sendWpm,
          effWpm: Math.min(st.effWpm, st.sendWpm),
          seconds,
          sent: results.length,
          correct,
          accuracy: correct / results.length,
        },
        results,
        confusions,
        [],
        { gaps },
      );
    }
    renderResult(correct, gaps);
    results = [];
    confusions = {};
    attempts = 0;
    sessionStart = 0;
    charGaps = [];
    wordGaps = [];
    newPrompt();
  }

  function renderResult(correct: number, gaps: { charMs: number | null; wordMs: number | null }): void {
    const t = farnsworth();
    const target = { char: Math.round(t.charGap * 1000), word: Math.round(t.wordGap * 1000) };
    const advice = (actual: number | null, want: number, what: string) => {
      if (actual === null) return null;
      const ratio = actual / want;
      const verdict =
        ratio > 1.5 ? `too long. Run the ${what === 'letter' ? 'letters' : 'words'} together more` : ratio < 0.6 ? 'too short. They may run together' : 'good';
      return h('li', {}, `${what} gaps avg ${actual} ms (target ~${want} ms): ${verdict}`);
    };
    const conf = Object.entries(confusions)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([k, v]) => {
        const [want, got] = k.split('>');
        return `${want}→${got}${v > 1 ? ` ×${v}` : ''}`;
      });
    fill(
      result,
      results.length ? h('div', { class: 'big' }, pct(correct / results.length)) : null,
      results.length ? h('div', {}, `${correct} / ${results.length} characters sent correctly`) : null,
      h('h4', {}, 'Spacing'),
      h('ul', { class: 'confusions' }, advice(gaps.charMs, target.char, 'letter'), advice(gaps.wordMs, target.word, 'word')),
      conf.length ? h('h4', {}, 'Sent wrong') : null,
      conf.length ? h('div', { class: 'mono' }, conf.join('   ')) : null,
      h('p', { class: 'hint' }, 'Gap targets follow your Farnsworth setting. As your effective speed goes up, they tighten automatically.'),
    );
    result.classList.remove('hidden');
  }

  // --- Input -----------------------------------------------------------------------------------

  const paddleFor = (side: 'left' | 'right'): Paddle => ((side === 'left') !== s().swapPaddles ? 'dit' : 'dah');

  function press(side: 'left' | 'right', down: boolean): void {
    (side === 'left' ? ditBtn : dahBtn).classList.toggle('down', down);
    keyer.unitMs = unitMs();
    keyer.mode = s().keyerMode;
    keyer.press(paddleFor(side), down);
  }

  for (const [btn, side] of [
    [ditBtn, 'left'],
    [dahBtn, 'right'],
  ] as const) {
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      btn.setPointerCapture(e.pointerId);
      press(side, true);
    });
    const up = () => press(side, false);
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
    btn.addEventListener('lostpointercapture', up);
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // Keyboard: [ ] / ← → / Z X, plus Left/Right Ctrl (what a Vail USB paddle adapter sends).
  const LEFT = new Set(['BracketLeft', 'ArrowLeft', 'KeyZ', 'ControlLeft']);
  const RIGHT = new Set(['BracketRight', 'ArrowRight', 'KeyX', 'ControlRight']);
  const active = () => tab.classList.contains('active');
  const typing = () => {
    const el = document.activeElement;
    return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement;
  };
  const onKey = (down: boolean) => (e: KeyboardEvent) => {
    if (!active() || typing()) return;
    if (LEFT.has(e.code) || RIGHT.has(e.code)) {
      e.preventDefault();
      if (!e.repeat) press(LEFT.has(e.code) ? 'left' : 'right', down);
      return;
    }
    if (!down) return;
    if (e.key === 'Backspace') {
      e.preventDefault();
      decoded = decoded.trimEnd().slice(0, -1);
      render();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      nextOrCheck();
    }
  };
  document.addEventListener('keydown', onKey(true));
  document.addEventListener('keyup', onKey(false));

  function nextOrCheck(): void {
    endChar();
    if (prompt && clean(decoded)) evaluate();
    else newPrompt();
  }

  $('send-next').onclick = nextOrCheck;
  $('send-erase').onclick = () => {
    decoded = decoded.trimEnd().slice(0, -1);
    render();
  };
  $('send-hear').onclick = () => {
    if (!prompt) return;
    const st = s();
    void player.play(buildTimeline(prompt, computeTiming(st.sendWpm, Math.min(st.effWpm, st.sendWpm)), 0.05), toneOpts());
  };
  $('send-finish').onclick = finish;
  modeSel.onchange = () => {
    modeSel.blur(); // so paddle keys work right away
    newPrompt();
  };

  // Leaving the tab: stop keying, release audio, save any work in progress.
  document.addEventListener('tabchange', (e) => {
    if ((e as CustomEvent<string>).detail === 'send') {
      if (!prompt && modeSel.value !== 'free') newPrompt();
      return;
    }
    keyer.reset();
    sidetone.dispose();
    ditBtn.classList.remove('down');
    dahBtn.classList.remove('down');
    if (attempts > 0) finish();
  });

  onChange(() => {
    keyer.unitMs = unitMs();
    keyer.mode = s().keyerMode;
  });
  newPrompt();
}
