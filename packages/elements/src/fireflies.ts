import { flatShapes, hex, noise3, type GlyphSource } from '@ascii-scene-studio/engine';
import { Light } from './light';
import { clamp01, rnd, smoothstep, type Element } from './util';

export interface FirefliesOptions {
  count?: number;
  color?: string;
  /** How fast they blink. 1 = as in nature. */
  blink?: number;
}

/** Drifting lights that blink. Each has its own path, size and rhythm. */
export function fireflies(
  { count = 40, color = '#d6ff7a', blink = 1 }: FirefliesOptions = {},
  glyphs: GlyphSource = flatShapes,
): Element {
  const c = hex(color);
  const light = new Light(glyphs, 0.5);

  return (grid, tick) => {
    const t = tick.time;
    light.begin(grid);
    for (let i = 0; i < count; i++) {
      const x = clamp01(rnd(i) + (noise3(i * 3.1, t * 0.15, 2) - 0.5) * 0.4) * grid.cols;
      const y = clamp01(rnd(i + 500) + (noise3(i * 1.7, t * 0.12, 5) - 0.5) * 0.3) * grid.rows;
      const lit = smoothstep(0.4, 1, 0.5 + 0.5 * Math.sin(t * (1.2 + rnd(i + 900)) * blink + i * 2.3));
      if (lit < 0.02) continue;
      const near = rnd(i + 1500) ** 2;
      light.glow(x, y, grid.rows * (0.022 + 0.04 * near), c, lit * (0.8 + 0.8 * near));
    }
    light.end(grid);
  };
}
