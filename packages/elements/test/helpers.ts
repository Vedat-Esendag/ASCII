import { CharGrid, toShapes, type GlyphSource, type Tick } from '@ascii-scene-studio/engine';
import { buildScene, parseScene, type Element, type ImageLike, type LayerFile, type Look, type Settings } from '../src/index';

/** A few characters drawn on the 3 × 5 zones of a cell, so a test knows exactly what fits where. */
const DRAWN: Record<string, string> = {
  '.': '... ... ... ... .#.',
  _: '... ... ... ... ###',
  '-': '... ... ### ... ...',
  '|': '.#. .#. .#. .#. .#.',
  '/': '..# ..# .#. #.. #..',
  '\\': '#.. #.. .#. ..# ..#',
  '+': '... .#. ### .#. ...',
  '#': '### ### ### ### ###',
};

export const drawn: GlyphSource = (chars, weights = [0]) =>
  toShapes(
    [...chars]
      .filter((ch) => ch !== ' ')
      .flatMap((ch) =>
        weights.map((weight) => ({ ch, weight, ink: [...DRAWN[ch]!.replaceAll(' ', '')].map((c) => (c === '#' ? 1 : 0)) })),
      ),
  );

/** All characters that {@link drawn} knows. */
export const ALL_DRAWN = Object.keys(DRAWN).join('');

type Pixel = number | [number, number, number] | [number, number, number, number];

/** A picture from a function of the place, 0..1 across and down. Values are 0..1 too. */
export function image(width: number, height: number, at: (u: number, v: number) => Pixel): ImageLike {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = at((x + 0.5) / width, (y + 0.5) / height);
      const [r, g, b, a = 1] = typeof p === 'number' ? [p, p, p] : p;
      data.set([r * 255, g * 255, b * 255, a * 255], (y * width + x) * 4);
    }
  }
  return { width, height, data };
}

export const tick = (time: number, loop?: number): Tick => ({
  time,
  dt: 1 / 60,
  frame: Math.round(time * 60),
  ...(loop === undefined ? {} : { loop }),
});

/** Switches off everything that improves a picture, so tones can be predicted. */
export const PLAIN: Settings = { levels: 0, detail: 0, contrast: 1, variety: 0, weights: 0 };

/** A scene with one picture in it. */
export function show(
  picture: ImageLike,
  settings: Settings,
  { glyphs, look, layer }: { glyphs?: GlyphSource; look?: Partial<Look>; layer?: Partial<LayerFile> } = {},
): Element {
  const scene = parseScene({
    format: 'ascii-scene',
    version: 2,
    name: 'Test',
    look,
    layers: [{ element: 'picture', asset: 'a', settings: { ...PLAIN, ...settings } }],
  });
  Object.assign(scene.layers[0]!, layer);
  return buildScene(scene, { assets: { a: picture }, glyphs });
}

/** Draws one moment on a fresh grid. */
export function frame(element: Element, cols: number, rows: number, time = 0, loop?: number): CharGrid {
  const grid = new CharGrid(cols, rows);
  element(grid, tick(time, loop));
  return grid;
}

export const charsOf = (g: CharGrid): string[] =>
  Array.from({ length: g.rows }, (_, y) => Array.from({ length: g.cols }, (_v, x) => g.get(x, y)!.char).join(''));

/** True when both grids show the same characters in the same colours. */
export const same = (a: CharGrid, b: CharGrid): boolean =>
  charsOf(a).join('\n') === charsOf(b).join('\n') &&
  a.colors.every((v, i) => v === b.colors[i]) &&
  a.fills.every((v, i) => v === b.fills[i]) &&
  a.cells.every((v, i) => i % 4 !== 2 || v === b.cells[i]);

/** How many cells show anything at all. */
export function visible(g: CharGrid): number {
  let n = 0;
  for (let i = 0; i < g.cols * g.rows; i++) if (g.cells[i * 4]! | g.cells[i * 4 + 1]! | g.fills[i * 4 + 3]!) n++;
  return n;
}

/** The light a cell gives off, 0..1: its colour behind, and some of its character. */
function lightOf(g: CharGrid, i: number): number {
  const cover = g.fills[i * 4 + 3]! / 255;
  const ink = g.cells[i * 4]! | g.cells[i * 4 + 1]! ? g.cells[i * 4 + 2]! / 255 : 0;
  let sum = 0;
  for (let k = 0; k < 3; k++) sum += g.fills[i * 4 + k]! * cover * 0.7 + g.colors[i * 4 + k]! * ink * 0.3;
  return sum / 3 / 255;
}

/** How different two frames look on average, 0..1. */
export function change(a: CharGrid, b: CharGrid): number {
  const n = a.cols * a.rows;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += Math.abs(lightOf(a, i) - lightOf(b, i));
  return sum / n;
}

/** The change from each frame of a loop to the next one. The last entry is the way back to the start. */
export function steps(element: Element, cols: number, rows: number, loop: number, count: number): number[] {
  const frames = Array.from({ length: count }, (_, i) => frame(element, cols, rows, (i / count) * loop, loop));
  return frames.map((f, i) => change(f, frames[(i + 1) % count]!));
}
