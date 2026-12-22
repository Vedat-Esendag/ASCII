import { CharGrid } from '@ascii-scene-studio/engine';
import { describe, expect, it } from 'vitest';
import { textLayer, type Letterer, type TextOptions } from '../src/text';
import { ALL_DRAWN, charsOf, drawn, tick } from './helpers';

const base: TextOptions = {
  text: 'HI',
  x: 0.5,
  y: 0.5,
  size: 1,
  weight: 700,
  color: '#ff0000',
  chars: ALL_DRAWN,
  fill: 0.5,
  shadow: 0.7,
  ground: { r: 0, g: 0, b: 0 },
};

/** Stands in for a font: every letter is a solid box. */
const boxes: Letterer = (_text, a) => {
  const ink = new Float32Array(a.width * a.height);
  for (let y = 0; y < a.height; y++) {
    for (let x = 0; x < a.width; x++) {
      if (Math.abs(y + 0.5 - a.y) < a.size / 2 && Math.abs(x + 0.5 - a.x) < a.size) ink[y * a.width + x] = 1;
    }
  }
  return ink;
};

const draw = (more: Partial<TextOptions>, letterer?: Letterer): CharGrid => {
  const grid = new CharGrid(21, 9);
  textLayer({ ...base, ...more }, drawn, letterer)(grid, tick(0));
  return grid;
};

describe('text', () => {
  it('writes small text as it is, centred line by line', () => {
    const rows = charsOf(draw({ text: 'ABC\nD' }));
    expect(rows[4]).toBe('         ABC         ');
    expect(rows[5]!.trim()).toBe('D');
    expect(rows[5]!.indexOf('D')).toBe(10);
  });

  it('darkens what is behind small text, so it can be read over a picture', () => {
    const grid = draw({});
    const x = charsOf(grid)[4]!.indexOf('H');
    expect(grid.get(x, 4)!.fillAlpha).toBeCloseTo(0.7, 1);
    expect(grid.get(x - 1, 4)!.fillAlpha).toBeCloseTo(0.7, 1);
    expect(grid.get(x - 3, 4)!.fillAlpha).toBe(0);
    expect(draw({ shadow: 0 }).get(x, 4)!.fillAlpha).toBe(0);
  });

  it('builds big letters out of characters, in the chosen colour', () => {
    const grid = draw({ size: 3 }, boxes);
    expect(grid.get(10, 4)).toMatchObject({ char: '#', color: { r: 1, g: 0, b: 0 } });
    expect(grid.get(10, 4)!.fill.r).toBeGreaterThan(0.3);
    expect(grid.get(0, 0)!.char).toBe(' ');
  });

  it('falls back to plain characters where there is no font', () => {
    expect(charsOf(draw({ size: 3 }))[4]!.trim()).toBe('HI');
  });

  it('draws nothing for empty text, and can run off the edge', () => {
    expect(charsOf(draw({ text: '  \n ' })).join('').trim()).toBe('');
    expect(charsOf(draw({ text: 'EDGE', x: 0 }))[4]).toBe('GE                   ');
  });
});
