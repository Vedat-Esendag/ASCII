import { CELL_H, CELL_W, ZONES, hex, type CharGrid, type GlyphSource, type RGB } from '@ascii-scene-studio/engine';
import { Sketch, still } from './light';
import { blur } from './picture/tone';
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
  /** Colour behind the characters of big letters, 0..1. */
  fill: number;
  /** Darkens what's around the letters, 0..1, so they can be read over a picture. */
  shadow: number;
  ground: RGB;
}

export function textLayer(o: TextOptions, glyphs: GlyphSource, letterer?: Letterer): Element {
  const color = hex(o.color);
  const { ground } = o;
  const lines = o.text.split('\n');
  const sketch = new Sketch(glyphs, o.chars);

  /** Plain characters, one per cell. */
  const small = (grid: CharGrid): void => {
    const top = Math.round(o.y * grid.rows - lines.length / 2);
    lines.forEach((line, i) => {
      const width = [...line].length;
      const left = Math.round(o.x * grid.cols - width / 2);
      for (let x = left - 1; x <= left + width; x++) grid.fill(x, top + i, ground, o.shadow);
      grid.text(left, top + i, line, color);
    });
  };

  const big = (grid: CharGrid): void => {
    const { cols, rows } = grid;
    const width = cols * CELL_W;
    const height = rows * CELL_H;
    const ink = letterer!(o.text, {
      width,
      height,
      x: o.x * width,
      y: o.y * height,
      size: o.size * CELL_H,
      weight: o.weight,
    });
    const mean = new Float32Array(cols * rows);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) mean[Math.floor(y / CELL_H) * cols + Math.floor(x / CELL_W)]! += ink[y * width + x]! / ZONES;
    }
    const near = o.shadow > 0 ? blur(mean, cols, rows, Math.max(1, Math.round(o.size / 9))) : mean;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const i = y * cols + x;
        const shade = o.shadow * Math.min(1, near[i]! * 3.5);
        const solid = mean[i]! * o.fill;
        const cover = shade + solid - shade * solid;
        if (cover < 0.01 && mean[i]! < 0.04) continue;
        // The letter's own colour lies on top of the shadow.
        const part = cover > 0 ? solid / cover : 0;
        const back = {
          r: ground.r + (color.r - ground.r) * part,
          g: ground.g + (color.g - ground.g) * part,
          b: ground.b + (color.b - ground.b) * part,
        };
        if (mean[i]! < 0.04) {
          grid.fill(x, y, back, cover);
          continue;
        }
        for (let k = 0; k < ZONES; k++) {
          sketch.cell[k] = ink[(y * CELL_H + Math.floor(k / CELL_W)) * width + x * CELL_W + (k % CELL_W)]!;
        }
        sketch.put(grid, x, y, color, back, cover);
      }
    }
  };

  return still((grid) => {
    if (o.text.trim() === '') return;
    if (o.size <= 1 || !letterer) small(grid);
    else big(grid);
  });
}
