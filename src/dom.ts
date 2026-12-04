export function $<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} missing from index.html`);
  return el as T;
}

type Child = Node | string | number | null | undefined | false;

/** Tiny element builder. Text children are inserted as text nodes, so user input is never parsed as HTML. */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Record<string, string | undefined> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined) continue;
    if (k === 'class') el.className = v;
    else el.setAttribute(k, v);
  }
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    el.append(typeof c === 'number' ? String(c) : c);
  }
  return el;
}

export function fmtTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** Local date as YYYY-MM-DD. */
export function localDate(d: Date = new Date()): string {
  return d.toLocaleDateString('en-CA');
}

export function pct(x: number): string {
  return `${Math.round(x * 100)}%`;
}

export function accClass(acc: number | null): string {
  if (acc === null) return 'na';
  if (acc >= 0.9) return 'good';
  if (acc >= 0.75) return 'fair';
  return 'poor';
}

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** replaceChildren that skips null/false, for conditional sections. */
export function fill(el: HTMLElement, ...children: Child[]): void {
  el.replaceChildren(...children.filter((c): c is Node | string | number => c !== null && c !== undefined && c !== false).map((c) => (typeof c === 'number' ? String(c) : c)));
}
