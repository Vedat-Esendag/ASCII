import { CharGrid, hex, mix, noise3, type RGB, type Tick } from '@ascii-scene-studio/engine';
import { clamp01, rampChar, smoothstep, type ColorInput } from './util';

export interface AuroraOptions {
  /** Color at the bottom of the curtains. Default a soft green. */
  colorA?: ColorInput;
  /** Color at the top of the curtains. Default a soft violet. */
  colorB?: ColorInput;
  /** How far down the screen the aurora reaches, 0..1. Default 0.5. */
  height?: number;
  /** Wave speed multiplier. Default 1. */
  speed?: number;
  /** Brightness multiplier, 0..3. Default 1.6. */
  intensity?: number;
  /** Depth of the aurora, 0..1. Default 0.8. */
  depth?: number;
}

// Light marks only. Heavy characters (#, %, @) and solid blocks make the aurora look blocky.
const RAMP = '·:;+';

/**
 * Curtains of light: slow waves across the sky, thin tall rays inside them,
 * and a small per-cell shimmer so flat areas don't turn into bands. Color
 * shifts from green at the bottom to violet at the top.
 */
export function aurora({
  colorA = hex('#3dffb0'),
  colorB = hex('#9d7bff'),
  height = 0.5,
  speed = 1,
  intensity = 1.6,
  depth = 0.8,
}: AuroraOptions = {}) {
  const a: RGB = typeof colorA === 'string' ? hex(colorA) : colorA;
  const b: RGB = typeof colorB === 'string' ? hex(colorB) : colorB;

  return (grid: CharGrid, tick: Tick): void => {
    const t = tick.time * speed;
    const bottom = Math.max(1, Math.floor(grid.rows * clamp01(height)));

    for (let y = 0; y < bottom; y++) {
      const up = 1 - y / bottom; // 1 at the top of the band, 0 at the bottom
      const fade = Math.pow(up, 1.1);
      for (let x = 0; x < grid.cols; x++) {
        const wave = noise3(x * 0.035, t * 0.1, 1.3);
        const rays = noise3(x * 0.22, y * 0.05, t * 0.3 + 7);
        const shimmer = noise3(x * 0.6, y * 0.3, t * 0.8 + 3);
        const curtain = smoothstep(0.3, 0.72, wave * 0.5 + rays * 0.5);
        const level = curtain * (0.75 + 0.25 * shimmer) * fade * intensity;
        if (level < 0.14) continue;

        const hue = clamp01(noise3(x * 0.02, t * 0.05, 9) * 0.6 + up * 0.5);
        grid.set(x, y, rampChar(RAMP, level), mix(a, b, hue), 0.25 + 0.75 * clamp01(level), depth);
      }
    }
  };
}
