import { CELL_ASPECT, flatShapes, hex, mix, noise2, type GlyphSource } from '@ascii-scene-studio/engine';
import { Light } from './light';
import { clamp01, smoothstep, type Element } from './util';

export interface AuroraOptions {
  /** Colour at the lower edge of the curtains. */
  colorA?: string;
  /** Colour at the top of the curtains. */
  colorB?: string;
  /** How far down the sky the curtains reach, 0..1. */
  height?: number;
  /** 1 = as in nature. */
  speed?: number;
  /** Brightness, 0..3. */
  intensity?: number;
}

const CURTAINS = 3;

/**
 * Curtains of light. Each has a sharp lower edge that folds slowly, and thin
 * tall rays that rise from it and fade.
 */
export function aurora(
  { colorA = '#3dffb0', colorB = '#9d7bff', height = 0.5, speed = 1, intensity = 1.6 }: AuroraOptions = {},
  glyphs: GlyphSource = flatShapes,
): Element {
  const a = hex(colorA);
  const b = hex(colorB);
  const light = new Light(glyphs, 0.6);

  return (grid, tick) => {
    const t = tick.time * speed;
    light.begin(grid);
    for (let s = 0; s < CURTAINS; s++) {
      for (let x = 0; x < grid.cols; x++) {
        const u = (x * CELL_ASPECT) / grid.rows; // in heights of the board, so rays keep their width
        const patch = noise2(u * 2.3 + s * 11.7 - t * 0.04, t * 0.09 + s * 5);
        const ray = noise2(u * 30 + s * 31.3 + t * 0.22, t * 0.4 + s * 3);
        const power = intensity * smoothstep(0.32, 0.78, patch) * (0.16 + 0.75 * ray ** 2);
        if (power < 0.02) continue;
        const edge = height * (0.5 + 0.62 * noise2(u * 1.2 + s * 7.3 + t * 0.03, t * 0.08 + s * 9));
        const tall = height * (0.4 + 0.6 * ray);
        for (let y = 0; y < grid.rows; y++) {
          const up = edge - (y + 0.5) / grid.rows;
          if (up < -0.1) break;
          const level = power * (up < 0 ? Math.exp(up * 48) : Math.exp((-up / tall) * 2.4));
          if (level > 0.012) light.add(x, y, mix(a, b, clamp01((up / tall) * 1.1)), level);
        }
      }
    }
    light.end(grid);
  };
}
