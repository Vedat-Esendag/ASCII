import { describe, expect, it } from 'vitest';
import { CharGrid, type Tick } from '@ascii-scene-studio/engine';
import { photo, type ImageLike } from '../src/index';

const tick = (time: number): Tick => ({ time, dt: 1 / 60, frame: Math.round(time * 60) });

function solid(value: number, version?: number): ImageLike {
  const data = new Uint8ClampedArray(20 * 20 * 4);
  for (let i = 0; i < 20 * 20; i++) {
    data[i * 4] = value;
    data[i * 4 + 1] = value;
    data[i * 4 + 2] = value;
    data[i * 4 + 3] = 255;
  }
  return version === undefined ? { width: 20, height: 20, data } : { width: 20, height: 20, data, version };
}

describe('live photo layer', () => {
  it('picks up a new frame when the source version changes', () => {
    // A live source is one object whose pixels are swapped in place.
    const live: ImageLike = solid(10, 1);
    const el = photo(live, { alive: 0 });
    const a = new CharGrid(20, 20);
    el(a, tick(0));
    const darkBefore = a.get(10, 10)!.brightness;

    const next = solid(250, 2);
    live.data = next.data;
    live.version = 2;
    const b = new CharGrid(20, 20);
    el(b, tick(0));
    expect(b.get(10, 10)!.brightness).toBeGreaterThan(darkBefore);
  });

  it('keeps the cached sample when the version has not changed', () => {
    const live: ImageLike = solid(10, 5);
    const el = photo(live, { alive: 0 });
    const a = new CharGrid(20, 20);
    el(a, tick(0));
    // Same version, different pixels: the old sample is still used.
    live.data = solid(250).data;
    const b = new CharGrid(20, 20);
    el(b, tick(0));
    expect(b.get(10, 10)!.brightness).toBe(a.get(10, 10)!.brightness);
  });
});
