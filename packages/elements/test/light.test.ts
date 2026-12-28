import { CharGrid, flatShapes } from '@ascii-scene-studio/engine';
import { describe, expect, it } from 'vitest';
import { Light, Sketch, still } from '../src/index';
import { ALL_DRAWN, charsOf, drawn, same, tick, visible } from './helpers';

const white = { r: 1, g: 1, b: 1 };
const amber = { r: 1, g: 0.6, b: 0.1 };
const RAMP = ' .:-=+*#%@';

describe('Light', () => {
  it('draws brighter light with more ink', () => {
    const grid = new CharGrid(10, 1);
    const light = new Light(flatShapes, 0.5, RAMP);
    light.begin(grid);
    for (let x = 0; x < 10; x++) light.add(x, 0, white, x / 9);
    light.end(grid);
    const ink = [...charsOf(grid)[0]!].map((ch) => RAMP.indexOf(ch));
    expect(ink[0]).toBe(0);
    expect(ink[9]).toBeGreaterThan(7);
    expect(ink[9]! - ink[3]!).toBeGreaterThan(3);
  });

  it('adds up where lights meet, and starts every frame in the dark', () => {
    const grid = new CharGrid(3, 1);
    const light = new Light(flatShapes, 0.5, RAMP);
    light.begin(grid);
    light.add(0, 0, white, 0.4);
    light.add(1, 0, white, 0.4);
    light.add(1, 0, white, 0.4);
    light.end(grid);
    expect(grid.get(1, 0)!.fillAlpha).toBeGreaterThan(grid.get(0, 0)!.fillAlpha);
    grid.clear();
    light.begin(grid);
    light.end(grid);
    expect(visible(grid)).toBe(0);
  });

  it('keeps the colour of dim light at full strength, and turns too much light white', () => {
    const grid = new CharGrid(2, 1);
    const light = new Light(flatShapes);
    light.begin(grid);
    light.add(0, 0, amber, 0.4);
    light.add(1, 0, amber, 4);
    light.end(grid);
    expect(grid.get(0, 0)!.color.r).toBe(1);
    expect(grid.get(0, 0)!.color.b).toBeLessThan(0.2);
    expect(grid.get(1, 0)!.color.b).toBeGreaterThan(0.9);
  });

  it('makes a glow that is round, soft, and safe at the edge of the grid', () => {
    const grid = new CharGrid(31, 19);
    const light = new Light(flatShapes);
    light.begin(grid);
    light.glow(15.5, 9.5, 6, white, 1);
    light.glow(-3, -3, 5, white, 1);
    light.glow(31, 19, 5, white, 1);
    light.add(99, 99, white, 1);
    const at = (x: number, y: number): number => light.rgb[(y * 31 + x) * 3]!;
    expect(at(15, 9)).toBeGreaterThan(at(15, 6));
    expect(at(15, 6)).toBeGreaterThan(0);
    expect(at(15, 3)).toBe(0);
    // Cells are narrower than high, so the same distance is more of them.
    expect(at(10, 9)).toBeCloseTo(at(15, 6), 1);
    expect(at(10, 9)).toBeCloseTo(at(20, 9), 5);
  });
});

describe('Sketch', () => {
  it('uses the character whose ink has the wanted shape', () => {
    const grid = new CharGrid(2, 1);
    const sketch = new Sketch(drawn, ALL_DRAWN);
    // Light below a line that rises to the right, then below one that falls.
    for (const [x, rises] of [true, false].entries()) {
      for (let k = 0; k < 15; k++) {
        const [px, py] = Sketch.at(0, 0, k);
        sketch.cell[k] = Math.abs(rises ? 1 - px - py : px - py) < 0.2 ? 1 : 0;
      }
      sketch.put(grid, x, 0, white, amber, 0.5);
    }
    expect(charsOf(grid)[0]).toBe('/\\');
    expect(grid.get(0, 0)!.fillAlpha).toBeCloseTo(0.5, 2);
  });
});

describe('still', () => {
  it('draws once for each size, and copies after that', () => {
    let drawings = 0;
    const element = still((grid) => {
      drawings++;
      grid.set(1, 1, '#', white);
    });
    const small = new CharGrid(4, 3);
    const again = new CharGrid(4, 3, small.charset);
    element(small, tick(0));
    element(again, tick(3));
    expect(drawings).toBe(1);
    expect(same(small, again)).toBe(true);
    element(new CharGrid(8, 3), tick(0));
    expect(drawings).toBe(2);
    expect(element.still).toBe(true);
  });
});
