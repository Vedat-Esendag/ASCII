import { clamp01, smoothstep } from '../util';
import type { Zones } from './resample';

export interface ToneOptions {
  /** Stretch the picture's own darkest and brightest areas to the full range, 0..1. */
  levels: number;
  /** -1..1. Bends the middle tones and leaves black and white alone. */
  brightness: number;
  /** 1 = unchanged. */
  contrast: number;
  /** Local contrast, 0..1: brings out texture and small shapes. */
  detail: number;
  /** 0 = the picture, 1 = only its outlines. */
  edges: number;
  /** Outlines take the dark side of an edge instead of the bright side. */
  darkLines: boolean;
}

/** How to stretch a picture's tones to the full range. */
export interface Levels {
  /** The darkest and brightest tones that matter, ignoring the last 1 % at each end. */
  lo: number;
  hi: number;
  /** Power that lifts the middle tones after stretching, so a sunlit beach doesn't turn into dusk. 1 = none. */
  bend: number;
}

export const NO_LEVELS: Levels = { lo: 0, hi: 1, bend: 1 };

export const luma = (r: number, g: number, b: number): number => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/**
 * How bright a colour counts as when the ink keeps that colour. A pure red is
 * dark in grey, but a full cell of red ink is just what shows it. So strong
 * colours count for more than their grey value: half that, half the ink they
 * need. On paper the same goes for how dark they are.
 */
export const colorTone = (r: number, g: number, b: number, paper: boolean): number =>
  (luma(r, g, b) + (paper ? Math.min(r, g, b) : Math.max(r, g, b))) / 2;

/** One tone per zone, 0..1. */
export function brightnessOf(z: Zones, tone: (r: number, g: number, b: number) => number = luma): Float32Array {
  const out = new Float32Array(z.width * z.height);
  for (let i = 0; i < out.length; i++) out[i] = tone(z.rgb[i * 3]!, z.rgb[i * 3 + 1]!, z.rgb[i * 3 + 2]!);
  return out;
}

export function findLevels(lum: Float32Array, alpha: Float32Array): Levels {
  const bins = new Uint32Array(256);
  let count = 0;
  let sum = 0;
  for (let i = 0; i < lum.length; i++) {
    if (alpha[i]! < 0.5) continue;
    bins[Math.min(255, Math.floor(lum[i]! * 256))]!++;
    sum += lum[i]!;
    count++;
  }
  if (count === 0) return NO_LEVELS;
  const at = (share: number): number => {
    let left = share * count;
    for (let i = 0; i < 256; i++) {
      left -= bins[i]!;
      if (left <= 0) return (i + 0.5) / 256;
    }
    return 1;
  };
  const lo = at(0.01);
  const hi = at(0.99);
  // A nearly flat picture has nothing to stretch, so it's left alone.
  if (hi - lo < 0.08) return NO_LEVELS;
  const mean = sum / count;
  const stretched = Math.min(0.98, Math.max(0.02, (mean - lo) / (hi - lo)));
  // Most of the light that stretching takes away comes back in the middle tones.
  const wanted = Math.min(0.98, Math.max(stretched, stretched + (mean - stretched) * 0.7));
  return { lo, hi, bend: Math.log(wanted) / Math.log(stretched) };
}

/** Blurs with a running average, twice, which is close to a Gaussian and costs the same at any radius. */
export function blur(src: Float32Array, width: number, height: number, radius: number): Float32Array {
  let a = src;
  for (let pass = 0; pass < 2; pass++) a = down(across(a, width, height, radius), width, height, radius);
  return a;
}

function across(src: Float32Array, width: number, height: number, r: number): Float32Array {
  const out = new Float32Array(src.length);
  const n = r * 2 + 1;
  for (let y = 0; y < height; y++) {
    const row = y * width;
    let sum = 0;
    for (let k = -r; k <= r; k++) sum += src[row + Math.min(width - 1, Math.max(0, k))]!;
    for (let x = 0; x < width; x++) {
      out[row + x] = sum / n;
      sum += src[row + Math.min(width - 1, x + r + 1)]! - src[row + Math.max(0, x - r)]!;
    }
  }
  return out;
}

function down(src: Float32Array, width: number, height: number, r: number): Float32Array {
  const out = new Float32Array(src.length);
  const n = r * 2 + 1;
  const sum = new Float32Array(width);
  for (let k = -r; k <= r; k++) {
    const row = Math.min(height - 1, Math.max(0, k)) * width;
    for (let x = 0; x < width; x++) sum[x]! += src[row + x]!;
  }
  for (let y = 0; y < height; y++) {
    const add = Math.min(height - 1, y + r + 1) * width;
    const drop = Math.max(0, y - r) * width;
    for (let x = 0; x < width; x++) {
      out[y * width + x] = sum[x]! / n;
      sum[x]! += src[add + x]! - src[drop + x]!;
    }
  }
  return out;
}

/** A small Gaussian, for outlines. */
function soften(src: Float32Array, width: number, height: number, sigma: number): Float32Array {
  const r = Math.ceil(sigma * 2.5);
  const k = Array.from({ length: r + 1 }, (_, i) => Math.exp(-(i * i) / (2 * sigma * sigma)));
  const total = k.reduce((a, b, i) => a + (i === 0 ? b : 2 * b), 0);
  const mid = new Float32Array(src.length);
  const out = new Float32Array(src.length);
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      let v = src[row + x]! * k[0]!;
      for (let i = 1; i <= r; i++) v += k[i]! * (src[row + Math.max(0, x - i)]! + src[row + Math.min(width - 1, x + i)]!);
      mid[row + x] = v / total;
    }
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let v = mid[y * width + x]! * k[0]!;
      for (let i = 1; i <= r; i++) {
        v += k[i]! * (mid[Math.max(0, y - i) * width + x]! + mid[Math.min(height - 1, y + i) * width + x]!);
      }
      out[y * width + x] = v / total;
    }
  }
  return out;
}

/** Thin, clean lines where the picture changes: the difference between two blurs, on one side of each edge. */
export function outlines(lum: Float32Array, width: number, height: number, darkSide: boolean): Float32Array {
  const near = soften(lum, width, height, 0.8);
  const far = soften(lum, width, height, 2);
  const out = new Float32Array(lum.length);
  const sign = darkSide ? -1 : 1;
  const bins = new Uint32Array(512);
  for (let i = 0; i < out.length; i++) {
    const d = Math.max(0, sign * (near[i]! - far[i]!));
    out[i] = d;
    bins[Math.min(511, Math.floor(d * 1024))]!++;
  }
  // Scale to the picture's own strongest lines, so soft photos draw as well as hard ones.
  let left = out.length * 0.02;
  let peak = 511;
  while (peak > 0 && (left -= bins[peak]!) > 0) peak--;
  const top = Math.max(0.02, peak / 1024);
  for (let i = 0; i < out.length; i++) out[i] = smoothstep(0.22, 0.85, out[i]! / top);
  return out;
}

/** Applies every tone control. Returns the brightness of each zone, 0..1. */
export function applyTone(lum: Float32Array, z: Zones, levels: Levels, o: ToneOptions): Float32Array {
  const out = new Float32Array(lum.length);
  const lo = levels.lo * o.levels;
  const span = 1 - (1 - levels.hi) * o.levels - lo;
  const gamma = 2 ** (-o.brightness * 1.6) * (1 + (levels.bend - 1) * o.levels);
  for (let i = 0; i < out.length; i++) {
    const v = clamp01((lum[i]! - lo) / span);
    out[i] = clamp01((v ** gamma - 0.5) * o.contrast + 0.5);
  }
  if (o.detail > 0) {
    const soft = blur(out, z.width, z.height, Math.max(3, Math.round(z.height / 28)));
    const k = o.detail * 1.6;
    for (let i = 0; i < out.length; i++) out[i] = clamp01(out[i]! + (out[i]! - soft[i]!) * k);
  }
  if (o.edges > 0) {
    const lines = outlines(out, z.width, z.height, o.darkLines);
    // In "dark lines" pictures the ground is light, so a line pulls the tone down instead of up.
    for (let i = 0; i < out.length; i++) {
      const line = o.darkLines ? 1 - lines[i]! : lines[i]!;
      out[i] = out[i]! * (1 - o.edges) + line * o.edges;
    }
  }
  return out;
}
