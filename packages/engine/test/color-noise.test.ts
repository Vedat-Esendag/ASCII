import { describe, expect, it } from 'vitest';
import { hex, hsl, mix } from '../src/grid/color';
import { noise3 } from '../src/math/noise';

describe('color', () => {
  it('parses hex', () => {
    expect(hex('#ff0000')).toEqual({ r: 1, g: 0, b: 0 });
    expect(hex('0f0')).toEqual({ r: 0, g: 1, b: 0 });
    expect(() => hex('#zzz')).toThrow();
  });

  it('converts hsl', () => {
    const red = hsl(0, 1, 0.5);
    expect(red.r).toBeCloseTo(1);
    expect(red.g).toBeCloseTo(0);
    const blue = hsl(2 / 3 + 1, 1, 0.5); // hue wraps
    expect(blue.b).toBeCloseTo(1);
  });

  it('mixes', () => {
    expect(mix({ r: 0, g: 0, b: 0 }, { r: 1, g: 1, b: 1 }, 0.25)).toEqual({ r: 0.25, g: 0.25, b: 0.25 });
  });
});

describe('noise3', () => {
  it('is deterministic and in range', () => {
    for (let i = 0; i < 500; i++) {
      const v = noise3(i * 0.37, i * 0.11, i * 0.05);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
      expect(noise3(i * 0.37, i * 0.11, i * 0.05)).toBe(v);
    }
  });

  it('is smooth', () => {
    expect(Math.abs(noise3(1.5, 2.5, 0) - noise3(1.501, 2.5, 0))).toBeLessThan(0.01);
  });
});
