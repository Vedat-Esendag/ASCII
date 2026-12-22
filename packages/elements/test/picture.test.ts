import { BRAILLE, CharGrid, QUADRANTS, flatShapes } from '@ascii-scene-studio/engine';
import { describe, expect, it } from 'vitest';
import { MOTIONS } from '../src/index';
import { ALL_DRAWN, change, charsOf, drawn, frame, image, same, show, steps, tick, visible } from './helpers';

const RAMP = { set: 'Custom', custom: '.:-=+*#%@' };
const inkOf = (ch: string): number => ` ${RAMP.custom}`.indexOf(ch);
const leftToRight = image(90, 60, (u) => u);
/** Something with light and dark, colour, and edges in all directions. */
const scenery = image(120, 90, (u, v) => {
  const sun = Math.hypot(u - 0.7, v - 0.3) < 0.18;
  return sun ? [1, 0.8, 0.3] : [0.15 + 0.3 * u, 0.2 + 0.4 * v, 0.6 - 0.3 * v + 0.15 * Math.sin(u * 30 + v * 9)];
});

describe('tone', () => {
  it('puts more ink where the picture is lighter', () => {
    const [row] = charsOf(frame(show(leftToRight, RAMP), 30, 12));
    const ink = [...row!].map(inkOf);
    expect(ink[0]).toBeLessThan(2);
    expect(ink[29]).toBeGreaterThan(7);
    expect(ink.every((v, i) => i === 0 || v >= ink[i - 1]!)).toBe(true);
  });

  it('turns around on light paper, and when inverted', () => {
    for (const element of [show(leftToRight, RAMP, { look: { background: '#ffffff' } }), show(leftToRight, { ...RAMP, invert: 1 })]) {
      const [row] = charsOf(frame(element, 30, 12));
      expect(inkOf(row![0]!)).toBeGreaterThan(7);
      expect(inkOf(row![29]!)).toBeLessThan(2);
    }
  });

  it('keeps colours at full strength, however dark the picture is', () => {
    const grid = frame(show(image(30, 30, () => [0.4, 0.02, 0.02]), { ...RAMP, shading: 0, saturation: 1, fill: 0 }), 10, 6);
    const { color } = grid.get(5, 3)!;
    expect(color.r).toBeGreaterThan(0.95);
    expect(color.g).toBeLessThan(0.3);
  });

  it('leaves transparent places empty', () => {
    const grid = frame(show(image(60, 40, (u) => [1, 1, 1, u < 0.5 ? 0 : 1]), RAMP), 20, 8);
    expect(grid.get(4, 4)).toMatchObject({ char: ' ', fillAlpha: 0 });
    expect(grid.get(15, 4)!.char).not.toBe(' ');
  });
});

describe('shape', () => {
  // On a grid with as many rows as columns, this line runs through every cell from corner to corner.
  const rising = image(360, 600, (u, v) => (Math.abs(u - (1 - v)) < 0.011 ? 1 : 0));
  const falling = image(360, 600, (u, v) => (Math.abs(u - v) < 0.011 ? 1 : 0));
  const lines = { set: 'Custom', custom: ALL_DRAWN, follow: 1 };
  const board = 24;

  it('draws slopes with slashes that lean the right way', () => {
    const up = charsOf(frame(show(rising, lines, { glyphs: drawn }), board, board));
    const down = charsOf(frame(show(falling, lines, { glyphs: drawn }), board, board));
    for (let i = 2; i < board - 2; i++) {
      expect(up[i]![board - 1 - i]).toBe('/');
      expect(down[i]![i]).toBe('\\');
    }
  });
});

describe('ways to draw', () => {
  it('writes words that can be read in order', () => {
    const [first, second] = charsOf(frame(show(image(9, 9, () => 1), { style: 'Words', words: ' one\n two ' }), 20, 4));
    expect(first).toBe('one two one two one ');
    expect(second).toBe('two one two one two ');
  });

  it('skips dark places when it writes words', () => {
    const rows = charsOf(frame(show(image(90, 30, (u) => (u > 0.5 ? 1 : 0)), { style: 'Words', words: 'light' }), 20, 4));
    expect(rows[0]!.slice(0, 9)).toBe(' '.repeat(9));
    expect(rows.map((r) => r.slice(10)).join('')).toContain('light light');
  });

  it('shows two colours in one cell with blocks', () => {
    // The colour changes in the middle of a row.
    const grid = frame(show(image(60, 100, (_u, v) => (v < 0.5 ? [1, 0, 0] : [0, 0, 1])), { style: 'Blocks' }), 6, 5);
    const cell = grid.get(3, 2)!;
    const colors = [cell.color, cell.fill].sort((a, b) => b.r - a.r);
    expect(['▀', '▄']).toContain(cell.char);
    expect(colors[0]!.r).toBeGreaterThan(0.8);
    expect(colors[1]!.b).toBeGreaterThan(0.8);
    expect(charsOf(frame(show(scenery, { style: 'Blocks' }), 30, 14)).join('')).toMatch(new RegExp(`^[${QUADRANTS.join('')}]+$`));
  });

  it('draws dots with braille only', () => {
    const text = charsOf(frame(show(scenery, { style: 'Dots' }), 30, 14)).join('');
    expect([...text].every((ch) => ch === ' ' || (ch.charCodeAt(0) > BRAILLE && ch.charCodeAt(0) < BRAILLE + 256))).toBe(true);
    expect(new Set(text).size).toBeGreaterThan(20);
  });

  it('mixes characters to show tones in between', () => {
    const grey = image(30, 30, () => 0.5);
    const two = { set: 'Custom', custom: ' #' };
    const count = (dither: number): number => (charsOf(frame(show(grey, { ...two, dither }), 40, 20)).join('').match(/#/g) ?? []).length;
    expect([0, 800]).toContain(count(0));
    expect(Math.abs(count(1) - 400)).toBeLessThan(40);
  });
});

describe('motion', () => {
  const moving = MOTIONS.filter((m) => m !== 'Still');
  const settings = { set: 'Classic', amount: 0.7, cycles: 1 };

  it('knows when it stands still', () => {
    expect(show(scenery, settings).still).toBe(true);
    expect(show(scenery, { ...settings, motion: 'Water' }).still).toBe(false);
  });

  it.each(moving)('%s looks the same at the same moment, whatever was drawn before', (motion) => {
    const element = show(scenery, { ...settings, motion });
    const grid = new CharGrid(40, 18);
    for (const time of [0, 0.4, 5.2, 1.9]) {
      grid.clear();
      element(grid, tick(time, 6));
      expect(same(grid, frame(show(scenery, { ...settings, motion }), 40, 18, time, 6))).toBe(true);
    }
  });

  it.each(moving)('%s goes round without a cut', (motion) => {
    const changes = steps(show(scenery, { ...settings, motion }), 40, 18, 4, 96);
    const back = changes.pop()!;
    expect(Math.max(...changes)).toBeGreaterThan(0);
    expect(back).toBeLessThanOrEqual(Math.max(...changes) * 1.2);
  });

  it('works for words, blocks and dots too', () => {
    for (const style of ['Words', 'Blocks', 'Dots']) {
      const element = show(scenery, { ...settings, style, motion: 'Water' });
      expect(change(frame(element, 40, 18, 0, 6), frame(element, 40, 18, 1.5, 6)), style).toBeGreaterThan(0.001);
    }
  });

  it('moves with the music, and calms down again', () => {
    const element = show(scenery, { ...settings, shading: 0.8 });
    const at = (level?: number): CharGrid => {
      const grid = new CharGrid(40, 18);
      element(grid, { ...tick(1), level });
      return grid;
    };
    const quiet = at();
    expect(same(at(1), quiet)).toBe(false);
    expect(same(at(0), quiet)).toBe(true);
  });
});

describe('video', () => {
  /** The same view again and again, with noise like a camera's. */
  function noisy(noise: number) {
    const clean = scenery.data as Uint8ClampedArray;
    const video = { ...scenery, data: Uint8ClampedArray.from(clean), version: 0 };
    let seed = 1;
    const next = (from = clean): void => {
      for (let i = 0; i < clean.length; i++) {
        seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
        video.data[i] = i % 4 === 3 ? 255 : from[i]! + (seed / 0x7fffffff - 0.5) * 2 * noise;
      }
      video.version++;
    };
    return { video, next };
  }

  /** Share of characters that change from one frame to the next. */
  function flicker(steady: number): number {
    const { video, next } = noisy(12);
    const element = show(video, { set: 'Full', variety: 0.5, steady }, { glyphs: flatShapes });
    let last = '';
    let changed = 0;
    for (let f = 0; f < 12; f++) {
      next();
      const now = charsOf(frame(element, 40, 18, f / 24)).join('');
      if (f > 1) changed += [...now].filter((ch, i) => ch !== last[i]).length;
      last = now;
    }
    return changed / 10 / (40 * 18);
  }

  it('holds characters still when nothing but noise changes', () => {
    const loose = flicker(0);
    expect(loose).toBeGreaterThan(0.1);
    expect(flicker(1)).toBeLessThan(loose / 3);
  });

  it('shows a cut to another shot at once', () => {
    const { video, next } = noisy(0);
    const settings = { set: 'Classic', steady: 1 };
    const element = show(video, settings);
    frame(element, 40, 18);
    const other = image(120, 90, (u, v) => (v > 0.4 ? 1 - u : u)).data as Uint8ClampedArray;
    next(other);
    expect(same(frame(element, 40, 18), frame(show({ ...scenery, data: other }, settings), 40, 18))).toBe(true);
  });
});

it('draws nothing when the picture is missing or not loaded yet', () => {
  expect(visible(frame(show({ width: 0, height: 0, data: [] }, {}), 10, 5))).toBe(0);
  expect(visible(frame(show(scenery, {}, { layer: { asset: 'gone' } }), 10, 5))).toBe(0);
});
