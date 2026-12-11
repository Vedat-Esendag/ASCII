import { describe, expect, it } from 'vitest';
import { CharGrid, type Tick } from '@ascii-scene-studio/engine';
import { buildScene, parseScene, photo, suggestLayers, type ImageLike } from '../src/index';

const tick = (time: number): Tick => ({ time, dt: 1 / 60, frame: Math.round(time * 60) });

/** A solid-color test image. */
function solid(width: number, height: number, [r, g, b]: [number, number, number]): ImageLike {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    data[i * 4] = r;
    data[i * 4 + 1] = g;
    data[i * 4 + 2] = b;
    data[i * 4 + 3] = 255;
  }
  return { width, height, data };
}

describe('photo layer', () => {
  it('draws the picture inside the grid and leaves the rest empty', () => {
    const img = solid(40, 10, [255, 255, 255]); // wide: fitted to the grid width
    const grid = new CharGrid(60, 40);
    photo(img, { alive: 0 })(grid, tick(0));
    // Wide picture, centered vertically: top and bottom rows are outside it.
    expect(grid.get(30, 0)!.char).toBe(' ');
    expect(grid.get(30, 20)!.char).not.toBe(' ');
  });

  it('shows brighter parts brighter', () => {
    const dark = solid(20, 20, [10, 10, 10]);
    const bright = solid(20, 20, [250, 250, 250]);
    const a = new CharGrid(20, 20);
    const b = new CharGrid(20, 20);
    photo(dark, { alive: 0 })(a, tick(0));
    photo(bright, { alive: 0 })(b, tick(0));
    expect(b.get(10, 10)!.brightness).toBeGreaterThan(a.get(10, 10)!.brightness);
  });

  it('shimmers over time when alive is on', () => {
    const img = solid(20, 20, [128, 128, 128]);
    const a = new CharGrid(20, 20);
    const b = new CharGrid(20, 20);
    const draw = photo(img, { alive: 1 });
    draw(a, tick(0));
    draw(b, tick(2.5));
    expect(Array.from(a.cells).join()).not.toBe(Array.from(b.cells).join());
  });

  it('a scene layer with a missing asset draws nothing', () => {
    const file = parseScene({
      format: 'ascii-scene',
      version: 1,
      name: 'cover',
      layers: [{ element: 'photo', asset: 'cover', settings: {} }],
    });
    const g = new CharGrid(30, 20);
    buildScene(file)(g, tick(0));
    expect(Array.from(g.cells.filter((_, i) => i % 4 === 0)).every((v) => v === 0)).toBe(true);
    const withAsset = new CharGrid(30, 20);
    buildScene(file, { cover: solid(30, 20, [200, 200, 200]) })(withAsset, tick(0));
    expect(withAsset.get(15, 10)!.char).not.toBe(' ');
  });

  it('suggests a starfield for a dark, cool top', () => {
    const night = solid(30, 30, [20, 30, 60]);
    expect(suggestLayers(night).map((s) => s.element)).toContain('starfield');
  });

  it('suggests snow for a bright top and nothing for an empty image', () => {
    expect(suggestLayers(solid(30, 30, [240, 240, 245])).map((s) => s.element)).toContain('snow');
    expect(suggestLayers(solid(0, 0, [0, 0, 0]))).toEqual([]);
  });
});
