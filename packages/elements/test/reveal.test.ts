import { describe, expect, it } from 'vitest';
import { CharGrid, type RGB, type Tick } from '@ascii-scene-studio/engine';
import { REVEALS, applyReveal, revealAt, type RevealName } from '../src/reveal';

const COLS = 24;
const ROWS = 10;
const LOOP = 6;
const SECONDS = 2;
const light: RGB = { r: 0.9, g: 0.9, b: 0.9 };
const dark: RGB = { r: 0.1, g: 0.1, b: 0.1 };
const black: RGB = { r: 0, g: 0, b: 0 };
const tick = (time: number): Tick => ({ time, dt: 1 / 60, frame: 0, loop: LOOP });
const same = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((v, i) => v === b[i]);
const sameGrid = (a: CharGrid, b: CharGrid): boolean =>
  same(a.cells, b.cells) && same(a.colors, b.colors) && same(a.fills, b.fills);

/** A finished picture: every cell has a character and a background. */
function picture(): CharGrid {
  const g = new CharGrid(COLS, ROWS);
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    g.set(x, y, '#', light, 1, 0);
    g.fill(x, y, dark, 1);
  }
  return g;
}

/** Cells that show something: a character or a background. */
function visible(g: CharGrid): number {
  let n = 0;
  for (let i = 0; i < COLS * ROWS; i++) if (g.cells[i * 4]! | g.cells[i * 4 + 1]! || g.fills[i * 4 + 3]! > 0) n++;
  return n;
}

function drawAt(type: RevealName, time: number, g: CharGrid = picture()): CharGrid {
  applyReveal(g, new CharGrid(COLS, ROWS), { type, seconds: SECONDS }, black, tick(time));
  return g;
}

describe('reveal', () => {
  it('None never hides anything', () => {
    for (const time of [0, 0.5, 3, 5.9]) expect(sameGrid(drawAt('None', time), picture())).toBe(true);
  });

  it('a finished reveal leaves the grid exactly as it was', () => {
    for (const type of REVEALS) {
      expect(sameGrid(drawAt(type, 3), picture())).toBe(true);
    }
  });

  it('an unfinished reveal hides some cells early on', () => {
    for (const type of REVEALS.filter((r) => r !== 'None')) {
      expect(visible(drawAt(type, 0.1)), type).toBeLessThan(COLS * ROWS);
    }
  });

  it('the number of visible cells does not drop while the picture arrives', () => {
    for (const type of REVEALS.filter((r) => r !== 'None')) {
      let top = 0;
      let last = 0;
      for (let t = 0; t <= SECONDS; t += 0.1) {
        const n = visible(drawAt(type, t));
        expect(n, `${type} at ${t.toFixed(1)}`).toBeGreaterThanOrEqual(top * 0.9);
        top = Math.max(top, n);
        last = n;
      }
      expect(last, type).toBeGreaterThan(0);
    }
  });

  it('the same moment always gives the same result', () => {
    for (const type of REVEALS) {
      for (const time of [1.3, 5.4]) {
        expect(sameGrid(drawAt(type, time), drawAt(type, time)), `${type} at ${time}`).toBe(true);
      }
    }
  });

  it('revealAt starts empty, is full in the middle, and leaves at the end', () => {
    expect(revealAt(0, LOOP, SECONDS)).toEqual({ shown: 0, leaving: false });
    expect(revealAt(3, LOOP, SECONDS)).toEqual({ shown: 1, leaving: false });
    expect(revealAt(LOOP, LOOP, SECONDS)).toEqual({ shown: 0, leaving: true });
  });

  it('revealAt arrives over the given seconds and leaves in half that time', () => {
    expect(revealAt(1, LOOP, SECONDS).shown).toBeCloseTo(0.5);
    expect(revealAt(5.5, LOOP, SECONDS)).toEqual({ shown: expect.closeTo(0.5), leaving: true });
  });
});
