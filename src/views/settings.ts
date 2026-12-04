import { player } from '../audio';
import { $, h } from '../dom';
import { KOCH_ORDER, MAX_LESSON } from '../morse';
import { currentTiming, emit, onChange, persist, state, toneOpts, touchSettings } from '../state';
import type { Settings } from '../store';
import { buildTimeline } from '../timing';

export function initSettingsView(): void {
  const form = $<HTMLFormElement>('settings-form');
  const info = $('timing-info');
  const lessonSel = form.elements.namedItem('lesson') as HTMLSelectElement;

  lessonSel.replaceChildren(
    ...Array.from({ length: MAX_LESSON }, (_, i) => {
      const n = i + 1;
      return h('option', { value: String(n) }, n === 1 ? '1: K M' : `${n}: + ${KOCH_ORDER[n]}`);
    }),
  );

  function field(name: keyof Settings): HTMLInputElement {
    return form.elements.namedItem(name) as HTMLInputElement;
  }

  function render(): void {
    const s = state.data.settings;
    for (const [k, v] of Object.entries(s) as Array<[keyof Settings, Settings[keyof Settings]]>) {
      const el = field(k);
      if (!el) continue;
      if (el.type === 'checkbox') el.checked = Boolean(v);
      else el.value = String(v);
    }
    const t = currentTiming();
    const ms = (x: number) => `${Math.round(x * 1000)} ms`;
    const farns = s.effWpm < s.charWpm;
    info.textContent =
      `Dit ${ms(t.unit)}, dah ${ms(3 * t.unit)}. ` +
      `Gap between characters ${ms(t.charGap)}${farns ? ` (standard: ${ms(3 * t.unit)})` : ''}, ` +
      `between words ${ms(t.wordGap)}${farns ? ` (standard: ${ms(7 * t.unit)})` : ''}. ` +
      (farns ? 'Farnsworth: characters sound like 20 WPM, the extra time is all in the gaps.' : 'Standard timing.');
  }

  form.addEventListener('change', () => {
    const s = state.data.settings;
    const num = (name: keyof Settings, min: number, max: number) => {
      const v = Number(field(name).value);
      return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : (s[name] as number);
    };
    s.charWpm = num('charWpm', 5, 50);
    s.effWpm = Math.min(num('effWpm', 2, 50), s.charWpm);
    s.freq = num('freq', 300, 1200);
    s.volume = num('volume', 0, 1);
    s.sessionMinutes = num('sessionMinutes', 1, 15);
    s.groupSize = num('groupSize', 1, 10);
    s.lesson = num('lesson', 1, MAX_LESSON);
    s.advanceThreshold = num('advanceThreshold', 50, 100);
    s.icrCount = num('icrCount', 10, 200);
    s.focusWeak = field('focusWeak').checked;
    s.sendWpm = num('sendWpm', 5, 40);
    s.keyerMode = (form.elements.namedItem('keyerMode') as HTMLSelectElement).value === 'A' ? 'A' : 'B';
    s.swapPaddles = field('swapPaddles').checked;
    touchSettings();
    persist();
    emit();
  });

  $('settings-test').onclick = () => void player.play(buildTimeline('PARIS', currentTiming(), 0.05), toneOpts());

  onChange(render);
  render();
}
