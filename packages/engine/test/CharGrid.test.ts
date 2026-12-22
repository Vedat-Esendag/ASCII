import { describe, expect, it } from 'vitest';
import { CharGrid, FAR } from '../src/grid/CharGrid';
import { hex } from '../src/grid/color';

const same = (a: ArrayLike<number>, b: ArrayLike<number>): boolean =>
  a.length === b.length && Array.from(a).every((v, i) => v === b[i]);

const red = { r: 1, g: 0, b: 0 };
const blue = { r: 0, g: 0, b: 1 };

describe('CharGrid', () => {
  it('starts empty and far away', () => {
    const g = new CharGrid(3, 2);
    const black = { r: 0, g: 0, b: 0 };
    expect(g.get(0, 0)).toEqual({ char: ' ', color: black, brightness: 0, depth: FAR, fill: black, fillAlpha: 0 });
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

  it('knows which cells are inside', () => {
    const g = new CharGrid(3, 2);
    expect([g.inBounds(0, 0), g.inBounds(2, 1)]).toEqual([true, true]);
    expect([g.inBounds(3, 0), g.inBounds(0, 2), g.inBounds(-1, 0)]).toEqual([false, false, false]);
  });

  it('colours the cell behind its character', () => {
    const g = new CharGrid(2, 1);
    g.set(0, 0, 'a', red, 1, 0.5);
    g.fill(0, 0, blue, 0.5);
    const cell = g.get(0, 0)!;
    expect(cell.fill).toEqual(blue);
    expect(cell.fillAlpha).toBeCloseTo(0.5, 2);
    expect(cell.char).toBe('a');
    expect(g.get(1, 0)!.fillAlpha).toBe(0);
  });

  it('keeps a fill when a character is written on top, and clears it on clear()', () => {
    const g = new CharGrid(1, 1);
    g.fill(0, 0, red);
    expect(g.get(0, 0)!.fillAlpha).toBe(1);
    g.set(0, 0, 'a', blue);
    expect(g.get(0, 0)!.fill).toEqual(red);
    g.clear();
    expect(g.get(0, 0)!.fillAlpha).toBe(0);
  });

  it('ignores fills outside the grid and floors coordinates', () => {
    const g = new CharGrid(2, 2);
    g.fill(2, 0, red);
    g.fill(0.9, 1.9, red);
    expect(g.get(0, 1)!.fill).toEqual(red);
    expect(g.fills.length).toBe(2 * 2 * 4);
  });

  it('packs fills as RGBA bytes, one group of four per cell', () => {
    const g = new CharGrid(2, 1);
    g.fill(1, 0, { r: 0, g: 0.5, b: 1 }, 0.25);
    expect(Array.from(g.fills.slice(4, 8))).toEqual([0, 128, 255, 64]);
  });

  it('copies everything from a grid of the same size', () => {
    const a = new CharGrid(2, 2);
    a.set(1, 1, 'q', red, 0.5, 0.3);
    a.fill(1, 1, blue, 1);
    const b = new CharGrid(2, 2, a.charset);
    b.copyFrom(a);
    expect(b.get(1, 1)).toEqual(a.get(1, 1));
    expect(same(b.cells, a.cells)).toBe(true);
    expect(same(b.fills, a.fills)).toBe(true);
    expect(b.depth.every((d, i) => d === a.depth[i])).toBe(true);
  });

  it('refuses to copy from a grid of another size', () => {
    expect(() => new CharGrid(2, 2).copyFrom(new CharGrid(2, 3))).toThrow(RangeError);
  });
});
