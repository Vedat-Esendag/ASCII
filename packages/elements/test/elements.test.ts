import { describe, expect, it } from 'vitest';
import { CharGrid, Charset, type Tick } from '@ascii-scene-studio/engine';
import { aurora, buildScene, moon, parseScene, snow, starfield } from '../src/index';
import winterJson from '../../../scenes/winter-night.json';

const tick = (time: number): Tick => ({ time, dt: 1 / 60, frame: Math.round(time * 60) });

const filled = (grid: CharGrid): number => {
  let n = 0;
  for (let y = 0; y < grid.rows; y++) for (let x = 0; x < grid.cols; x++) if (grid.get(x, y)!.char !== ' ') n++;
  return n;
};

const snapshot = (grid: CharGrid): string => Array.from(grid.cells).join(',') + '|' + Array.from(grid.colors).join(',');

describe('elements', () => {
  it('are deterministic for the same tick', () => {
    const scene = buildScene(parseScene(winterJson));
    const a = new CharGrid(80, 30, new Charset());
    const b = new CharGrid(80, 30, new Charset());
    scene(a, tick(3.25));
    scene(b, tick(3.25));
    expect(snapshot(a)).toBe(snapshot(b));
  });

  it('change over time', () => {
    const scene = buildScene(parseScene(winterJson));
    const a = new CharGrid(80, 30);
    const b = new CharGrid(80, 30);
    scene(a, tick(1));
    scene(b, tick(1.5));
    expect(snapshot(a)).not.toBe(snapshot(b));
  });

  it('starfield draws stars', () => {
    const g = new CharGrid(80, 30);
    starfield({ count: 100 })(g, tick(0));
    expect(filled(g)).toBeGreaterThan(20);
  });

  it('snow draws flakes inside the grid', () => {
    const g = new CharGrid(60, 25);
    snow({ amount: 80 })(g, tick(2));
    expect(filled(g)).toBeGreaterThan(20);
  });

  it('aurora stays in the top part of the grid', () => {
    const g = new CharGrid(60, 40);
    aurora({ height: 0.5 })(g, tick(4));
    for (let y = 20; y < 40; y++) for (let x = 0; x < 60; x++) expect(g.get(x, y)!.char).toBe(' ');
    expect(filled(g)).toBeGreaterThan(0);
  });

  it('moon draws a disc with a center', () => {
    const g = new CharGrid(80, 40);
    moon({ x: 0.5, y: 0.5, radius: 0.1 })(g, tick(0));
    const center = g.get(40, 20)!;
    expect(['@', '%']).toContain(center.char);
  });

  it('nearer layers cover farther ones', () => {
    const g = new CharGrid(1, 1);
    g.set(0, 0, 'a', { r: 1, g: 1, b: 1 }, 1, 0.8);
    snow({ amount: 1, depth: 0.05, wind: 0, speed: 0 })(g, tick(0));
    // The flake is at depth 0.05..0.35, so it should win over depth 0.8.
    expect(g.get(0, 0)!.depth).toBeLessThanOrEqual(0.35);
  });
});
