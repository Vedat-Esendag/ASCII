import { hex, type CharGrid, type RGB, type Tick } from '@ascii-scene-studio/engine';
import type { Element } from './util';

/** One character placed by hand. A space hides what's under it. */
export interface Mark {
  ch: string;
  color: string;
}

/** Hand-placed characters, for a grid of a certain size. Treat as read-only: make a copy to change it. */
export interface Paint {
  cols: number;
  rows: number;
  /** By cell: y * cols + x. */
  marks: ReadonlyMap<number, Mark>;
}

export const emptyPaint = (cols: number, rows: number): Paint => ({ cols, rows, marks: new Map() });

/** Moves marks to a grid of another size. Where the grid gets finer, each mark covers the cells it used to. */
export function resizePaint(paint: Paint, cols: number, rows: number): Paint {
  if (paint.cols === cols && paint.rows === rows) return paint;
  const marks = new Map<number, Mark>();
  for (let y = 0; y < rows; y++) {
    const oy = Math.min(paint.rows - 1, Math.floor(((y + 0.5) / rows) * paint.rows));
    for (let x = 0; x < cols; x++) {
      const ox = Math.min(paint.cols - 1, Math.floor(((x + 0.5) / cols) * paint.cols));
      const mark = paint.marks.get(oy * paint.cols + ox);
      if (mark) marks.set(y * cols + x, mark);
    }
  }
  return { cols, rows, marks };
}

export function paintLayer(paint: Paint, ground: RGB): Element {
  let sized = paint;
  const colors = new Map<string, RGB>();
  const draw: Element = (grid: CharGrid, _tick: Tick): void => {
    if (sized.cols !== grid.cols || sized.rows !== grid.rows) sized = resizePaint(paint, grid.cols, grid.rows);
    for (const [i, mark] of sized.marks) {
      const x = i % grid.cols;
      const y = Math.floor(i / grid.cols);
      let color = colors.get(mark.color);
      if (!color) colors.set(mark.color, (color = hex(mark.color)));
      grid.fill(x, y, ground, 1);
      if (mark.ch !== ' ') grid.set(x, y, mark.ch, color);
    }
  };
  draw.still = true;
  return draw;
}

/** Runs of neighbouring marks with one colour: [x, y, text, colour]. */
export type PackedPaint = { cols: number; rows: number; runs: [number, number, string, string][] };

export function packPaint(paint: Paint): PackedPaint {
  const runs: PackedPaint['runs'] = [];
  let next = -1;
  for (const i of [...paint.marks.keys()].sort((a, b) => a - b)) {
    const { ch, color } = paint.marks.get(i)!;
    const last = runs[runs.length - 1];
    if (last && i === next && i % paint.cols !== 0 && last[3] === color) last[2] += ch;
    else runs.push([i % paint.cols, Math.floor(i / paint.cols), ch, color]);
    next = i + 1;
  }
  return { cols: paint.cols, rows: paint.rows, runs };
}

export function unpackPaint(json: unknown): Paint {
  const p = json as Partial<PackedPaint> | null;
  const size = (v: unknown): v is number => Number.isInteger(v) && (v as number) > 0 && (v as number) <= 2000;
  if (!p || !size(p.cols) || !size(p.rows) || !Array.isArray(p.runs)) throw new Error('Painted characters are damaged');
  const marks = new Map<number, Mark>();
  for (const run of p.runs) {
    const [x, y, text, color] = run;
    if (!Number.isInteger(x) || !Number.isInteger(y) || typeof text !== 'string' || !/^#[0-9a-f]{6}$/i.test(color)) {
      throw new Error('Painted characters are damaged');
    }
    [...text].forEach((ch, k) => {
      if (x >= 0 && y >= 0 && x + k < p.cols! && y < p.rows!) marks.set(y * p.cols! + x + k, { ch, color });
    });
  }
  return { cols: p.cols, rows: p.rows, marks };
}
