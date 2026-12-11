import { CharGrid, hex, type RGB, type Tick } from '@ascii-scene-studio/engine';
import { rnd, type ColorInput } from './util';

export interface StarfieldOptions {
  /** Number of stars. Default 240. */
  count?: number;
  /** Star color. Default a cool white. */
  color?: ColorInput;
  /** Twinkle speed multiplier. Default 1. */
  twinkle?: number;
  /** Depth of the whole field, 0 (front) .. 1 (back). Default 0.9. */
  depth?: number;
}

/** Twinkling stars at fixed positions. Each star has its own speed and phase. */
export function starfield({
  count = 240,
  color = hex('#e8f4ff'),
  twinkle = 1,
  depth = 0.9,
}: StarfieldOptions = {}) {
  const c: RGB = typeof color === 'string' ? hex(color) : color;

  return (grid: CharGrid, tick: Tick): void => {
    for (let i = 0; i < count; i++) {
      const x = Math.floor(rnd(i) * grid.cols);
      const y = Math.floor(rnd(i + 1000) * grid.rows);
      const speed = (0.5 + rnd(i + 2000) * 2.5) * twinkle;
      const wave = 0.5 + 0.5 * Math.sin(tick.time * speed + i * 1.7);
      const ch = wave > 0.85 ? '+' : '.';
      grid.set(x, y, ch, c, 0.2 + 0.6 * wave, depth);
    }
  };
}
