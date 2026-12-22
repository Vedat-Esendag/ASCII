import { hex } from '@ascii-scene-studio/engine';
import { rnd, wrap, type Element } from './util';

export interface SnowOptions {
  /** Number of flakes. */
  amount?: number;
  /** Sideways drift in columns per second. */
  wind?: number;
  /** Fall speed in rows per second for the nearest flakes. */
  speed?: number;
  color?: string;
}

/**
 * Falling flakes. Near ones are bigger, brighter and faster. Positions come
 * from time alone, so the same moment always gives the same frame.
 */
export function snow({ amount = 140, wind = 1.5, speed = 4, color = '#f4f8ff' }: SnowOptions = {}): Element {
  const c = hex(color);

  return (grid, tick) => {
    const { cols, rows } = grid;
    // Far flakes first, so near ones end up in front.
    for (let i = 0; i < amount; i++) {
      const near = i / amount;
      const drift = wind * (0.5 + near) * tick.time + Math.sin(tick.time * 0.7 + i) * 1.5;
      const x = wrap(rnd(i + 1) * cols + drift, cols);
      const y = wrap(rnd(i + 2) * rows + tick.time * speed * (0.45 + 0.9 * near), rows);
      grid.set(x, y, near > 0.85 ? '●' : near > 0.5 ? '•' : near > 0.2 ? '·' : '.', c, 0.45 + 0.55 * near);
    }
  };
}
