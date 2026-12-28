import { CELL_ASPECT, rowsFor } from '@ascii-scene-studio/engine';
import {
  applyLook,
  blankScene,
  boardLook,
  newLayer,
  parseScene,
  type LayerFile,
  type LookPreset,
  type SceneFile,
} from '@ascii-scene-studio/elements';
import { SCENES } from '../samples';

/** The picture everyone sees themselves in, by the name that scenes use for it. */
export const YOU = 'you';

export const ROOM = 'Your room';
export const EMPTY = 'Nothing';
/** Where you can be. Every place but your room needs you cut out of it first. */
export const PLACES: string[] = [ROOM, EMPTY, 'Starry night', 'Aurora', 'Ocean', 'Winter night', 'Fireflies', 'Rain', 'Matrix', 'Tunnel'].filter(
  (name) => name === ROOM || name === EMPTY || name in SCENES,
);

/** About how many characters fill the picture, whatever its shape. */
export const DETAILS: Record<string, number> = { Coarse: 4200, Medium: 9000, Fine: 17000 };

/** Width / height. 0 fills the window. */
export const SHAPES: Record<string, number> = { Window: 0, 'Tall 9:16': 9 / 16, 'Square 1:1': 1, 'Wide 16:9': 16 / 9 };

const even = (n: number): number => Math.max(8, Math.round(n / 2) * 2);

/** Columns and rows for a number of characters in a shape. Both are even, because videos need an even number of pixels. */
export function gridFor(count: number, aspect: number): { cols: number; rows: number } {
  const cols = even(Math.sqrt((count * aspect) / CELL_ASPECT));
  return { cols, rows: even(rowsFor(cols, aspect)) };
}

const placeLayers = (place: string): LayerFile[] =>
  place === ROOM || place === EMPTY ? [] : parseScene(SCENES[place]).layers.map((l, i) => ({ ...l, id: `${place}-${i}` }));

/** The scene to draw: a place, with you in front of it. */
export function worldScene(preset: LookPreset, place: string, cols = 46, aspect = 4 / 3): SceneFile {
  const settings = applyLook(preset, { motion: 'Still', steady: 0.6 });
  return {
    ...blankScene('Camera'),
    board: { cols, aspect },
    look: boardLook(preset),
    layers: [...placeLayers(place), newLayer('picture', YOU, { asset: YOU, settings })],
  };
}
