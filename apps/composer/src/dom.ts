type Child = Node | string | null | undefined | false;

/**
 * Makes an element. Keys starting with `on` become listeners, keys with a
 * dash become attributes, and the rest are set as properties.
 */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Record<string, unknown> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2).toLowerCase(), value as EventListener);
    else if (key === 'class') el.className = String(value);
    else if (key.includes('-') || key === 'role' || key === 'for') el.setAttribute(key, String(value));
    else (el as unknown as Record<string, unknown>)[key] = value;
  }
  el.append(...children.filter((c): c is Node | string => c !== null && c !== undefined && c !== false));
  return el;
}

export const $ = <T extends HTMLElement>(sel: string): T => {
  const el = document.querySelector<T>(sel);
  if (!el) throw new Error(`Page is missing ${sel}`);
  return el;
};

/** Line icons on a 24 × 24 grid. */
const ICONS = {
  open: 'M4 19V6a1 1 0 0 1 1-1h4l2 2h8a1 1 0 0 1 1 1v2M4 19l2.5-8h15L19 19z',
  undo: 'M8 5 4 9l4 4M4 9h10a5 5 0 0 1 0 10h-4',
  redo: 'm16 5 4 4-4 4M20 9H10a5 5 0 0 0 0 10h4',
  export: 'M12 4v11m0-11L8 8m4-4 4 4M5 14v5h14v-5',
  compare: 'M12 3v18M5 6h4v12H5zM15 6h4v12h-4z',
  move: 'M6 3l12 9-5.500 1L16 19l-2.500 1.200L10.800 14 7 18z',
  hand: 'M8 12V6a1.500 1.500 0 0 1 3 0v5-6.500a1.500 1.500 0 0 1 3 0V11 6a1.500 1.500 0 0 1 3 0v8c0 4-2 7-6 7-3 0-4.500-1.500-6-4l-2-3.500c-.8-1.500 1-2.700 2.200-1.500L8 14',
  wand: 'm4 20 10-10M13 5V3M18 10h2M16.5 6.5 18 5M14 10l-1-1M9 5l1 1M19 14l-1-1',
  brush: 'M14.5 4.5a2.1 2.1 0 0 1 3 0l2 2a2.1 2.1 0 0 1 0 3L11 18l-5-5zM6 13c-2 1-2 4-4 6 3 1 7 1 9-1',
  rectangle: 'M4 6h16v12H4z',
  ellipse: 'M12 5c5 0 9 3 9 7s-4 7-9 7-9-3-9-7 4-7 9-7z',
  pencil: 'M4 20l1-5L16 4l4 4L9 19zM14 6l4 4',
  type: 'M5 7V5h14v2M12 5v14M9 19h6',
  play: 'M7 5l12 7-12 7z',
  pause: 'M8 5v14M16 5v14',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  hidden: 'M4 4l16 16M9.5 5.4A10 10 0 0 1 12 5c6 0 10 7 10 7a18 18 0 0 1-3 3.7M6.5 6.7A17 17 0 0 0 2 12s4 7 10 7a10 10 0 0 0 5-1.4',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  close: 'M6 6l12 12M18 6 6 18',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  up: 'm6 14 6-6 6 6',
  down: 'm6 10 6 6 6-6',
  picture: 'M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15.5 9.5h.01',
  spark: 'M12 3v5M12 16v5M3 12h5M16 12h5M6 6l3 3M15 15l3 3M18 6l-3 3M9 15l-3 3',
  area: 'M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3',
  camera: 'M4 7h4l2-2h4l2 2h4v12H4zM12 10a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  help: 'M9 9a3 3 0 1 1 4 3c-1 .5-1 1-1 2M12 17.5v.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
  save: 'M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6',
  link: 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1',
  fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  sound: 'M4 10v4h3l5 4V6L7 10zM15.500 9a4 4 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11',
  silent: 'M4 10v4h3l5 4V6L7 10zM16 10l4 4M20 10l-4 4',
  screen: 'M4 5h16v14H4zM9 5v14',
} as const;
export type IconName = keyof typeof ICONS;

export function icon(name: IconName): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('icon');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', ICONS[name]);
  svg.append(path);
  return svg;
}

/** Puts an icon into every element with `data-icon`. */
export function fillIcons(root: ParentNode): void {
  root.querySelectorAll<HTMLElement>('[data-icon]').forEach((el) => {
    el.prepend(icon(el.dataset.icon as IconName));
  });
}

/** A part of a panel that can bring itself up to date without being rebuilt. */
export interface Control {
  el: HTMLElement;
  sync: () => void;
}

let nextId = 0;
const uid = (): string => `c${nextId++}`;

interface Bound<T> {
  label: string;
  get: () => T;
  set: (value: T) => void;
  /** Value to go back to on a double click. */
  reset?: T;
}

/** Small steps are shown as whole numbers out of 100, which are easier to read and type. */
const shownScale = (step: number): number => (step < 0.1 ? 100 : 1);

export function slider(
  o: Bound<number> & { min: number; max: number; step: number; unit?: string; done?: () => void },
): Control {
  const id = uid();
  const scale = shownScale(o.step);
  const range = h('input', { type: 'range', id, min: String(o.min), max: String(o.max), step: String(o.step) });
  const box = h('input', { type: 'text', inputMode: 'decimal', class: 'number', 'aria-label': `${o.label}, exact value` });
  const paint = (v: number): void => {
    // The filled part starts at zero, so sliders that go both ways show which way they lean.
    const at = (n: number): number => ((n - o.min) / (o.max - o.min)) * 100;
    const zero = at(Math.min(o.max, Math.max(o.min, 0)));
    range.style.setProperty('--from', `${Math.min(zero, at(v))}%`);
    range.style.setProperty('--to', `${Math.max(zero, at(v))}%`);
    if (document.activeElement !== box) box.value = `${Math.round(v * scale * 10) / 10}${o.unit ?? ''}`;
  };
  range.addEventListener('input', () => {
    paint(Number(range.value));
    o.set(Number(range.value));
  });
  range.addEventListener('change', () => o.done?.());
  const commit = (): void => {
    const typed = parseFloat(box.value.replace(',', '.'));
    if (Number.isFinite(typed)) o.set(Math.min(o.max, Math.max(o.min, typed / scale)));
    o.done?.();
  };
  box.addEventListener('focus', () => box.select());
  box.addEventListener('change', commit);
  box.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') box.blur();
  });
  box.addEventListener('blur', () => sync());
  const label = h('label', { for: id }, o.label);
  if (o.reset !== undefined) {
    label.title = 'Double-click to reset';
    label.addEventListener('dblclick', () => {
      o.set(o.reset!);
      o.done?.();
    });
  }
  const sync = (): void => {
    const v = o.get();
    if (Number(range.value) !== v) range.value = String(v);
    paint(v);
  };
  sync();
  return { el: h('div', { class: 'field slider' }, label, box, range), sync };
}

export function select(o: Bound<string> & { options: readonly string[] | (() => readonly string[]) }): Control {
  const id = uid();
  const options = typeof o.options === 'function' ? o.options() : o.options;
  const el = h('select', { id }, ...options.map((v) => new Option(v, v)));
  el.addEventListener('change', () => o.set(el.value));
  const sync = (): void => {
    el.value = o.get();
  };
  sync();
  return { el: h('div', { class: 'field row' }, h('label', { for: id }, o.label), el), sync };
}

export function toggle(o: Bound<boolean>): Control {
  const id = uid();
  const box = h('input', { type: 'checkbox', id, class: 'switch', role: 'switch' });
  box.addEventListener('change', () => o.set(box.checked));
  const sync = (): void => {
    box.checked = o.get();
  };
  sync();
  return { el: h('div', { class: 'field row' }, h('label', { for: id }, o.label), box), sync };
}

export function colour(o: Bound<string> & { done?: () => void }): Control {
  const id = uid();
  const box = h('input', { type: 'color', id });
  const code = h('span', { class: 'code' });
  box.addEventListener('input', () => o.set(box.value));
  box.addEventListener('change', () => o.done?.());
  const sync = (): void => {
    box.value = o.get();
    code.textContent = o.get();
  };
  sync();
  return { el: h('div', { class: 'field row' }, h('label', { for: id }, o.label), code, box), sync };
}

export function textBox(o: Bound<string> & { max: number; long?: boolean; done?: () => void }): Control {
  const id = uid();
  const box = o.long
    ? h('textarea', { id, rows: 4, maxLength: o.max, spellcheck: false })
    : h('input', { type: 'text', id, maxLength: o.max, spellcheck: false });
  box.addEventListener('input', () => o.set(box.value));
  box.addEventListener('change', () => o.done?.());
  const sync = (): void => {
    if (document.activeElement !== box) box.value = o.get();
  };
  sync();
  return { el: h('div', { class: 'field stack' }, h('label', { for: id }, o.label), box), sync };
}

/** A row of buttons where one is chosen. */
export function choices<T extends string>(o: Bound<T> & { options: readonly { value: T; label: string }[]; class?: string }): Control {
  const buttons = o.options.map(({ value, label }) =>
    h('button', { type: 'button', onclick: () => o.set(value), title: label }, label),
  );
  const sync = (): void => {
    const now = o.get();
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(o.options[i]!.value === now)));
  };
  sync();
  return {
    el: h('div', { class: 'field stack' }, h('span', { class: 'label' }, o.label), h('div', { class: `choices ${o.class ?? ''}` }, ...buttons)),
    sync,
  };
}

/** Plain content that never changes. */
export const fixed = (el: HTMLElement): Control => ({ el, sync: () => {} });

export const heading = (text: string): Control => fixed(h('h3', {}, text));
export const hint = (text: string): Control => fixed(h('p', { class: 'hint' }, text));

/** Saves a file to the person's computer. */
export function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  h('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const notice = (): HTMLElement => $('#notice');
let noticeTimer = 0;

/** Shows a short message at the bottom of the artboard. */
export function say(message: string, kind: 'info' | 'error' = 'info'): void {
  const el = notice();
  el.textContent = message;
  el.dataset.kind = kind;
  el.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = window.setTimeout(() => (el.hidden = true), kind === 'error' ? 9000 : 4000);
}
