import { describe, expect, it } from 'vitest';
import { drawCodePanel, wrapCode } from '../src/export/codePanel';
import { frameCount, tickFor } from '../src/export/timing';
import { CharGrid } from '../src/grid/CharGrid';

describe('timing', () => {
  it('counts frames from duration and fps', () => {
    expect(frameCount(10, 30)).toBe(300);
    expect(frameCount(6, 15)).toBe(90);
  });

  it('gives exact times for each frame, with no drift', () => {
    expect(tickFor(0, 30).time).toBe(0);
    expect(tickFor(90, 30).time).toBe(3);
    expect(tickFor(299, 30).frame).toBe(299);
  });
});

describe('code panel', () => {
  it('wraps long lines and keeps newlines', () => {
    expect(wrapCode('abcdefg\nhi', 3)).toEqual(['abc', 'def', 'g', 'hi']);
    expect(wrapCode('', 10)).toEqual(['']);
  });

  it('draws text at the bottom and leaves the top alone', () => {
    const grid = new CharGrid(40, 20);
    grid.set(0, 0, 'Z', { r: 1, g: 1, b: 1 }, 1, 0.5);
    drawCodePanel(grid, { text: 'let x = 1;', speed: 1, height: 0.25 }, 0);
    expect(grid.get(0, 0)!.char).toBe('Z');
    const bottom = Array.from({ length: 40 }, (_, x) => grid.get(x, 19)!.char).join('');
    expect(bottom.trim().length).toBeGreaterThan(0);
  });

  it('scrolls: different times show different lines', () => {
    const text = Array.from({ length: 30 }, (_, i) => `line ${i}`).join('\n');
    const a = new CharGrid(40, 20);
    const b = new CharGrid(40, 20);
    drawCodePanel(a, { text, speed: 2, height: 0.3 }, 0);
    drawCodePanel(b, { text, speed: 2, height: 0.3 }, 3);
    const rowA = Array.from({ length: 40 }, (_, x) => a.get(x, 15)!.char).join('');
    const rowB = Array.from({ length: 40 }, (_, x) => b.get(x, 15)!.char).join('');
    expect(rowA).not.toBe(rowB);
  });
});
