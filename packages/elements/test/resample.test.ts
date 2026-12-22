import { describe, expect, it } from 'vitest';
import { CELL_ASPECT, CELL_W } from '@ascii-scene-studio/engine';
import { DEFAULT_FRAME, boardAspect, sampleZones, windowFor, type Frame } from '../src/picture/resample';
import type { ImageLike } from '../src/registry';

const frame = (over: Partial<Frame>): Frame => ({ ...DEFAULT_FRAME, ...over });

function picture(w: number, h: number, value: (x: number) => number): ImageLike {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const v = value(x);
      data.set([v, v, v, 255], (y * w + x) * 4);
    }
  }
  return { width: w, height: h, data };
}

describe('resample', () => {
  it('gives the aspect of a grid on screen from its columns and rows', () => {
    expect(boardAspect(80, 30)).toBeCloseTo((80 * CELL_ASPECT) / 30);
    expect(boardAspect(40, 15)).toBeCloseTo(boardAspect(80, 30));
  });

  it('shows the whole square picture by default and crops a wide picture on the sides', () => {
    expect(windowFor(DEFAULT_FRAME, 1, 1)).toEqual({ x: 0, y: 0, w: 1, h: 1 });
    const cover = windowFor(DEFAULT_FRAME, 2, 1);
    expect(cover.w).toBeCloseTo(0.5);
    expect(cover.h).toBeCloseTo(1);
    expect(cover.x).toBeCloseTo(0.25);
    const contain = windowFor(frame({ fit: 'contain' }), 2, 1);
    expect(contain.x).toBeLessThanOrEqual(0);
    expect(contain.x + contain.w).toBeGreaterThanOrEqual(1);
    expect(contain.y).toBeLessThanOrEqual(0);
    expect(contain.y + contain.h).toBeGreaterThanOrEqual(1);
  });

  it('zooms in around the centre', () => {
    const w = windowFor(frame({ zoom: 2 }), 1, 1);
    expect(w.w).toBeCloseTo(0.5);
    expect(w.h).toBeCloseTo(0.5);
    expect(w.x).toBeCloseTo(0.25);
    expect(w.y).toBeCloseTo(0.25);
  });

  it('moves the view with the frame, and never past the edge of the picture', () => {
    expect(windowFor(frame({ zoom: 2, x: 0.2 }), 1, 1).x).toBeCloseTo(0.45);
    const far = windowFor(frame({ zoom: 2, x: 10, y: -10 }), 1, 1);
    expect(far.x + far.w).toBeCloseTo(1);
    expect(far.y).toBeCloseTo(0);
  });

  it('keeps a flat picture flat when sampled', () => {
    const z = sampleZones(picture(40, 40, () => 128), 8, 4, DEFAULT_FRAME);
    for (let i = 0; i < z.width * z.height; i++) {
      expect(z.alpha[i]!).toBeCloseTo(1, 3);
      expect(z.rgb[i * 3]!).toBeCloseTo(128 / 255, 2);
    }
  });

  it('keeps a dark left side dark, a light right side light, and the average brightness', () => {
    const z = sampleZones(picture(40, 40, (x) => (x < 20 ? 0 : 255)), 8, 4, DEFAULT_FRAME);
    const mid = Math.floor(z.height / 2) * z.width;
    expect(z.rgb[mid * 3]!).toBeLessThan(0.1);
    expect(z.rgb[(mid + z.width - 1) * 3]!).toBeGreaterThan(0.9);
    let sum = 0;
    for (let i = 0; i < z.width * z.height; i++) sum += z.rgb[i * 3]!;
    expect(sum / (z.width * z.height)).toBeCloseTo(0.5, 1);
    expect(z.width).toBe(8 * CELL_W);
  });
});
