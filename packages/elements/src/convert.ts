import { CharGrid, hex, type RGB, type Tick } from '@ascii-scene-studio/engine';
import { sample, type Sample } from './photo';
import type { ImageLike } from './registry';
import { clamp01, rampChar, type ColorInput, type Element } from './util';

export interface ConvertOptions {
  /** Characters from darkest to brightest. Default ' .:-=+*#%@'. */
  ramp?: string;
  /** Contrast around mid grey. 1 = unchanged. Default 1. */
  contrast?: number;
  /** Added to every brightness, -0.5..0.5. Default 0. */
  brightness?: number;
  /** Swap dark and light. Default false. */
  invert?: boolean;
  /** 'original' keeps the picture's colours. 'mono' uses `monoColor`. Default 'original'. */
  colors?: 'original' | 'mono';
  monoColor?: ColorInput;
  /** Edge emphasis, 0..1: draws / \ | - where the picture has outlines. Default 0. */
  edges?: number;
  /** Floyd–Steinberg dithering between the characters of the ramp. Default false. */
  dither?: boolean;
  /** Depth of the picture. Default 0.5. */
  depth?: number;
}

/** Converts a picture to ASCII: one character per cell, chosen from its brightness. */
export function asciiImage(image: ImageLike, options: ConvertOptions = {}): Element {
  const ramp = options.ramp ?? ' .:-=+*#%@';
  const contrast = options.contrast ?? 1;
  const brightness = options.brightness ?? 0;
  const invert = options.invert ?? false;
  const colors = options.colors ?? 'original';
  const mono: RGB = typeof options.monoColor === 'string' ? hex(options.monoColor) : (options.monoColor ?? hex('#7cffb2'));
  const edges = options.edges ?? 0;
  const dither = options.dither ?? false;
  const depth = options.depth ?? 0.5;

  let cache: Sample | null = null;
  let cacheVersion: number | undefined;

  return (grid: CharGrid, _tick: Tick): void => {
    let s = cache;
    const stale = !s || s.cols !== grid.cols || s.rows !== grid.rows || (image.version !== undefined && image.version !== cacheVersion);
    if (stale || !s) {
      s = sample(image, grid.cols, grid.rows, contrast);
      cache = s;
      cacheVersion = image.version;
    }
    if (ramp.length === 0) return;

    const n = s.cols * s.rows;
    // Brightness per cell, after the picture's own levels, contrast, brightness and invert.
    const level = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      if (!s.inside[i]) continue;
      const v = clamp01(s.lum[i]! + brightness);
      level[i] = invert ? 1 - v : v;
    }

    const steps = ramp.length - 1;
    // Dithering spreads the rounding error to neighbours, so mid tones look like a mix.
    const index = new Uint16Array(n);
    if (dither) {
      for (let y = 0; y < s.rows; y++) {
        for (let x = 0; x < s.cols; x++) {
          const i = y * s.cols + x;
          if (!s.inside[i]) continue;
          const old = level[i]!;
          const q = Math.round(clamp01(old) * steps);
          index[i] = q;
          const err = old - q / steps;
          spread(level, s, x + 1, y, err * (7 / 16));
          spread(level, s, x - 1, y + 1, err * (3 / 16));
          spread(level, s, x, y + 1, err * (5 / 16));
          spread(level, s, x + 1, y + 1, err * (1 / 16));
        }
      }
    } else {
      for (let i = 0; i < n; i++) index[i] = Math.min(steps, Math.floor(clamp01(level[i]!) * ramp.length));
    }

    for (let y = 0; y < s.rows; y++) {
      for (let x = 0; x < s.cols; x++) {
        const i = y * s.cols + x;
        if (!s.inside[i]) continue;
        const l = clamp01(level[i]!);
        let ch = ramp.charAt(index[i]!);
        if (edges > 0) {
          const e = edgeChar(s, x, y, edges);
          if (e) ch = e;
        }
        if (ch === ' ') continue;
        const rgb: RGB = colors === 'mono' ? mono : { r: s.rgb[i * 3]!, g: s.rgb[i * 3 + 1]!, b: s.rgb[i * 3 + 2]! };
        grid.set(x, y, ch, rgb, 0.15 + 0.85 * l, depth);
      }
    }
  };
}

/** Adds `err` to a neighbouring cell's level, if it's inside the picture. */
function spread(level: Float32Array, s: Sample, x: number, y: number, err: number): void {
  if (x < 0 || y < 0 || x >= s.cols || y >= s.rows) return;
  const i = y * s.cols + x;
  if (!s.inside[i]) return;
  level[i] = level[i]! + err;
}

/** A line character where the picture's brightness changes sharply, or null. */
function edgeChar(s: Sample, x: number, y: number, amount: number): string | null {
  if (x < 1 || y < 1 || x >= s.cols - 1 || y >= s.rows - 1) return null;
  const at = (xx: number, yy: number) => s.lum[yy * s.cols + xx]!;
  const gx = at(x + 1, y) - at(x - 1, y);
  const gy = at(x, y + 1) - at(x, y - 1);
  const mag = Math.hypot(gx, gy);
  // Higher amount: weaker edges count too.
  if (mag < 0.6 * (1 - amount)) return null;
  // The line runs across the gradient, so a vertical gradient gives a horizontal line.
  const ax = Math.abs(gx);
  const ay = Math.abs(gy);
  if (ax > 2 * ay) return '|';
  if (ay > 2 * ax) return '-';
  return gx * gy > 0 ? '\\' : '/';
}
