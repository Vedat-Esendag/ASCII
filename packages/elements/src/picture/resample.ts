import { CELL_ASPECT, CELL_H, CELL_W } from '@ascii-scene-studio/engine';
import type { ImageLike } from '../registry';

/** How a picture sits in the artboard. */
export interface Frame {
  /** `cover` fills the artboard and crops. `contain` shows the whole picture. */
  fit: 'cover' | 'contain';
  /** 1 = as fitted. Larger is closer. */
  zoom: number;
  /** Shift of the centre, as a share of the picture's size. */
  x: number;
  y: number;
}

export const DEFAULT_FRAME: Frame = { fit: 'cover', zoom: 1, x: 0, y: 0 };

/** The part of the picture the artboard shows, in picture coordinates 0..1. It can reach past the edges. */
export interface Window {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function windowFor(frame: Frame, imageAspect: number, boardAspect: number): Window {
  const r = boardAspect / imageAspect;
  const wide = frame.fit === 'cover' ? r > 1 : r < 1;
  const w = (wide ? 1 : r) / frame.zoom;
  const h = (wide ? 1 / r : 1) / frame.zoom;
  // The view stops at the picture's edge, so panning never opens a gap.
  const place = (size: number, shift: number): number => {
    const room = Math.abs(1 - size) / 2;
    return 0.5 + Math.min(room, Math.max(-room, shift)) - size / 2;
  };
  return { x: place(w, frame.x), y: place(h, frame.y), w, h };
}

/** Width / height of a grid on screen. */
export const boardAspect = (cols: number, rows: number): number => (cols * CELL_ASPECT) / rows;

/**
 * A picture sampled for a grid: 3 × 5 square zones per cell. Everything the
 * converter does afterwards works on this, whatever size the picture was.
 */
export interface Zones {
  cols: number;
  rows: number;
  /** Zones across and down: 3 × cols, 5 × rows. */
  width: number;
  height: number;
  /** RGB per zone, 0..1. */
  rgb: Float32Array;
  /** How much of each zone the picture covers, 0..1. 0 outside it or where it's transparent. */
  alpha: Float32Array;
}

interface Axis {
  first: Int32Array;
  taps: number;
  weights: Float32Array;
  inside: Uint8Array;
}

/** Filter weights that take `count` samples from `span` of a line of `size` pixels, averaging what each one covers. */
function axis(size: number, start: number, span: number, count: number): Axis {
  const scale = (span * size) / count;
  const reach = Math.max(1, scale);
  const taps = Math.ceil(reach * 2) + 1;
  const first = new Int32Array(count);
  const weights = new Float32Array(count * taps);
  const inside = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    const center = start * size + (i + 0.5) * scale;
    inside[i] = center >= 0 && center < size ? 1 : 0;
    const from = Math.min(size - 1, Math.max(0, Math.floor(center - reach)));
    first[i] = from;
    let sum = 0;
    for (let t = 0; t < taps; t++) {
      const px = from + t;
      const w = px >= size ? 0 : Math.max(0, 1 - Math.abs(px + 0.5 - center) / reach);
      weights[i * taps + t] = w;
      sum += w;
    }
    if (sum === 0) weights[i * taps] = 1;
    else for (let t = 0; t < taps; t++) weights[i * taps + t]! /= sum;
  }
  return { first, taps, weights, inside };
}

/** Samples the visible part of a picture into zones. Averages everything each zone covers, so nothing is skipped. */
export function sampleZones(image: ImageLike, cols: number, rows: number, frame: Frame): Zones {
  const width = cols * CELL_W;
  const height = rows * CELL_H;
  const out: Zones = {
    cols,
    rows,
    width,
    height,
    rgb: new Float32Array(width * height * 3),
    alpha: new Float32Array(width * height),
  };
  const { data } = image;
  if (width === 0 || height === 0 || image.width === 0 || image.height === 0) return out;

  const view = windowFor(frame, image.width / image.height, boardAspect(cols, rows));
  const ax = axis(image.width, view.x, view.w, width);
  const ay = axis(image.height, view.y, view.h, height);

  // Across first, only for the source rows that are needed.
  const top = Math.min(...minMax(ay.first));
  const bottom = Math.min(image.height, Math.max(...minMax(ay.first)) + ay.taps);
  const lines = bottom - top;
  const mid = new Float32Array(width * lines * 4);
  for (let y = 0; y < lines; y++) {
    const line = (y + top) * image.width;
    for (let x = 0; x < width; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      const from = ax.first[x]!;
      const w0 = x * ax.taps;
      for (let t = 0; t < ax.taps; t++) {
        const w = ax.weights[w0 + t]!;
        if (w === 0) continue;
        const k = (line + from + t) * 4;
        const wa = w * data[k + 3]!;
        r += data[k]! * wa;
        g += data[k + 1]! * wa;
        b += data[k + 2]! * wa;
        a += wa;
      }
      const o = (y * width + x) * 4;
      mid[o] = r;
      mid[o + 1] = g;
      mid[o + 2] = b;
      mid[o + 3] = a;
    }
  }

  for (let y = 0; y < height; y++) {
    if (!ay.inside[y]) continue;
    const from = ay.first[y]! - top;
    const w0 = y * ay.taps;
    for (let x = 0; x < width; x++) {
      if (!ax.inside[x]) continue;
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let t = 0; t < ay.taps; t++) {
        const w = ay.weights[w0 + t]!;
        if (w === 0) continue;
        const k = ((from + t) * width + x) * 4;
        r += mid[k]! * w;
        g += mid[k + 1]! * w;
        b += mid[k + 2]! * w;
        a += mid[k + 3]! * w;
      }
      const i = y * width + x;
      out.alpha[i] = a / 255;
      if (a <= 0) continue;
      out.rgb[i * 3] = r / (a * 255);
      out.rgb[i * 3 + 1] = g / (a * 255);
      out.rgb[i * 3 + 2] = b / (a * 255);
    }
  }
  return out;
}

function minMax(list: Int32Array): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of list) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return [lo, hi];
}

interface Kept {
  key: string;
  version: number | undefined;
  zones: Zones;
}

const kept = new WeakMap<ImageLike, Kept[]>();

/** Like {@link sampleZones}, but keeps the last few results per picture, so moving a slider doesn't sample again. */
export function zonesOf(image: ImageLike, cols: number, rows: number, frame: Frame): Zones {
  const key = [cols, rows, frame.fit, frame.zoom, frame.x, frame.y].join();
  const list = kept.get(image) ?? [];
  const hit = list.findIndex((k) => k.key === key && k.version === image.version);
  if (hit >= 0) return list[hit]!.zones;
  const zones = sampleZones(image, cols, rows, frame);
  kept.set(image, [{ key, version: image.version, zones }, ...list.filter((k) => k.version === image.version)].slice(0, 4));
  return zones;
}
