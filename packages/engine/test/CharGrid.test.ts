import { describe, expect, it } from 'vitest';
import { CharGrid, FAR } from '../src/grid/CharGrid';
import { hex } from '../src/grid/color';

const red = { r: 1, g: 0, b: 0 };
const blue = { r: 0, g: 0, b: 1 };

describe('CharGrid', () => {
  it('starts empty and far away', () => {
    const g = new CharGrid(3, 2);
    expect(g.get(0, 0)).toEqual({ char: ' ', color: { r: 0, g: 0, b: 0 }, brightness: 0, depth: FAR });
  });

  it('writes and reads back a cell', () => {
    const g = new CharGrid(4, 4);
    expect(g.set(1, 2, '#', red, 0.5, 0.25)).toBe(true);
    const cell = g.get(1, 2)!;
    expect(cell.char).toBe('#');
    expect(cell.color).toEqual(red);
    expect(cell.brightness).toBeCloseTo(0.5, 2);
    expect(cell.depth).toBeCloseTo(0.25);
  });

  it('packs data in the layout the shader expects', () => {
    const g = new CharGrid(2, 1);
    g.set(1, 0, 'x', red, 1, 0);
    const glyph = g.charset.indexOf('x');
    expect(Array.from(g.cells.slice(4, 8))).toEqual([glyph & 255, glyph >> 8, 255, 0]);
    expect(Array.from(g.colors.slice(4, 7))).toEqual([255, 0, 0]);
  });

  it('keeps the nearest write', () => {
    const g = new CharGrid(1, 1);
    g.set(0, 0, 'a', red, 1, 0.2);
    expect(g.set(0, 0, 'b', blue, 1, 0.8)).toBe(false);
    expect(g.get(0, 0)!.char).toBe('a');
    expect(g.set(0, 0, 'c', blue, 1, 0.2)).toBe(true);
    expect(g.get(0, 0)!.char).toBe('c');
  });

  it('ignores writes outside the grid and floors coordinates', () => {
    const g = new CharGrid(2, 2);
    expect(g.set(-1, 0, 'a', red)).toBe(false);
    expect(g.set(2, 0, 'a', red)).toBe(false);
    expect(g.set(1.9, 1.2, 'a', red)).toBe(true);
    expect(g.get(1, 1)!.char).toBe('a');
    expect(g.get(5, 5)).toBeUndefined();
  });

  it('clamps color and brightness', () => {
    const g = new CharGrid(1, 1);
    g.set(0, 0, 'a', { r: 2, g: -1, b: 0.5 }, 3);
    const c = g.get(0, 0)!;
    expect(c.color.r).toBe(1);
    expect(c.color.g).toBe(0);
    expect(c.brightness).toBe(1);
  });

  it('writes text and skips spaces', () => {
    const g = new CharGrid(5, 1);
    g.set(1, 0, 'z', red, 1, 0.5);
    g.text(0, 0, 'a c', hex('#fff'), 1, 0.9);
    expect([0, 1, 2].map((x) => g.get(x, 0)!.char).join('')).toBe('azc');
  });

  it('clears back to empty', () => {
    const g = new CharGrid(2, 2);
    g.set(0, 0, 'a', red);
    g.clear();
    expect(g.get(0, 0)!.char).toBe(' ');
    expect(g.get(0, 0)!.depth).toBe(FAR);
  });

  it('rejects invalid sizes', () => {
    expect(() => new CharGrid(-1, 2)).toThrow(RangeError);
    expect(() => new CharGrid(1.5, 2)).toThrow(RangeError);
  });
});
