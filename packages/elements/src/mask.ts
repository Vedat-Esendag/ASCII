import type { ImageLike } from './registry';
import { blur } from './picture/tone';
import { clamp01, smoothstep } from './util';
import type { Window } from './picture/resample';

/** Masks are stored at this size, stretched over the picture. */
export const MASK_SIZE = 256;

/**
 * Where a layer shows. It's drawn over the picture, not the artboard, so a
 * selected sky stays on the sky when the crop, the shape or the number of
 * characters changes.
 */
export interface Mask {
  /** 0 = hidden, 255 = shown. Treat as read-only: make a copy to change it. */
  data: Uint8Array;
  /** Softness of the edge, 0..1. */
  feather: number;
  invert: boolean;
}

export const emptyMask = (): Mask => ({ data: new Uint8Array(MASK_SIZE * MASK_SIZE), feather: 0.08, invert: false });

/** A shape to add to a mask, or take away. Coordinates are 0..1 of the picture. */
export type Shape =
  | { kind: 'rectangle'; x0: number; y0: number; x1: number; y1: number }
  | { kind: 'ellipse'; x0: number; y0: number; x1: number; y1: number }
  /** `radius` is a share of the picture's height. `aspect` is the picture's width / height, so the brush is round. */
  | { kind: 'stroke'; x0: number; y0: number; x1: number; y1: number; radius: number; aspect: number };

/** Draws a shape into mask data, in place. */
export function drawShape(data: Uint8Array, shape: Shape, add: boolean): void {
  const n = MASK_SIZE;
  const [left, right] = [Math.min(shape.x0, shape.x1), Math.max(shape.x0, shape.x1)];
  const [top, bottom] = [Math.min(shape.y0, shape.y1), Math.max(shape.y0, shape.y1)];
  const padX = shape.kind === 'stroke' ? shape.radius / shape.aspect : 0;
  const padY = shape.kind === 'stroke' ? shape.radius : 0;
  const from = (v: number): number => Math.max(0, Math.floor(v * n) - 1);
  const to = (v: number): number => Math.min(n - 1, Math.ceil(v * n) + 1);
  for (let y = from(top - padY); y <= to(bottom + padY); y++) {
    for (let x = from(left - padX); x <= to(right + padX); x++) {
      const u = (x + 0.5) / n;
      const v = (y + 0.5) / n;
      let on: number;
      if (shape.kind === 'rectangle') on = u >= left && u <= right && v >= top && v <= bottom ? 1 : 0;
      else if (shape.kind === 'ellipse') {
        const rx = (right - left) / 2 || 1e-6;
        const ry = (bottom - top) / 2 || 1e-6;
        on = Math.hypot((u - left - rx) / rx, (v - top - ry) / ry) <= 1 ? 1 : 0;
      } else {
        // Distance to the line between the two points, measured in picture heights.
        const ax = shape.x0 * shape.aspect;
        const bx = (shape.x1 - shape.x0) * shape.aspect;
        const by = shape.y1 - shape.y0;
        const px = u * shape.aspect - ax;
        const py = v - shape.y0;
        const along = clamp01((px * bx + py * by) / (bx * bx + by * by || 1));
        const d = Math.hypot(px - bx * along, py - by * along) / shape.radius;
        on = 1 - smoothstep(0.85, 1.1, d);
      }
      const i = y * n + x;
      if (on <= 0) continue;
      data[i] = add ? Math.max(data[i]!, Math.round(on * 255)) : Math.min(data[i]!, Math.round((1 - on) * 255));
    }
  }
}

/**
 * Selects the area around a point that has a similar colour, the way a magic
 * wand does. `tolerance` 0..1: how different a colour may be.
 */
export function selectSimilar(image: ImageLike, u: number, v: number, tolerance: number): Uint8Array {
  const n = MASK_SIZE;
  const channels = [0, 1, 2].map((c) => {
    const small = new Float32Array(n * n);
    for (let y = 0; y < n; y++) {
      const py = Math.min(image.height - 1, Math.floor(((y + 0.5) / n) * image.height));
      for (let x = 0; x < n; x++) {
        const px = Math.min(image.width - 1, Math.floor(((x + 0.5) / n) * image.width));
        small[y * n + x] = image.data[(py * image.width + px) * 4 + c]! / 255;
      }
    }
    // Slightly softened, so grain and brush strokes don't stop the selection.
    return blur(small, n, n, 1);
  });
  const at = (i: number): [number, number, number] => [channels[0]![i]!, channels[1]![i]!, channels[2]![i]!];
  const gap = (a: number[], b: number[]): number =>
    Math.hypot((a[0]! - b[0]!) * 0.9, (a[1]! - b[1]!) * 1.2, (a[2]! - b[2]!) * 0.8);

  const out = new Uint8Array(n * n);
  const start = Math.min(n - 1, Math.floor(clamp01(v) * n)) * n + Math.min(n - 1, Math.floor(clamp01(u) * n));
  const seed = at(start);
  const far = 0.04 + tolerance * 0.75;
  const near = 0.02 + tolerance * 0.16;
  const queue = [start];
  out[start] = 255;
  while (queue.length > 0) {
    const i = queue.pop()!;
    const here = at(i);
    const x = i % n;
    for (const j of [x > 0 ? i - 1 : -1, x < n - 1 ? i + 1 : -1, i - n, i + n]) {
      if (j < 0 || j >= out.length || out[j]) continue;
      const next = at(j);
      if (gap(next, seed) > far || gap(next, here) > near) continue;
      out[j] = 255;
      queue.push(j);
    }
  }
  return closeGaps(out);
}

/** Fills pinholes and smooths the edge: every point takes the majority of its neighbourhood. */
function closeGaps(data: Uint8Array): Uint8Array {
  const soft = blur(Float32Array.from(data, (v) => v / 255), MASK_SIZE, MASK_SIZE, 2);
  return Uint8Array.from(soft, (v) => (v > 0.42 ? 255 : 0));
}

const softened = new WeakMap<Uint8Array, { feather: number; data: Float32Array }>();

function soften(mask: Mask): Float32Array {
  const known = softened.get(mask.data);
  if (known?.feather === mask.feather) return known.data;
  const plain = Float32Array.from(mask.data, (v) => v / 255);
  const radius = Math.round(mask.feather * 32);
  const data = radius > 0 ? blur(plain, MASK_SIZE, MASK_SIZE, radius) : plain;
  softened.set(mask.data, { feather: mask.feather, data });
  return data;
}

/** The mask as one strength per cell, 0..1. `view` is the part of the picture the grid shows. */
export function maskWeights(mask: Mask, cols: number, rows: number, view: Window): Float32Array {
  const n = MASK_SIZE;
  const data = soften(mask);
  const out = new Float32Array(cols * rows);
  for (let y = 0; y < rows; y++) {
    const v = clamp01(view.y + ((y + 0.5) / rows) * view.h) * n - 0.5;
    const y0 = Math.min(n - 1, Math.max(0, Math.floor(v)));
    const y1 = Math.min(n - 1, y0 + 1);
    const fy = clamp01(v - y0);
    for (let x = 0; x < cols; x++) {
      const u = clamp01(view.x + ((x + 0.5) / cols) * view.w) * n - 0.5;
      const x0 = Math.min(n - 1, Math.max(0, Math.floor(u)));
      const x1 = Math.min(n - 1, x0 + 1);
      const fx = clamp01(u - x0);
      const a = data[y0 * n + x0]! * (1 - fx) + data[y0 * n + x1]! * fx;
      const b = data[y1 * n + x0]! * (1 - fx) + data[y1 * n + x1]! * fx;
      const w = a * (1 - fy) + b * fy;
      out[y * cols + x] = mask.invert ? 1 - w : w;
    }
  }
  return out;
}

/** Packs mask data as text: runs of equal values, then base64. */
export function packMask(data: Uint8Array): string {
  const bytes: number[] = [];
  for (let i = 0; i < data.length; ) {
    const value = data[i]!;
    let run = 1;
    while (i + run < data.length && data[i + run] === value) run++;
    i += run;
    bytes.push(value);
    // The run length in groups of 7 bits, low first.
    for (; run > 127; run >>>= 7) bytes.push((run & 127) | 128);
    bytes.push(run);
  }
  let text = '';
  for (const b of bytes) text += String.fromCharCode(b);
  return btoa(text);
}

export function unpackMask(text: string): Uint8Array {
  const out = new Uint8Array(MASK_SIZE * MASK_SIZE);
  const bytes = atob(text);
  let at = 0;
  for (let i = 0; i < bytes.length; ) {
    const value = bytes.charCodeAt(i++);
    let run = 0;
    for (let bit = 0; ; bit += 7) {
      if (i >= bytes.length || bit > 21) throw new Error('Mask data is damaged');
      const b = bytes.charCodeAt(i++);
      run |= (b & 127) << bit;
      if (b < 128) break;
    }
    if (run === 0 || at + run > out.length) throw new Error('Mask data is damaged');
    out.fill(value, at, (at += run));
  }
  if (at !== out.length) throw new Error('Mask data is damaged');
  return out;
}
