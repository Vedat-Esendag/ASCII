import { CharGrid, hex, type RGB, type Tick } from '@ascii-scene-studio/engine';
import { rnd, wrap, type ColorInput } from './util';

export interface SnowOptions {
  /** Number of flakes. Default 140. */
  amount?: number;
  /** Sideways drift in cells per second. Default 1.5. */
  wind?: number;
  /** Fall speed in cells per second for the nearest flakes. Default 4. */
  speed?: number;
  /** Flake color. Default a cool white. */
  color?: ColorInput;
  /** Nearest depth, 0..1. Flakes spread from here to `depth + 0.3`. Default 0.05. */
  depth?: number;
}

/**
 * Falling flakes with depth. Near flakes are bigger, brighter and faster; far
 * flakes are small and dim. Positions come from time alone, so the same tick
 * always gives the same frame.
 */
export function snow({
  amount = 140,
  wind = 1.5,
  speed = 4,
  color = hex('#f4f8ff'),
  depth = 0.05,
}: SnowOptions = {}) {
  const c: RGB = typeof color === 'string' ? hex(color) : color;

  return (grid: CharGrid, tick: Tick): void => {
    const { cols, rows } = grid;
    for (let i = 0; i < amount; i++) {
      const z = rnd(i + 5000); // 0 = nearest, 1 = farthest of the band
      const d = depth + 0.3 * z;
      const nearness = 1 - z;
      const fall = speed * (0.45 + 0.9 * nearness);
      const drift = wind * (0.5 + nearness);

      const x = wrap(rnd(i + 1) * cols + tick.time * drift + Math.sin(tick.time * 0.7 + i) * 1.5, cols);
      const y = wrap(rnd(i + 2) * rows + tick.time * fall, rows);

      const ch = nearness > 0.66 ? 'o' : nearness > 0.33 ? '*' : '.';
      grid.set(Math.floor(x), Math.floor(y), ch, c, 0.5 + 0.5 * nearness, d);
    }
  };
}
