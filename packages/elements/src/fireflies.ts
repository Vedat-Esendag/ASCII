import { CharGrid, hex, noise3, type RGB, type Tick } from '@ascii-scene-studio/engine';
import { clamp01, rnd, smoothstep, type ColorInput } from './util';

export interface FirefliesOptions {
  /** Number of fireflies. Default 40. */
  count?: number;
  /** Light color. Default a warm yellow-green. */
  color?: ColorInput;
  /** How fast they blink, multiplier. Default 1. */
  blink?: number;
  /** Depth, 0..1. Default 0.6. */
  depth?: number;
}

/** Drifting lights that blink. Each has its own path and rhythm. */
export function fireflies({
  count = 40,
  color = hex('#d6ff7a'),
  blink = 1,
  depth = 0.6,
}: FirefliesOptions = {}) {
  const c: RGB = typeof color === 'string' ? hex(color) : color;

  return (grid: CharGrid, tick: Tick): void => {
    const t = tick.time;
    for (let i = 0; i < count; i++) {
      const drift = noise3(i * 3.1, t * 0.15, 2) - 0.5;
      const drift2 = noise3(i * 1.7, t * 0.12, 5) - 0.5;
      const x = clamp01(rnd(i) + drift * 0.4) * (grid.cols - 1);
      const y = clamp01(rnd(i + 500) + drift2 * 0.3) * (grid.rows - 1);
      const wave = smoothstep(0.55, 1, 0.5 + 0.5 * Math.sin(t * (1.2 + rnd(i + 900)) * blink + i * 2.3));
      if (wave < 0.02) continue;
      grid.set(Math.round(x), Math.round(y), wave > 0.8 ? '*' : '.', c, 0.2 + 0.8 * wave, depth);
    }
  };
}
