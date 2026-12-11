import { CharGrid, hex, type RGB, type Tick } from '@ascii-scene-studio/engine';
import { rnd, wrap, type ColorInput } from './util';

export interface RainOptions {
  /** Number of streaks. Default 220. */
  amount?: number;
  /** Fall speed in cells per second for the nearest streaks. Default 22. */
  speed?: number;
  /** Slant in cells per second, sideways. Default 3. */
  slant?: number;
  /** Streak color. Default a cool blue-white. */
  color?: ColorInput;
  /** Nearest depth, 0..1. Default 0.1. */
  depth?: number;
}

/** Falling rain streaks with depth. Near streaks are faster and brighter. */
export function rain({
  amount = 220,
  speed = 22,
  slant = 3,
  color = hex('#b8dcff'),
  depth = 0.1,
}: RainOptions = {}) {
  const c: RGB = typeof color === 'string' ? hex(color) : color;

  return (grid: CharGrid, tick: Tick): void => {
    const { cols, rows } = grid;
    for (let i = 0; i < amount; i++) {
      const z = rnd(i + 7000);
      const nearness = 1 - z;
      const fall = speed * (0.5 + 0.8 * nearness);
      const x = wrap(rnd(i + 1) * cols + tick.time * slant * (0.5 + nearness), cols);
      const y = wrap(rnd(i + 2) * rows + tick.time * fall, rows);
      grid.set(Math.floor(x), Math.floor(y), nearness > 0.5 ? '|' : '.', c, 0.3 + 0.6 * nearness, depth + 0.3 * z);
    }
  };
}
