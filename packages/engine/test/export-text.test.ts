import { describe, expect, it } from 'vitest';
import { CharGrid } from '../src/grid/CharGrid';
import { gridToAnsi, gridToText, inkAt } from '../src/export/text';

const red = { r: 1, g: 0, b: 0 };
const green = { r: 0, g: 1, b: 0 };
const esc = /\u001b\[[0-9;]*m/g;

describe('gridToText', () => {
  it('keeps blank rows and drops trailing spaces', () => {
    const g = new CharGrid(4, 3);
    g.text(0, 0, 'ab  ', red);
    g.text(1, 2, 'c', red);
    expect(gridToText(g)).toBe('ab\n\n c\n');
  });

  it('ends with a newline, even for an empty grid', () => {
    expect(gridToText(new CharGrid(2, 2))).toBe('\n\n');
    expect(gridToText(new CharGrid(0, 0))).toBe('\n');
  });
});

describe('gridToAnsi', () => {
  it('ends every row with a reset and a newline', () => {
    const g = new CharGrid(2, 2);
    g.set(0, 0, 'x', red);
    const rows = gridToAnsi(g).split('\n');
    expect(rows.length).toBe(3);
    expect(rows[0]!.endsWith('\u001b[0m')).toBe(true);
    expect(rows[1]!.endsWith('\u001b[0m')).toBe(true);
    expect(rows[2]).toBe('');
  });

  it('writes an ink code only when the colour changes', () => {
    const g = new CharGrid(3, 1);
    g.set(0, 0, 'a', red);
    g.set(1, 0, 'b', red);
    g.set(2, 0, 'c', green);
    const out = gridToAnsi(g);
    const inks = out.match(/\u001b\[38;2;[0-9;]*m/g) ?? [];
    expect(inks).toEqual(['\u001b[38;2;255;0;0m', '\u001b[38;2;0;255;0m']);
  });

  it('removes every escape code to leave the same characters as the grid', () => {
    const g = new CharGrid(4, 2);
    g.text(0, 0, 'hi', red);
    g.set(3, 1, '█', green, 0.5);
    g.fill(0, 1, { r: 0, g: 0, b: 1 }, 1);
    const plain = gridToAnsi(g).replace(esc, '');
    const expected = [0, 1].map((y) => [0, 1, 2, 3].map((x) => g.get(x, y)!.char).join('') + '\n').join('');
    expect(plain === expected).toBe(true);
  });

  it('sets a background colour only when it is not nearly black', () => {
    const g = new CharGrid(1, 1);
    g.fill(0, 0, { r: 0.02, g: 0.02, b: 0.02 }, 1);
    expect(gridToAnsi(g).includes('48;2;')).toBe(false);
    g.fill(0, 0, { r: 0, g: 0, b: 1 }, 1);
    expect(gridToAnsi(g).includes('48;2;0;0;255m')).toBe(true);
  });
});

describe('inkAt', () => {
  it('returns the colour scaled by brightness', () => {
    const g = new CharGrid(2, 1);
    g.set(0, 0, 'a', red, 1);
    g.set(1, 0, 'a', { r: 1, g: 1, b: 1 }, 0);
    expect(inkAt(g, 0)).toEqual([255, 0, 0]);
    expect(inkAt(g, 1)).toEqual([0, 0, 0]);
  });
});
