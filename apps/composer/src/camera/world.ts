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

/** Names of the live pictures: you, and the room without you. */
export const YOU = 'you';
export const REST = 'room';

export const ROOM = 'Your room';
/** The worlds you can step into, and the look that suits you there. */
export const WORLDS: Record<string, string> = Object.fromEntries(
  Object.entries({
    Matrix: 'Terminal',
    'Starry night': 'Natural',
    Plasma: 'Neon',
    Ocean: 'Arctic',
    Embers: 'Sunset',
    Tunnel: 'Binary',
    Aurora: 'Arctic',
    'Winter night': 'Natural',
    Rain: 'Arctic',
    Fireflies: 'Amber',
    [ROOM]: 'Natural',
  }).filter(([name]) => name === ROOM || name in SCENES),
);
export const PLACES: string[] = Object.keys(WORLDS);

/** The world after this one. After the last comes the first. */
export const nextPlace = (place: string): string => PLACES[(PLACES.indexOf(place) + 1) % PLACES.length]!;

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

const sceneOf = (preset: LookPreset, layers: LayerFile[], cols: number, aspect: number): SceneFile => ({
  ...blankScene('Camera'),
  board: { cols, aspect },
  look: boardLook(preset),
  layers,
});

const shade = (color: string, by: number): string =>
  `#${[1, 3, 5].map((at) => Math.round(parseInt(color.slice(at, at + 2), 16) * by).toString(16).padStart(2, '0')).join('')}`;

const isDark = (color: string): boolean => parseInt(color.slice(1, 3), 16) < 100;

/** A live picture in a look. A face needs more shades than one ink on black gives, so there the ink gets darker ones too. */
function live(preset: LookPreset, asset: string): LayerFile {
  const settings = applyLook(preset, { motion: 'Still', steady: 0.6 });
  if (settings.colors === 'One colour' && isDark(boardLook(preset).background)) {
    const ink = String(settings.ink);
    Object.assign(settings, { colors: 'Gradient', low: shade(ink, 0.2), middle: shade(ink, 0.55), high: ink, fill: Math.max(0.45, Number(settings.fill)) });
  }
  return newLayer('picture', asset, { asset, settings: { ...settings, contrast: 1.35, brightness: -0.2 } });
}

/** Only you, or whatever picture stands in for you. */
export const youScene = (preset: LookPreset, cols = 46, aspect = 4 / 3): SceneFile => sceneOf(preset, [live(preset, YOU)], cols, aspect);

/** The world around you, without you. It goes on behind you. */
export function worldScene(preset: LookPreset, place: string, cols = 46, aspect = 4 / 3): SceneFile {
  const layers = place === ROOM ? [live(preset, REST)] : parseScene(SCENES[place]).layers.map((l, i) => ({ ...l, id: `${place}-${i}` }));
  return sceneOf(preset, layers, cols, aspect);
}
