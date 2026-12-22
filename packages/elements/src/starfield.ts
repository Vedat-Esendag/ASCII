import { CELL_ASPECT, CharGrid, flatShapes, hex, mix, noise2, type GlyphSource } from '@ascii-scene-studio/engine';
import { Light, still } from './light';
import { rnd, type Element } from './util';

export interface StarfieldOptions {
  count?: number;
  color?: string;
  /** 1 = as in nature. */
  twinkle?: number;
  /** Strength of the Milky Way, 0..1. */
  haze?: number;
}

const WARM = hex('#ffc9a0');
const COOL = hex('#a8c8ff');
const DUST = [hex('#5a6fd6'), hex('#d79ad0')] as const;

/** Twinkling stars. Most are faint and a few are bright, over the pale band of the Milky Way. */
export function starfield(
  { count = 240, color = '#e8f4ff', twinkle = 1, haze = 0 }: StarfieldOptions = {},
  glyphs: GlyphSource = flatShapes,
): Element {
  const c = hex(color);
  const light = new Light(glyphs, 0.5);

  const band = still((grid: CharGrid) => {
    light.begin(grid);
    for (let y = 0; y < grid.rows; y++) {
      for (let x = 0; x < grid.cols; x++) {
        const u = (x * CELL_ASPECT) / grid.rows;
        const v = y / grid.rows;
        const wide = (grid.cols * CELL_ASPECT) / grid.rows;
        // Rises from the lower left to the upper right.
        const off = v - 0.95 + (u / wide) * 0.95 + (noise2(u * 2, v * 2) - 0.5) * 0.25;
        const cloud = noise2(u * 5 + 3, v * 7) * 0.6 + noise2(u * 14, v * 18 + 5) * 0.4;
        const level = haze * 0.55 * Math.exp(-((off / 0.17) ** 2)) * Math.max(0, cloud - 0.22);
        if (level > 0.01) light.add(x, y, mix(DUST[0], DUST[1], noise2(u * 3 + 9, v * 3)), level);
      }
    }
    light.end(grid);
  });

  return (grid, tick) => {
    if (haze > 0) band(grid, tick);
    for (let i = 0; i < count; i++) {
      const x = Math.floor(rnd(i) * grid.cols);
      const y = Math.floor(rnd(i + 1000) * grid.rows);
      const size = rnd(i + 3000) ** 3; // many faint, few bright
      const wave = 0.5 + 0.5 * Math.sin(tick.time * (0.5 + rnd(i + 2000) * 2.5) * twinkle + i * 1.7);
      const tint = rnd(i + 4000);
      const own = tint < 0.2 ? mix(c, WARM, 0.7) : tint > 0.75 ? mix(c, COOL, 0.7) : c;
      const bright = 0.22 + 0.5 * size + (0.18 + 0.2 * size) * wave;
      grid.set(x, y, size > 0.55 ? (wave > 0.6 ? '*' : '+') : size > 0.12 ? '·' : '.', own, bright);
    }
  };
}
