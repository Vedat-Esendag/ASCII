import { describe, expect, it } from 'vitest';
import { NO_LEVELS, applyTone, blur, brightnessOf, colorTone, findLevels, luma, outlines, type ToneOptions } from '../src/picture/tone';
import type { Zones } from '../src/picture/resample';

const plain: ToneOptions = { levels: 1, brightness: 0, contrast: 1, detail: 0, edges: 0, darkLines: false };

/** A strip of zones, one row high, with the given brightness per zone. */
function strip(lum: number[]): { lum: Float32Array; zones: Zones } {
  const n = lum.length;
  const rgb = new Float32Array(n * 3);
  lum.forEach((v, i) => rgb.set([v, v, v], i * 3));
  const zones: Zones = { cols: 1, rows: 1, width: n, height: 1, rgb, alpha: new Float32Array(n).fill(1) };
  return { lum: Float32Array.from(lum), zones };
}

const ramp = (from: number, to: number, n: number): number[] => Array.from({ length: n }, (_, i) => from + ((to - from) * i) / (n - 1));

describe('tone', () => {
  it('weighs red, green and blue like brightness', () => {
    expect(luma(1, 1, 1)).toBeCloseTo(1, 3);
    expect(luma(0, 1, 0)).toBeGreaterThan(luma(0, 0, 1));
    const z = strip([0, 0]).zones;
    z.rgb.set([1, 0, 0], 0);
    expect(brightnessOf(z)[0]).toBeCloseTo(0.2126, 3);
  });

  it('finds the darkest and brightest tones, ignoring a few stray outliers', () => {
    const lum = Float32Array.from([...Array(1000)].map((_, i) => 0.2 + (0.4 * i) / 999).concat([0, 0, 0, 0, 0]));
    const alpha = new Float32Array(lum.length).fill(1);
    const levels = findLevels(lum, alpha);
    expect(levels.lo).toBeGreaterThan(0.18);
    expect(levels.lo).toBeLessThan(0.22);
    expect(levels.hi).toBeGreaterThan(0.58);
    expect(levels.hi).toBeLessThan(0.62);
    expect(findLevels(new Float32Array(50).fill(0.5), new Float32Array(50).fill(1))).toEqual(NO_LEVELS);
  });

  it('stretches a dull picture to the full range when auto levels are on, and not when off', () => {
    const { lum, zones } = strip(ramp(0.4, 0.6, 200));
    const levels = findLevels(lum, new Float32Array(lum.length).fill(1));
    const stretched = applyTone(lum, zones, levels, plain);
    expect(Math.min(...stretched)).toBeLessThan(0.02);
    expect(Math.max(...stretched)).toBeGreaterThan(0.98);

    const kept = applyTone(lum, zones, levels, { ...plain, levels: 0 });
    expect(Math.min(...kept)).toBeCloseTo(0.4, 2);
    expect(Math.max(...kept)).toBeCloseTo(0.6, 2);
  });

  it('keeps a sunlit picture bright when it stretches the tones', () => {
    const { lum, zones } = strip([...ramp(0.3, 0.5, 40), ...ramp(0.6, 1, 160)]);
    const levels = findLevels(lum, new Float32Array(lum.length).fill(1));
    const mean = (v: Float32Array): number => v.reduce((a, b) => a + b, 0) / v.length;
    const out = applyTone(lum, zones, levels, plain);
    expect(Math.min(...out)).toBeLessThan(0.02);
    const dusk = mean(applyTone(lum, zones, { ...levels, bend: 1 }, plain));
    expect(dusk).toBeLessThan(mean(lum) - 0.08);
    expect(mean(out)).toBeGreaterThan((dusk + mean(lum)) / 2);
  });

  it('counts strong colours as brighter than their grey value, and as darker on paper', () => {
    expect(colorTone(0.5, 0.5, 0.5, false)).toBeCloseTo(0.5);
    expect(colorTone(0.5, 0.5, 0.5, true)).toBeCloseTo(0.5);
    expect(colorTone(1, 0, 0, false)).toBeGreaterThan(luma(1, 0, 0) + 0.3);
    expect(colorTone(1, 1, 0, true)).toBeLessThan(luma(1, 1, 0) - 0.3);
  });

  it('keeps a black or white picture black or white, with no noise or NaN', () => {
    const black = strip(new Array(30).fill(0));
    const blackOut = applyTone(black.lum, black.zones, NO_LEVELS, { ...plain, detail: 0.5, edges: 0.5 });
    expect(blackOut.every((v) => Number.isFinite(v) && v >= 0 && v <= 1)).toBe(true);
    expect(blackOut.every((v) => v === 0)).toBe(true);

    const white = strip(new Array(30).fill(1));
    const whiteOut = applyTone(white.lum, white.zones, NO_LEVELS, plain);
    expect(whiteOut.every((v) => v === 1)).toBe(true);
  });

  it('brightness lifts the middle tones and leaves black and white alone; contrast spreads tones from the middle', () => {
    const { lum, zones } = strip([0, 0.5, 1]);
    const lifted = applyTone(lum, zones, NO_LEVELS, { ...plain, levels: 0, brightness: 0.5 });
    expect(lifted[0]).toBeCloseTo(0);
    expect(lifted[1]!).toBeGreaterThan(0.5);
    expect(lifted[2]).toBeCloseTo(1);

    const { lum: dark, zones: dz } = strip([0.4, 0.6]);
    const punchy = applyTone(dark, dz, NO_LEVELS, { ...plain, levels: 0, contrast: 2 });
    expect(punchy[0]).toBeCloseTo(0.3, 3);
    expect(punchy[1]).toBeCloseTo(0.7, 3);
  });

  it('blurs a flat area into itself and an isolated point into its neighbourhood', () => {
    const flat = blur(new Float32Array(81).fill(0.3), 9, 9, 2);
    expect(Math.min(...flat)).toBeCloseTo(0.3, 4);
    expect(Math.max(...flat)).toBeCloseTo(0.3, 4);

    const dot = new Float32Array(81);
    dot[40] = 1;
    const out = blur(dot, 9, 9, 1);
    expect(out[40]!).toBeGreaterThan(out[41]!);
    expect(out[41]!).toBeGreaterThan(out[42]!);
    expect(out[42]!).toBeGreaterThan(0);
    expect(out[44]!).toBe(0);
  });

  it('draws outlines on the bright side of an edge, or the dark side when asked', () => {
    const step = Float32Array.from({ length: 16 }, (_, i) => (i < 8 ? 0 : 1));
    const bright = outlines(step, 16, 1, false);
    expect(bright[8]!).toBeGreaterThan(bright[7]!);
    expect(bright[0]).toBe(0);
    expect(bright[15]).toBe(0);

    const dark = outlines(step, 16, 1, true);
    expect(dark[7]!).toBeGreaterThan(dark[8]!);
    expect(dark[0]).toBe(0);
  });
});
