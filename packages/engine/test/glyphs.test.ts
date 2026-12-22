import { describe, expect, it } from 'vitest';
import { CELL_H, CELL_W } from '../src/grid/cell';
import { BRAILLE, BRAILLE_BITS, QUADRANTS, ZONES, flatShapes, toShapes } from '../src/render/glyphs';

const full = (v: number) => new Float32Array(ZONES).fill(v);

describe('glyph shapes', () => {
  it('has 15 zones per cell', () => {
    expect(ZONES).toBe(CELL_W * CELL_H);
  });

  it('orders flat shapes from light to heavy, starting with a space', () => {
    const shapes = flatShapes(' .:#');
    expect(shapes.chars.join('')).toBe(' .:#');
    expect(shapes.chars[0]).toBe(' ');
    expect(Array.from(shapes.mean)).toEqual([0, 1 / 3, 2 / 3, 1].map((m) => expect.closeTo(m, 5)));
  });

  it('adds a space when none is given, and keeps one space only', () => {
    expect(flatShapes('ab').chars).toEqual([' ', 'a', 'b']);
    expect(flatShapes(' a ').chars).toEqual([' ', 'a']);
  });

  it('gives each character one ink value per zone, scaled so the heaviest averages 1', () => {
    const shapes = toShapes([
      { ch: 'o', weight: 0, ink: full(0.5) },
      { ch: '#', weight: 0, ink: full(2) },
    ]);
    expect(shapes.chars).toEqual([' ', 'o', '#']);
    expect(shapes.mean[2]).toBe(1);
    expect(shapes.mean[1]).toBeCloseTo(0.25, 5);
    expect(shapes.ink.length).toBe(3 * ZONES);
    expect(shapes.ink[2 * ZONES + 7]).toBe(1);
  });

  it('keeps the same character at different weights as separate entries', () => {
    const shapes = toShapes([
      { ch: 'a', weight: 300, ink: full(0.2) },
      { ch: 'a', weight: 800, ink: full(0.8) },
      { ch: 'a', weight: 800, ink: full(0.8) },
    ]);
    expect(shapes.chars).toEqual([' ', 'a', 'a']);
    expect(shapes.weights).toEqual([0, 300, 800]);
  });

  it('lets an all-empty set of characters stay at zero ink', () => {
    const shapes = toShapes([{ ch: 'x', weight: 0, ink: full(0) }]);
    expect(Array.from(shapes.mean)).toEqual([0, 0]);
  });
});

describe('block and braille tables', () => {
  it('maps each quadrant bit pattern to the right block character', () => {
    expect(QUADRANTS.length).toBe(16);
    expect(QUADRANTS[0]).toBe(' ');
    expect(QUADRANTS[15]).toBe('█');
    expect(QUADRANTS[1]).toBe('▘');
    expect(QUADRANTS[8]).toBe('▗');
    expect(QUADRANTS[5]).toBe('▌');
    expect(QUADRANTS[10]).toBe('▐');
    expect(new Set(QUADRANTS).size).toBe(16);
  });

  it('has one bit per braille dot, covering all eight', () => {
    expect(BRAILLE_BITS.length).toBe(8);
    expect(new Set(BRAILLE_BITS).size).toBe(8);
    expect(BRAILLE_BITS.reduce((a, b) => a | b, 0)).toBe(0xff);
  });

  it('starts braille at U+2800 and has all 256 patterns after it', () => {
    expect(BRAILLE).toBe(0x2800);
    expect(String.fromCodePoint(BRAILLE)).toBe('\u2800');
    expect(String.fromCodePoint(BRAILLE + 0xff)).toBe('\u28ff');
  });
});
