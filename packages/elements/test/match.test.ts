import { describe, expect, it } from 'vitest';
import { ZONES } from '@ascii-scene-studio/engine';
import { Matcher } from '../src/picture/match';
import { ALL_DRAWN, drawn } from './helpers';

const shapes = drawn(ALL_DRAWN, [0]);

/** Fifteen tones, written as five rows of three. */
const cell = (rows: string, light = 1): [Float32Array, number] => {
  const zones = Float32Array.from([...rows.replaceAll(' ', '')].map((c) => (c === '#' ? light : 0)));
  return [zones, zones.reduce((a, b) => a + b, 0) / ZONES];
};
const flat = (tone: number): [Float32Array, number] => [new Float32Array(ZONES).fill(tone), tone];

describe('Matcher', () => {
  it('finds every character from its own shape', () => {
    const matcher = new Matcher(shapes, 1);
    shapes.chars.forEach((ch, g) => {
      const zones = shapes.ink.slice(g * ZONES, (g + 1) * ZONES);
      expect(shapes.chars[matcher.find(zones, shapes.mean[g]!)]).toBe(ch);
    });
  });

  it('follows the direction of an edge, and does not mirror it', () => {
    const matcher = new Matcher(shapes, 1);
    expect(shapes.chars[matcher.find(...cell('..# ..# .## .#. ##.', 0.8))]).toBe('/');
    expect(shapes.chars[matcher.find(...cell('#.. #.. ##. .#. .##', 0.8))]).toBe('\\');
    expect(shapes.chars[matcher.find(...cell('... ... ... ##. ###', 0.6))]).toBe('_');
  });

  it('gives lighter areas more ink', () => {
    const matcher = new Matcher(shapes, 1);
    const ink = [0, 0.1, 0.2, 0.35, 0.7, 1].map((t) => shapes.mean[matcher.find(...flat(t))]!);
    expect(ink[0]).toBe(0);
    expect(ink[5]).toBe(1);
    expect(ink.every((v, i) => i === 0 || v >= ink[i - 1]!)).toBe(true);
  });

  it('looks at the amount of ink only, when it should not follow shapes', () => {
    const matcher = new Matcher(shapes, 0);
    const [zones, mean] = cell('..# ..# .#. #.. #..');
    const mirrored = cell('#.. #.. .#. ..# ..#');
    expect(matcher.find(zones, mean)).toBe(matcher.find(...mirrored));
  });

  it('keeps to one choice per place, and varies between places', () => {
    const matcher = new Matcher(shapes, 0);
    const pickAt = (place: number): number => {
      matcher.find(...flat(0.33));
      return matcher.pick(place, 0.05);
    };
    const picks = Array.from({ length: 60 }, (_, i) => pickAt(i));
    expect(picks).toEqual(Array.from({ length: 60 }, (_, i) => pickAt(i)));
    expect(new Set(picks).size).toBeGreaterThan(1);
    matcher.find(...flat(0.33));
    expect(matcher.regret(matcher.pick(7, 0), 0.33)).toBeCloseTo(0, 6);
  });

  it('knows how much worse another character fits', () => {
    const matcher = new Matcher(shapes, 1);
    const best = matcher.find(...flat(1));
    expect(matcher.regret(best, 1)).toBeCloseTo(0, 6);
    expect(matcher.regret(0, 1)).toBeGreaterThan(1);
  });
});
