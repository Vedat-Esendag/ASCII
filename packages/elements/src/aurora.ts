import { CharGrid, hex, mix, noise3, type RGB, type Tick } from '@ascii-scene-studio/engine';
import { clamp01, rampChar, smoothstep, type ColorInput } from './util';

export interface AuroraOptions {
  /** Lowest green/teal color. Default a soft green. */
  colorA?: ColorInput;
  /** Highest violet color. Default a soft purple. */
  colorB?: ColorInput;
  /** How far down the screen the aurora reaches, 0..1. Default 0.5. */
  height?: number;
  /** Wave speed multiplier. Default 1. */
  speed?: number;
  /** Brightness multiplier, 0..1 or more. Default 1. */
  intensity?: number;
  /** Depth of the aurora, 0..1. Default 0.8. */
  depth?: number;
}

/**
 * Waving curtains of light made from noise. Each cell's brightness comes from
 * two noise fields: a slow one for the big waves and a fine, tall one for the
 * streaks. Brightness fades toward the bottom of the aurora band.
 */
export function aurora({
  colorA = hex('#3dffb0'),
  colorB = hex('#9d7bff'),
  height = 0.5,
  speed = 1,
  intensity = 1,
  depth = 0.8,
}: AuroraOptions = {}) {
  const a: RGB = typeof colorA === 'string' ? hex(colorA) : colorA;
  const b: RGB = typeof colorB === 'string' ? hex(colorB) : colorB;
  // Light characters only: heavy ones (#, %, @) turn the aurora into solid blocks.
  const ramp = '.:;~-=+';

  return (grid: CharGrid, tick: Tick): void => {
    const t = tick.time * speed;
    const bottom = Math.floor(grid.rows * clamp01(height));

    for (let y = 0; y < bottom; y++) {
      const fade = Math.pow(1 - y / bottom, 1.4);
      for (let x = 0; x < grid.cols; x++) {
        const wave = noise3(x * 0.045, t * 0.12, 1.3);
        const streak = noise3(x * 0.11, y * 0.03, t * 0.25 + 7);
        const curtain = smoothstep(0.42, 0.85, wave * 0.6 + streak * 0.6);
        const level = curtain * fade * intensity;
        if (level < 0.04) continue;

        const hue = noise3(x * 0.02, t * 0.05, 9);
        grid.set(x, y, rampChar(ramp, level), mix(a, b, hue), 0.3 + 0.7 * clamp01(level), depth);
      }
    }
  };
}
