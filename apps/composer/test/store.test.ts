import { blankScene, emptyMask, newLayer, type LayerFile } from '@ascii-scene-studio/elements';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Sound } from '../src/audio';
import { Store, layerName } from '../src/state';

let store: Store;
const names = (): string[] => store.scene.layers.map((l) => l.name ?? l.id);
const byId = (id: string): LayerFile => store.scene.layers.find((l) => l.id === id)!;

beforeEach(() => {
  store = new Store();
  const layers = [newLayer('picture', 'photo', { asset: 'a' }), newLayer('snow', 'snow')];
  store.open({ ...blankScene(), layers }, { fresh: true });
});

describe('opening', () => {
  it('selects the picture, and has nothing to undo after a fresh start', () => {
    expect(store.selected?.id).toBe('photo');
    expect(store.canUndo).toBe(false);
  });

  it('can be undone when there was work before', () => {
    store.open(blankScene('Other'));
    expect(store.scene.name).toBe('Other');
    store.undo();
    expect(names()).toEqual(['photo', 'snow']);
  });

  it("drops a video's own sound, and lets a song play on", () => {
    const sound = (fromVideo: boolean): Sound => ({ name: 'x', fromVideo }) as Sound;
    store.setSound(sound(true));
    store.open(blankScene());
    expect(store.sound).toBeNull();
    store.setSound(sound(false));
    store.open(blankScene());
    expect(store.sound).not.toBeNull();
  });
});

describe('areas of a picture', () => {
  let area: LayerFile;
  beforeEach(() => {
    area = store.addArea(byId('photo'), emptyMask());
  });

  it('start as a copy in front of the picture, and get selected', () => {
    expect(names()).toEqual(['photo', 'Area 1', 'snow']);
    expect(store.selected?.id).toBe(area.id);
    expect(area.settings).toEqual(byId('photo').settings);
    store.addArea(byId('photo'), emptyMask());
    expect(names()).toEqual(['photo', 'Area 1', 'Area 2', 'snow']);
  });

  it('follow the picture until they get a value of their own', () => {
    store.set('photo', { contrast: 2 });
    expect(byId(area.id).settings.contrast).toBe(2);
    store.set(area.id, { contrast: 0.5 });
    store.set('photo', { contrast: 3, fill: 0.1 });
    expect(byId(area.id).settings).toMatchObject({ contrast: 0.5, fill: 0.1 });
    expect(byId('photo').settings.contrast).toBe(3);
  });

  it('keep their own motion, so the sky can move while the rest is still', () => {
    store.set(area.id, { motion: 'Flow' });
    expect(byId('photo').settings.motion).toBe('Still');
    store.set('photo', { motion: 'Water' });
    expect(byId(area.id).settings.motion).toBe('Flow');
  });
});

describe('layers', () => {
  it('are added in front of the selected one', () => {
    store.add('text', { name: 'Title' });
    expect(names()).toEqual(['photo', 'Title', 'snow']);
    expect(store.selected?.name).toBe('Title');
  });

  it('hand the selection to a neighbour when they are deleted', () => {
    store.select('snow');
    store.remove('snow');
    expect(store.selected?.id).toBe('photo');
    store.undo();
    expect(store.selected?.id).toBe('snow');
    store.remove('photo');
    expect(store.selected?.id).toBe('snow');
    store.remove('snow');
    expect(store.selected).toBeUndefined();
    store.remove('gone');
    expect(store.scene.layers).toEqual([]);
  });

  it('can be copied and moved', () => {
    store.duplicate('snow');
    expect(names()).toEqual(['photo', 'snow', 'Snow copy']);
    store.move('photo', 99);
    expect(names()).toEqual(['snow', 'Snow copy', 'photo']);
    store.move('photo', 0);
    expect(names()).toEqual(['photo', 'snow', 'Snow copy']);
  });

  it('have a name that says what they are', () => {
    expect(layerName(newLayer('snow', 's'))).toBe('Snow');
    expect(layerName(newLayer('text', 't', { settings: { text: 'Good\nnight' } }))).toBe('Good');
    expect(layerName(newLayer('picture', 'p', { mask: emptyMask() }))).toBe('Area');
    expect(layerName({ ...newLayer('snow', 's'), name: 'Blizzard' })).toBe('Blizzard');
  });
});

it('undoes a dragged slider in one step', () => {
  for (const v of [1.2, 1.3, 1.4]) store.setOne('photo', 'contrast', v);
  store.settle();
  store.setLook({ glow: 1 });
  store.undo();
  expect(byId('photo').settings.contrast).toBe(1.4);
  store.undo();
  expect(byId('photo').settings.contrast).toBe(1.1);
});

it('tells its listeners once per change', () => {
  let calls = 0;
  store.onChange(() => calls++);
  store.set('photo', { contrast: 2 });
  store.select('snow');
  store.select('snow');
  store.undo();
  expect(calls).toBe(3);
});
