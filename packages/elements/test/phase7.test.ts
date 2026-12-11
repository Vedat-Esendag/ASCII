import { describe, expect, it } from 'vitest';
import { CharGrid, type Tick } from '@ascii-scene-studio/engine';
import { buildScene, parseScene, rain, fireflies } from '../src/index';
import aurora from '../../../scenes/aurora.json';
import fireflyScene from '../../../scenes/fireflies.json';
import rainScene from '../../../scenes/rain.json';

const tick = (time: number, level?: number): Tick => ({ time, dt: 1 / 60, frame: Math.round(time * 60), level });

describe('phase 7 elements and presets', () => {
  it('rain draws streaks that move', () => {
    const a = new CharGrid(60, 30);
    const b = new CharGrid(60, 30);
    rain({ amount: 80 })(a, tick(1));
    rain({ amount: 80 })(b, tick(1.5));
    expect(Array.from(a.cells).join()).not.toBe(Array.from(b.cells).join());
  });

  it('fireflies blink and stay in the grid', () => {
    const g = new CharGrid(60, 30);
    fireflies({ count: 30 })(g, tick(2));
    let lit = 0;
    for (let y = 0; y < 30; y++) for (let x = 0; x < 60; x++) if (g.get(x, y)!.char !== ' ') lit++;
    expect(lit).toBeGreaterThan(0);
  });

  it('audio level makes a photo layer brighter', async () => {
    const { photo } = await import('../src/index');
    const img = { width: 20, height: 20, data: new Uint8ClampedArray(20 * 20 * 4).fill(150) };
    const quiet = new CharGrid(20, 20);
    const loud = new CharGrid(20, 20);
    photo(img, { alive: 0 })(quiet, tick(0, 0));
    photo(img, { alive: 0 })(loud, tick(0, 1));
    expect(loud.get(10, 10)!.brightness).toBeGreaterThan(quiet.get(10, 10)!.brightness);
  });

  it('the new presets parse and build', () => {
    for (const json of [aurora, fireflyScene, rainScene]) {
      expect(() => buildScene(parseScene(json))).not.toThrow();
    }
  });
});
