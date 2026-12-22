import { describe, expect, it } from 'vitest';
import { MASK_SIZE, drawShape, emptyMask, maskWeights, packMask, selectSimilar, unpackMask, type Mask, type Shape } from '../src/mask';
import type { ImageLike } from '../src/registry';
import type { Window } from '../src/picture/resample';

const N = MASK_SIZE;
const at = (data: Uint8Array, u: number, v: number): number => data[Math.floor(v * N) * N + Math.floor(u * N)]!;
const count = (data: Uint8Array): number => data.reduce((n, v) => n + (v > 127 ? 1 : 0), 0);
const filled = (value: number): Uint8Array => new Uint8Array(N * N).fill(value);
const same = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((v, i) => v === b[i]);
const whole: Window = { x: 0, y: 0, w: 1, h: 1 };

const shapes: { shape: Shape; inside: [number, number]; outside: [number, number] }[] = [
  { shape: { kind: 'rectangle', x0: 0.25, y0: 0.25, x1: 0.75, y1: 0.5 }, inside: [0.5, 0.375], outside: [0.1, 0.1] },
  { shape: { kind: 'ellipse', x0: 0.2, y0: 0.2, x1: 0.8, y1: 0.8 }, inside: [0.5, 0.5], outside: [0.22, 0.22] },
  {
    shape: { kind: 'stroke', x0: 0.1, y0: 0.5, x1: 0.9, y1: 0.5, radius: 0.05, aspect: 1 },
    inside: [0.5, 0.5],
    outside: [0.5, 0.2],
  },
];

describe('mask', () => {
  it('starts empty and shows nothing', () => {
    const m = emptyMask();
    expect(m.data.length).toBe(N * N);
    expect(count(m.data)).toBe(0);
    expect(m.invert).toBe(false);
  });

  it('each shape selects its inside and not its outside, and removing takes it away again', () => {
    for (const { shape, inside, outside } of shapes) {
      const data = new Uint8Array(N * N);
      drawShape(data, shape, true);
      expect(at(data, ...inside)).toBe(255);
      expect(at(data, ...outside)).toBe(0);

      const cut = filled(255);
      drawShape(cut, shape, false);
      expect(at(cut, ...inside)).toBe(0);
      expect(at(cut, ...outside)).toBe(255);
    }
  });

  it('packs and unpacks back to the same mask', () => {
    const drawn = filled(0);
    drawShape(drawn, shapes[1]!.shape, true);
    for (const data of [emptyMask().data, drawn, filled(255)]) {
      expect(same(unpackMask(packMask(data)), data)).toBe(true);
    }
    expect(packMask(filled(255)).length).toBeLessThan(40);
  });

  it('refuses damaged mask data', () => {
    const text = packMask(filled(255));
    expect(() => unpackMask(text.slice(0, -4))).toThrow();
  });

  it('gives a strength between 0 and 1 per cell, and 1 everywhere for a full mask', () => {
    const mask: Mask = { data: filled(255), feather: 0.08, invert: false };
    const w = maskWeights(mask, 30, 10, whole);
    expect(w.length).toBe(300);
    expect(Math.min(...w)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...w)).toBeLessThanOrEqual(1);
    expect(Math.min(...w)).toBeCloseTo(1, 4);
  });

  it('an empty mask gives 0 everywhere, and inverting it gives 1', () => {
    const empty: Mask = { data: filled(0), feather: 0.08, invert: false };
    expect(Math.max(...maskWeights(empty, 20, 8, whole))).toBeLessThan(1e-6);
    const inverted = maskWeights({ ...empty, invert: true }, 20, 8, whole);
    expect(Math.min(...inverted)).toBeCloseTo(1, 4);
    expect(Math.max(...maskWeights({ data: filled(255), feather: 0.08, invert: true }, 20, 8, whole))).toBeLessThan(1e-6);
  });

  it('reads only the part of the picture that the view shows', () => {
    const data = new Uint8Array(N * N);
    for (let i = 0; i < N * N; i++) data[i] = i % N < N / 2 ? 255 : 0;
    const mask: Mask = { data, feather: 0.08, invert: false };
    expect(Math.min(...maskWeights(mask, 10, 4, { x: 0, y: 0, w: 0.4, h: 1 }))).toBeGreaterThan(0.99);
    expect(Math.max(...maskWeights(mask, 10, 4, { x: 0.6, y: 0, w: 0.4, h: 1 }))).toBeLessThan(0.01);
  });

  it('selects the colour that was clicked and not the other one', () => {
    const w = 40;
    const data = new Uint8ClampedArray(w * w * 4);
    for (let i = 0; i < w * w; i++) {
      const left = i % w < w / 2;
      data.set(left ? [255, 0, 0, 255] : [0, 0, 255, 255], i * 4);
    }
    const image: ImageLike = { width: w, height: w, data };
    const red = selectSimilar(image, 0.2, 0.5, 0.3);
    expect(at(red, 0.2, 0.5)).toBe(255);
    expect(at(red, 0.8, 0.5)).toBe(0);
    const share = count(red) / (N * N);
    expect(share).toBeGreaterThan(0.4);
    expect(share).toBeLessThan(0.6);

    const blue = selectSimilar(image, 0.8, 0.5, 0.3);
    expect(at(blue, 0.8, 0.5)).toBe(255);
    expect(at(blue, 0.2, 0.5)).toBe(0);
  });
});
