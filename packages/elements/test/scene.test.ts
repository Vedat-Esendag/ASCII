import { describe, expect, it } from 'vitest';
import { CharGrid, type Tick } from '@ascii-scene-studio/engine';
import { aurora, buildScene, moon, parseScene, resolveSettings, getElementDef, snow, starfield } from '../src/index';
import winterJson from '../../../scenes/winter-night.json';

const tick = (time: number): Tick => ({ time, dt: 1 / 60, frame: Math.round(time * 60) });
const dump = (g: CharGrid): string => Array.from(g.cells).join(',') + '|' + Array.from(g.colors).join(',');

const minimal = (layers: unknown[]) => ({ format: 'ascii-scene', version: 1, name: 'test', layers });

describe('registry', () => {
  it('clamps numbers to their range', () => {
    const def = getElementDef('snow');
    expect(resolveSettings(def, { amount: 99999 }).amount).toBe(1000);
    expect(resolveSettings(def, { wind: -50 }).wind).toBe(-10);
  });

  it('fills in defaults for missing settings', () => {
    expect(resolveSettings(getElementDef('moon'))).toMatchObject({ x: 0.8, color: '#fff4d6' });
  });

  it('rejects unknown settings and bad colors', () => {
    const def = getElementDef('moon');
    expect(() => resolveSettings(def, { nope: 1 })).toThrow('no setting "nope"');
    expect(() => resolveSettings(def, { color: 'blue' })).toThrow('hex color');
    expect(() => resolveSettings(def, { x: 'left' })).toThrow('must be a number');
  });

  it('knows every built-in element', () => {
    for (const id of ['starfield', 'snow', 'aurora', 'moon']) expect(() => getElementDef(id)).not.toThrow();
    expect(() => getElementDef('dragon')).toThrow('Unknown element');
  });
});

describe('scene files', () => {
  it('builds the winter night scene exactly like the hand-written layers', () => {
    const fromFile = buildScene(parseScene(winterJson));
    const byHand = (grid: CharGrid, t: Tick) => {
      starfield({ count: 180, depth: 0.92 })(grid, t);
      aurora({ depth: 0.8 })(grid, t);
      moon({ depth: 0.7 })(grid, t);
      snow({ amount: 160, depth: 0.05 })(grid, t);
    };
    const a = new CharGrid(90, 40);
    const b = new CharGrid(90, 40);
    fromFile(a, tick(5.5));
    byHand(b, tick(5.5));
    expect(dump(a)).toBe(dump(b));
  });

  it('rejects a file with the wrong format or version', () => {
    expect(() => parseScene({ format: 'other', version: 1, name: 'x', layers: [] })).toThrow('format');
    expect(() => parseScene({ format: 'ascii-scene', version: 2, name: 'x', layers: [] })).toThrow('version');
  });

  it('names the layer that is wrong', () => {
    expect(() => parseScene(minimal([{ element: 'snow' }, { element: 'dragon' }]))).toThrow('Unknown element "dragon"');
    expect(() => parseScene(minimal([{ element: 'snow', opacity: 2 }]))).toThrow('layer 1: opacity');
    expect(() => parseScene(minimal([{ element: 'snow', blend: 'multiply' }]))).toThrow('blend must be');
  });

  it('skips hidden and fully transparent layers', () => {
    const scene = buildScene(
      parseScene(
        minimal([
          { element: 'snow', visible: false },
          { element: 'moon', opacity: 0 },
        ]),
      ),
    );
    const g = new CharGrid(60, 30);
    scene(g, tick(1));
    expect(Array.from(g.cells.filter((_, i) => i % 4 === 0)).every((v) => v === 0)).toBe(true);
  });

  it('adds light with the add blend', () => {
    // A mid-grey moon, so adding light has room to show.
    const base = { element: 'moon', settings: { x: 0.5, y: 0.5, radius: 0.1, color: '#808080' } };
    const normal = buildScene(parseScene(minimal([base, { ...base, blend: 'normal' }])));
    const added = buildScene(parseScene(minimal([base, { ...base, blend: 'add' }])));
    const gNormal = new CharGrid(80, 40);
    const gAdded = new CharGrid(80, 40);
    normal(gNormal, tick(0));
    added(gAdded, tick(0));
    const cx = 40;
    const cy = 20;
    expect(gAdded.get(cx, cy)!.color.r).toBeGreaterThan(gNormal.get(cx, cy)!.color.r);
  });

  it('half opacity halves brightness', () => {
    const full = buildScene(parseScene(minimal([{ element: 'moon', settings: { x: 0.5, y: 0.5, radius: 0.1 } }])));
    const half = buildScene(
      parseScene(minimal([{ element: 'moon', settings: { x: 0.5, y: 0.5, radius: 0.1 }, opacity: 0.5 }])),
    );
    const gFull = new CharGrid(80, 40);
    const gHalf = new CharGrid(80, 40);
    full(gFull, tick(0));
    half(gHalf, tick(0));
    // Halo cells are dim; the disc center is bright. Compare the center.
    expect(gHalf.get(40, 20)!.brightness).toBeCloseTo(gFull.get(40, 20)!.brightness * 0.5, 1);
  });

  it('reads an optional code panel', () => {
    const file = parseScene({ ...minimal([]), codePanel: { text: 'hi', speed: 2 } });
    expect(file.codePanel).toEqual({ text: 'hi', speed: 2, height: 0.25 });
    expect(() => parseScene({ ...minimal([]), codePanel: { speed: 2 } })).toThrow('"text"');
    expect(() => parseScene({ ...minimal([]), codePanel: { text: 'x', height: 0.9 } })).toThrow('height');
  });
});
