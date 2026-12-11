import { describe, expect, it } from 'vitest';
import { CharGrid, type Tick } from '@ascii-scene-studio/engine';
import { asciiImage, type ImageLike } from '../src/index';

const tick = (time: number): Tick => ({ time, dt: 1 / 60, frame: 0 });

function solid(value: number): ImageLike {
  const data = new Uint8ClampedArray(20 * 20 * 4);
  for (let i = 0; i < 20 * 20; i++) {
    data[i * 4] = value;
    data[i * 4 + 1] = value;
    data[i * 4 + 2] = value;
    data[i * 4 + 3] = 255;
  }
  return { width: 20, height: 20, data };
}

/** Characters drawn across the middle row of a 20 by 20 grid. */
function row(el: ReturnType<typeof asciiImage>): string {
  const grid = new CharGrid(20, 20);
  el(grid, tick(0));
  let out = '';
  for (let x = 0; x < 20; x++) out += grid.get(x, 10)!.char;
  return out;
}

describe('convert image to ASCII', () => {
  it('uses the darkest and brightest characters at the ends of the ramp', () => {
    // A flat image gets auto-levels left alone, so black stays black and white stays white.
    expect(row(asciiImage(solid(0), { ramp: ' .#' }))).toBe(' '.repeat(20));
    expect(row(asciiImage(solid(255), { ramp: ' .#' }))).toBe('#'.repeat(20));
  });

  it('inverts light and dark', () => {
    expect(row(asciiImage(solid(255), { ramp: ' .#', invert: true }))).toBe(' '.repeat(20));
  });

  it('dithers a mid grey into a mix of two characters', () => {
    const chars = new Set(row(asciiImage(solid(90), { ramp: ' .#', dither: true })).split(''));
    expect(chars.size).toBeGreaterThan(1);
  });

  it('draws mono colour when asked', () => {
    const grid = new CharGrid(20, 20);
    asciiImage(solid(255), { ramp: '#', colors: 'mono', monoColor: '#ff0000' })(grid, tick(0));
    const cell = grid.get(5, 5)!;
    expect(cell.color.r).toBeCloseTo(1, 1);
    expect(cell.color.g).toBeCloseTo(0, 1);
  });

  it('draws nothing for an empty ramp', () => {
    expect(row(asciiImage(solid(255), { ramp: '' }))).toBe(' '.repeat(20));
  });
});
