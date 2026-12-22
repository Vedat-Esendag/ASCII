import { CELL_H, CELL_W, ZONES, hex, type CharGrid, type GlyphSource, type Tick } from '@ascii-scene-studio/engine';
import { Matcher } from './picture/match';
import type { Element } from './util';

/**
 * Draws lettering for big text: ink 0..1 for every point of a `width` × `height`
 * area, with the text centred at (x, y) and `size` points tall per line.
 * Supplied by the host, because it needs a canvas.
 */
export type Letterer = (
  text: string,
  area: { width: number; height: number; x: number; y: number; size: number; weight: number },
) => Float32Array;

export interface TextOptions {
  text: string;
  /** Centre, 0..1 of the artboard. */
  x: number;
  y: number;
  /** Line height in rows. 1 writes plain characters. More builds big letters out of characters. */
  size: number;
  weight: number;
  color: string;
  /** Characters big letters are built from. */
  chars: string;
  /** Colour behind the characters of big letters, 0..1. Makes them solid, so they can be read over a picture. */
  fill: number;
}

export function textLayer(o: TextOptions, glyphs: GlyphSource, letterer?: Letterer): Element {
  const color = hex(o.color);
  const lines = o.text.split('\n');

  /** Plain characters, one per cell. */
  const small = (grid: CharGrid): void => {
    const top = Math.round(o.y * grid.rows - lines.length / 2);
    lines.forEach((line, i) => {
      const width = [...line].length;
      grid.text(Math.round(o.x * grid.cols - width / 2), top + i, line, color);
    });
  };

  let ink: Float32Array | null = null;
  let key = '';
  const shapes = glyphs(o.chars);
  const matcher = new Matcher(shapes, 1);
  const cell = new Float32Array(ZONES);

  const big = (grid: CharGrid): void => {
    const width = grid.cols * CELL_W;
    const height = grid.rows * CELL_H;
    if (!ink || key !== `${width},${height}`) {
      ink = letterer!(o.text, {
        width,
        height,
        x: o.x * width,
        y: o.y * height,
        size: o.size * CELL_H,
        weight: o.weight,
      });
      key = `${width},${height}`;
    }
    for (let y = 0; y < grid.rows; y++) {
      for (let x = 0; x < grid.cols; x++) {
        let sum = 0;
        for (let k = 0; k < ZONES; k++) {
          const v = ink[(y * CELL_H + Math.floor(k / CELL_W)) * width + x * CELL_W + (k % CELL_W)]!;
          cell[k] = v;
          sum += v;
        }
        const mean = sum / ZONES;
        if (mean < 0.04) continue;
        if (o.fill > 0) grid.fill(x, y, color, Math.min(1, mean * o.fill));
        const g = matcher.find(cell, mean);
        if (shapes.chars[g] !== ' ') grid.set(x, y, shapes.chars[g]!, color);
      }
    }
  };

  const draw: Element = (grid: CharGrid, _tick: Tick): void => {
    if (o.text.trim() === '') return;
    if (o.size <= 1 || !letterer) small(grid);
    else big(grid);
  };
  draw.still = true;
  return draw;
}
