import { CELL_ASPECT, hex } from '@ascii-scene-studio/engine';
import { rnd, wrap, type Element } from './util';

export interface RainOptions {
  /** Number of streaks. */
  amount?: number;
  /** Fall speed in rows per second for the nearest streaks. */
  speed?: number;
  /** Sideways speed in columns per second. */
  slant?: number;
  color?: string;
}

/** Falling rain. Near streaks are longer, faster and brighter. */
export function rain({ amount = 220, speed = 22, slant = 3, color = '#b8dcff' }: RainOptions = {}): Element {
  const c = hex(color);
  // The character leans the way the drops fall.
  const lean = speed > 0 ? (slant * CELL_ASPECT) / speed : 0;
  const mark = Math.abs(lean) < 0.22 ? '|' : lean > 0 ? '\\' : '/';

  return (grid, tick) => {
    for (let i = 0; i < amount; i++) {
      const near = 1 - rnd(i + 7000);
      const fall = speed * (0.5 + 0.8 * near);
      const drift = slant * (0.5 + 0.8 * near);
      const span = grid.rows + 4;
      const x = rnd(i + 1) * grid.cols + tick.time * drift;
      const y = wrap(rnd(i + 2) * span + tick.time * fall, span);
      const long = 1 + Math.round(near * 3);
      for (let k = 0; k < long; k++) {
        const px = Math.floor(wrap(x - (fall > 0 ? (k * drift) / fall : 0), grid.cols));
        grid.set(px, Math.floor(y) - k, near > 0.3 ? mark : '.', c, (0.18 + 0.7 * near ** 1.5) * (1 - k / (long + 1)));
      }
    }
  };
}
