import { CharGrid, hex, mix, noise3, type RGB, type Tick } from '@ascii-scene-studio/engine';
import type { ImageLike } from './registry';
import { clamp01, rampChar, type ColorInput, type Element } from './util';

export interface PhotoOptions {
  /** Contrast around mid grey. 1 = unchanged. Default 1. */
  contrast?: number;
  /** How much the picture shimmers, 0..1. Default 0.4. */
  alive?: number;
  /** 0 = every cell uses `tint`, 1 = the photo's own colors. Default 1. */
  colorMix?: number;
  /** Color used when colorMix is 0, and as the tint otherwise. Default white. */
  tint?: ColorInput;
  /** Depth of the picture, 0..1. Default 0.5. */
  depth?: number;
}

// Light to dark, so bright parts of the photo get the heavier characters.
const RAMP = ' ·.:-~=+*';

export interface Sample {
  cols: number;
  rows: number;
  /** Per cell: 1 when the photo covers it, 0 when it's outside the fitted picture. */
  inside: Uint8Array;
  /** Per cell: luminance 0..1 after contrast. */
  lum: Float32Array;
  /** Per cell: RGB 0..1. */
  rgb: Float32Array;
}

/**
 * Samples the image into the grid. The picture is fitted, centered and not
 * stretched. Cells are about twice as tall as they are wide, so the fit uses
 * that ratio. Each cell averages a few pixels inside its area.
 */
export function sample(image: ImageLike, cols: number, rows: number, contrast: number): Sample {
  const n = cols * rows;
  const out: Sample = {
    cols,
    rows,
    inside: new Uint8Array(n),
    lum: new Float32Array(n),
    rgb: new Float32Array(n * 3),
  };
  if (cols === 0 || rows === 0 || image.width === 0 || image.height === 0) return out;

  // Visual size of the grid, with cells half as wide as tall.
  const gridW = cols * 0.5;
  const gridH = rows;
  const imgAspect = image.width / image.height;
  const fitW = Math.min(gridW, gridH * imgAspect);
  const fitH = fitW / imgAspect;
  const left = (gridW - fitW) / 2;
  const top = (gridH - fitH) / 2;

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const vx = (x + 0.5) * 0.5;
      const vy = y + 0.5;
      const u = (vx - left) / fitW;
      const v = (vy - top) / fitH;
      if (u < 0 || v < 0 || u > 1 || v > 1) continue;
      const i = y * cols + x;
      out.inside[i] = 1;

      // Average a 3×3 set of points spread across the cell's area in the image.
      let r = 0;
      let g = 0;
      let b = 0;
      let count = 0;
      // One cell spans 0.5 / fitW of the picture's width and 1 / fitH of its height.
      const cellU = 0.5 / fitW;
      const cellV = 1 / fitH;
      for (let sy = -1; sy <= 1; sy++) {
        for (let sx = -1; sx <= 1; sx++) {
          const px = Math.min(image.width - 1, Math.max(0, Math.floor((u + sx * cellU * 0.3) * image.width)));
          const py = Math.min(image.height - 1, Math.max(0, Math.floor((v + sy * cellV * 0.3) * image.height)));
          const k = (py * image.width + px) * 4;
          r += image.data[k] ?? 0;
          g += image.data[k + 1] ?? 0;
          b += image.data[k + 2] ?? 0;
          count++;
        }
      }
      r /= count * 255;
      g /= count * 255;
      b /= count * 255;
      out.rgb[i * 3] = r;
      out.rgb[i * 3 + 1] = g;
      out.rgb[i * 3 + 2] = b;
      out.lum[i] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    }
  }

  // Auto-levels: stretch the picture's own darkest and brightest areas to the full range,
  // so a dark cover still shows its detail. Then apply the contrast setting.
  let lo = 1;
  let hi = 0;
  for (let i = 0; i < n; i++) {
    if (!out.inside[i]) continue;
    lo = Math.min(lo, out.lum[i]!);
    hi = Math.max(hi, out.lum[i]!);
  }
  // A nearly flat picture has nothing to stretch, so it's left alone.
  const flat = hi - lo <= 0.02;
  for (let i = 0; i < n; i++) {
    if (!out.inside[i]) continue;
    const stretched = flat ? out.lum[i]! : (out.lum[i]! - lo) / (hi - lo);
    out.lum[i] = clamp01((stretched - 0.5) * contrast + 0.5);
  }
  return out;
}

/**
 * A photo as an ASCII layer. The image is sampled once per grid size, then
 * drawn each frame with a slow noise shimmer, so it looks alive without
 * changing its shape.
 */
export function photo(image: ImageLike, options: PhotoOptions = {}): Element {
  const contrast = options.contrast ?? 1;
  const alive = options.alive ?? 0.4;
  const colorMix = options.colorMix ?? 1;
  const tint: RGB = typeof options.tint === 'string' ? hex(options.tint) : (options.tint ?? hex('#ffffff'));
  const depth = options.depth ?? 0.5;

  let cache: Sample | null = null;
  let cacheVersion: number | undefined;

  return (grid: CharGrid, tick: Tick): void => {
    // Resample when the grid size changes, or when a live source has a new frame.
    const stale =
      !cache ||
      cache.cols !== grid.cols ||
      cache.rows !== grid.rows ||
      (image.version !== undefined && image.version !== cacheVersion);
    let s = cache;
    if (stale || !s) {
      s = sample(image, grid.cols, grid.rows, contrast);
      cache = s;
      cacheVersion = image.version;
    }
    const t = tick.time;
    // Loud passages make the picture shimmer more and glow brighter.
    const level = tick.level ?? 0;
    for (let y = 0; y < s.rows; y++) {
      for (let x = 0; x < s.cols; x++) {
        const i = y * s.cols + x;
        if (!s.inside[i]) continue;

        const wobble = noise3(x * 0.25, y * 0.25, t * 0.7) * 2 - 1;
        const l = clamp01(s.lum[i]! * (1 + (alive * (1 + level)) * 0.25 * wobble));
        const photoColor: RGB = { r: s.rgb[i * 3]!, g: s.rgb[i * 3 + 1]!, b: s.rgb[i * 3 + 2]! };
        const color = mix(tint, photoColor, colorMix);
        grid.set(x, y, rampChar(RAMP, l), color, (0.15 + 0.85 * l) * (1 + 0.6 * level), depth);
      }
    }
  };
}
