import { CharGrid, flatShapes, type GlyphSource } from '@ascii-scene-studio/engine';
import { describe, expect, it } from 'vitest';
import {
  buildScene,
  drawShape,
  emptyMask,
  newLayer,
  parseScene,
  sceneToJson,
  type LayerCache,
  type LayerFile,
  type Mask,
  type SceneEnv,
  type SceneFile,
} from '../src/index';
import { charsOf, frame, image, same, visible } from './helpers';

const file = (layers: unknown[], more: object = {}): object => ({ format: 'ascii-scene', version: 2, name: 'Test', layers, ...more });
const moon = (settings: object = {}): object => ({ element: 'moon', settings: { x: 0.5, y: 0.5, radius: 0.2, ...settings } });
const draw = (scene: unknown, env: SceneEnv = {}): CharGrid => frame(buildScene(parseScene(scene), env), 60, 30, 1);

/** Covers the left half. */
function leftHalf(): Mask {
  const mask = { ...emptyMask(), feather: 0 };
  drawShape(mask.data, { kind: 'rectangle', x0: 0, y0: 0, x1: 0.5, y1: 1 }, true);
  return mask;
}

describe('scene files', () => {
  it('get defaults for everything that is left out', () => {
    const scene = parseScene(file([{ element: 'snow' }]));
    expect(scene).toMatchObject({ board: { cols: 160 }, loop: 6, reveal: { type: 'None' }, frame: { fit: 'cover', zoom: 1 } });
    expect(scene.layers[0]).toMatchObject({ element: 'snow', opacity: 1, blend: 'normal', visible: true });
    expect(scene.layers[0]!.settings.amount).toBeGreaterThan(0);
  });

  it('keep numbers within their limits', () => {
    const scene = parseScene(file([], { board: { cols: 99999, aspect: 0 }, look: { glow: -4 }, loop: 0 }));
    expect(scene).toMatchObject({ board: { cols: 480, aspect: 0.2 }, look: { glow: 0 }, loop: 1 });
  });

  it('say what is wrong with them', () => {
    expect(() => parseScene(null)).toThrow('must be an object');
    expect(() => parseScene({ format: 'other' })).toThrow('format');
    expect(() => parseScene({ ...file([]), version: 3 })).toThrow('version 3');
    expect(() => parseScene({ ...file([]), name: ' ' })).toThrow('name');
    expect(() => parseScene(file([], { look: { background: 'black' } }))).toThrow();
    expect(() => parseScene(file([], { board: { cols: 'many' } }))).toThrow('"cols" must be a number');
    expect(() => parseScene(file([{ element: 'snow' }, { element: 'dragon' }]))).toThrow('Unknown element "dragon"');
    expect(() => parseScene(file([{ element: 'snow', opacity: 2 }]))).toThrow('layer 1: opacity');
    expect(() => parseScene(file([{ element: 'snow', blend: 'multiply' }]))).toThrow('blend must be');
    expect(() => parseScene(file([{ element: 'snow', mask: { data: 'x' } }]))).toThrow();
  });

  it('give every layer an id of its own', () => {
    const ids = parseScene(file([{ element: 'snow', id: 'a' }, { element: 'snow', id: 'a' }, { element: 'snow' }])).layers.map((l) => l.id);
    expect(new Set(ids).size).toBe(3);
  });

  it('come back the same after saving and opening', () => {
    const scene = parseScene(file([moon(), { element: 'text', name: 'Title', settings: { text: 'Hi\nthere' }, blend: 'add', opacity: 0.4 }]));
    scene.layers.push(
      newLayer('picture', 'area', { asset: 'a', mask: { ...leftHalf(), feather: 0.3, invert: true } }),
      newLayer('paint', 'pen', { paint: { cols: 60, rows: 30, marks: new Map([[65, { ch: '♥', color: '#ff0040' }]]) } }),
    );
    const again = parseScene(JSON.parse(JSON.stringify(sceneToJson(scene))));
    const bare = (s: SceneFile): object => ({ ...s, layers: s.layers.map(({ mask: _mask, paint: _paint, ...l }: LayerFile) => l) });
    expect(bare(again)).toEqual(bare(scene));
    const [area, pen] = again.layers.slice(2);
    expect(area!.mask).toMatchObject({ feather: 0.3, invert: true });
    expect(area!.mask!.data.every((v, i) => v === scene.layers[2]!.mask!.data[i])).toBe(true);
    expect([...pen!.paint!.marks]).toEqual([[65, { ch: '♥', color: '#ff0040' }]]);
  });
});

describe('files from the first version', () => {
  const old = (layers: unknown[]): SceneFile => parseScene({ format: 'ascii-scene', version: 1, name: 'Old', layers });

  it('open without the depth they used to have', () => {
    const scene = old([{ element: 'starfield', settings: { count: 90, depth: 0.9 } }]);
    expect(scene.version).toBe(2);
    expect(scene.layers[0]!.settings).toMatchObject({ count: 90 });
    expect(scene.layers[0]!.settings).not.toHaveProperty('depth');
  });

  it('turn both kinds of picture layer into the new one', () => {
    const [photo, converted] = old([
      { element: 'photo', asset: 'me', settings: { depth: 0.5, contrast: 1.4, alive: 0.8 } },
      { element: 'ascii-image', asset: 'me', settings: { characters: 'Blocks', colors: 'mono', monoColor: '#ff8800', invert: 1 } },
    ]).layers;
    expect(photo).toMatchObject({ element: 'picture', asset: 'me', settings: { contrast: 1.4, motion: 'Shimmer', amount: 0.8 } });
    expect(converted).toMatchObject({ element: 'picture', settings: { set: 'Shades', colors: 'One colour', ink: '#ff8800', invert: 1 } });
  });
});

describe('layers', () => {
  const red = moon({ color: '#ff0000' });
  const blue = moon({ color: '#0000ff' });
  const middle = (g: CharGrid) => g.get(30, 15)!.color;

  it('cover the ones behind them', () => {
    expect(middle(draw(file([red, blue]))).b).toBeGreaterThan(0.5);
    expect(middle(draw(file([blue, red]))).b).toBeLessThan(0.2);
  });

  it('add their light with the add blend', () => {
    const both = middle(draw(file([red, { ...blue, blend: 'add' }])));
    expect(both.r).toBeGreaterThan(0.5);
    expect(both.b).toBeGreaterThan(0.5);
  });

  it('do not show when they are hidden or fully transparent', () => {
    expect(visible(draw(file([{ ...red, visible: false }, { ...red, opacity: 0 }])))).toBe(0);
  });

  it('fade towards the background with their opacity', () => {
    const half = draw(file([{ ...red, opacity: 0.5 }]));
    const cell = half.get(30, 15)!;
    const full = middle(draw(file([red]))).r;
    expect(cell.color.r * cell.brightness).toBeGreaterThan(full * 0.3);
    expect(cell.color.r * cell.brightness).toBeLessThan(full * 0.7);
  });

  it('stay inside their mask', () => {
    const scene = parseScene(file([red]));
    scene.layers[0]!.mask = leftHalf();
    const grid = frame(buildScene(scene), 60, 30);
    expect(grid.get(26, 15)!.char).not.toBe(' ');
    expect(grid.get(34, 15)).toMatchObject({ char: ' ', fillAlpha: 0 });
    scene.layers[0]!.mask = { ...leftHalf(), invert: true };
    const other = frame(buildScene(scene), 60, 30);
    expect(other.get(26, 15)!.char).toBe(' ');
    expect(other.get(34, 15)!.char).not.toBe(' ');
  });

  it('are wiped out by a space drawn over them', () => {
    const scene = parseScene(file([red, { element: 'paint' }]));
    scene.layers[1]!.paint = { cols: 60, rows: 30, marks: new Map([[15 * 60 + 30, { ch: ' ', color: '#ffffff' }]]) };
    const grid = frame(buildScene(scene), 60, 30);
    expect(grid.get(30, 15)!.char).toBe(' ');
    expect(grid.get(29, 15)!.char).not.toBe(' ');
  });

  it('keep a mask on the same part of the picture when the view moves', () => {
    const picture = image(80, 80, () => 1);
    const scene = parseScene(file([{ element: 'picture', asset: 'a', settings: { set: 'Classic', levels: 0 } }]));
    scene.layers[0]!.mask = leftHalf();
    const edge = (x: number): number => {
      const moved = { ...scene, frame: { ...scene.frame, zoom: 2, x } };
      const [row] = charsOf(frame(buildScene(moved, { assets: { a: picture } }), 50, 30));
      return row!.trimEnd().length;
    };
    expect(Math.abs(edge(0) - 25)).toBeLessThanOrEqual(1);
    expect(edge(0.25)).toBe(0);
    expect(edge(-0.25)).toBe(50);
  });
});

describe('while editing', () => {
  it('only builds the layers that changed', () => {
    let built = 0;
    const glyphs: GlyphSource = (...args) => (built++, flatShapes(...args));
    const cache: LayerCache = new Map();
    const scene = parseScene(file([moon(), moon({ x: 0.2 })]));
    buildScene(scene, { glyphs, cache });
    const each = built / 2;
    expect(each).toBeGreaterThan(0);

    const [back, front] = scene.layers as [LayerFile, LayerFile];
    buildScene({ ...scene, layers: [{ ...back, opacity: 0.5 }, front] }, { glyphs, cache });
    expect(built).toBe(each * 2);
    buildScene({ ...scene, layers: [back, { ...front, settings: { ...front.settings, x: 0.4 } }] }, { glyphs, cache });
    expect(built).toBe(each * 3);
  });

  it('knows when nothing moves', () => {
    const still = (scene: object): boolean => buildScene(parseScene(scene)).still === true;
    expect(still(file([moon()]))).toBe(true);
    expect(still(file([moon(), { element: 'snow' }]))).toBe(false);
    expect(still(file([moon()], { reveal: { type: 'Rain' } }))).toBe(false);
  });

  it('shows the same thing for the same moment and size', () => {
    const scene = file([moon(), { element: 'snow' }, { element: 'text', settings: { size: 1 } }]);
    expect(same(draw(scene), draw(scene))).toBe(true);
  });
});
