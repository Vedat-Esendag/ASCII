/** The colours of the studio itself, as set in base.css. The picture and its exports never change with them. */
export const COLOURS = { grey: 'Grey', phosphor: 'Phosphor', graphite: 'Graphite', amber: 'Amber' } as const;
export type Colours = keyof typeof COLOURS;

/** index.html reads the same key before the page is drawn. */
const KEY = 'ascii-studio-colours';

/** The name of a colour set, or grey for anything that isn't one. */
export const coloursFrom = (name: string | null | undefined): Colours =>
  name && Object.hasOwn(COLOURS, name) ? (name as Colours) : 'grey';

export const currentColours = (): Colours => coloursFrom(document.documentElement.dataset.colours);

/** Puts a set on the page, and on the bar that phones draw around it. */
export function wearColours(name: Colours): void {
  const root = document.documentElement;
  root.dataset.colours = name;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(root).getPropertyValue('--chrome').trim());
}

/** The same, and remembers it on this device. */
export function chooseColours(name: Colours): void {
  wearColours(name);
  try {
    localStorage.setItem(KEY, name);
  } catch {
    // A browser that keeps nothing goes back to grey next time.
  }
}
