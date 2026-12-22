import {
  CharGrid,
  flatShapes,
  hex,
  type GlyphSource,
  type RGB,
  type RenderSettings,
  type Tick,
} from '@ascii-scene-studio/engine';
import { maskWeights, packMask, unpackMask, type Mask } from './mask';
import { packPaint, unpackPaint, type Paint } from './paint';
import { boardAspect, DEFAULT_FRAME, windowFor, type Frame, type Window } from './picture/resample';
import { getElementDef, resolveSettings, type ImageLike, type Settings } from './registry';
import { applyReveal, REVEALS, type Reveal, type RevealName } from './reveal';
import type { Letterer } from './text';
import type { Element } from './util';

export type Blend = 'normal' | 'add';

export interface LayerFile {
  /** Unique in the scene. */
  id: string;
  /** Name chosen by the person. Without one, the element's name is shown. */
  name?: string;
  element: string;
  /** Name of an image the host supplies, for picture layers. */
  asset?: string;
  settings: Settings;
  opacity: number;
  blend: Blend;
  visible: boolean;
  /** Where the layer shows. Everywhere, if left out. */
  mask?: Mask;
  /** Characters placed by hand, for drawing layers. */
  paint?: Paint;
}

/** The size and shape of the picture being made. */
export interface Board {
  /** Characters across. Rows follow from the shape. */
  cols: number;
  /** Width / height. */
  aspect: number;
}

/** How the finished characters are shown. */
export interface Look {
  background: string;
  glow: number;
  vignette: number;
  scanlines: number;
  /** Name of a font the host knows. */
  font: string;
  weight: number;
}

export interface SceneFile {
  format: 'ascii-scene';
  version: 2;
  name: string;
  board: Board;
  /** How pictures sit in the board. */
  frame: Frame;
  look: Look;
  /** Seconds until everything repeats. */
  loop: number;
  /** How strongly pictures move with a soundtrack, 0..1. */
  pulse: number;
  reveal: Reveal;
  /** From back to front. */
  layers: LayerFile[];
}

export const DEFAULT_LOOK: Look = {
  background: '#050506',
  glow: 0.45,
  vignette: 0,
  scanlines: 0,
  font: 'JetBrains Mono',
  weight: 400,
};

/** A scene with nothing in it. */
export const blankScene = (name = 'Untitled'): SceneFile => ({
  format: 'ascii-scene',
  version: 2,
  name,
  board: { cols: 160, aspect: 16 / 9 },
  frame: { ...DEFAULT_FRAME },
  look: { ...DEFAULT_LOOK },
  loop: 6,
  pulse: 0.6,
  reveal: { type: 'None', seconds: 2 },
  layers: [],
});

/** A layer with default settings. */
export function newLayer(element: string, id: string, more: Partial<LayerFile> = {}): LayerFile {
  return {
    id,
    element,
    opacity: 1,
    blend: 'normal',
    visible: true,
    ...more,
    settings: resolveSettings(getElementDef(element), more.settings ?? {}),
  };
}

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);

function number(from: Json, key: string, fallback: number, min: number, max: number, where: string): number {
  const v = from[key] ?? fallback;
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`${where} "${key}" must be a number`);
  return Math.min(max, Math.max(min, v));
}

function part(json: Json, key: string): Json {
  const v = json[key] ?? {};
  if (!isObject(v)) throw new Error(`Scene "${key}" must be an object`);
  return v;
}

/**
 * Checks a scene file and fills in defaults. Throws with a message that names
 * the problem, so a bad file fails before anything draws. Files from version 1
 * are converted.
 */
export function parseScene(json: unknown): SceneFile {
  if (!isObject(json)) throw new Error('Scene must be an object');
  if (json.format !== 'ascii-scene') throw new Error('Not an ASCII scene file (format must be "ascii-scene")');
  if (json.version === 1) json = fromVersion1(json);
  if (!isObject(json) || json.version !== 2) throw new Error(`Unsupported scene version ${String((json as Json).version)}`);
  if (typeof json.name !== 'string' || json.name.trim() === '') throw new Error('Scene needs a name');
  if (!Array.isArray(json.layers)) throw new Error('Scene "layers" must be a list');

  const board = part(json, 'board');
  const frame = part(json, 'frame');
  const look = part(json, 'look');
  const reveal = part(json, 'reveal');
  const background = look.background ?? DEFAULT_LOOK.background;
  if (typeof background !== 'string') throw new Error('Scene background must be a hex color');
  hex(background); // throws when it isn't one
  const type = reveal.type ?? 'None';
  if (!REVEALS.includes(type as RevealName)) throw new Error(`Scene reveal must be one of: ${REVEALS.join(', ')}`);

  const layers = json.layers.map((raw, i) => parseLayer(raw, i));
  const ids = new Set<string>();
  for (const layer of layers) {
    while (ids.has(layer.id)) layer.id += '-';
    ids.add(layer.id);
  }

  return {
    format: 'ascii-scene',
    version: 2,
    name: json.name.slice(0, 120),
    board: {
      cols: Math.round(number(board, 'cols', 160, 16, 480, 'Scene')),
      aspect: number(board, 'aspect', 16 / 9, 0.2, 5, 'Scene'),
    },
    frame: {
      fit: frame.fit === 'contain' ? 'contain' : 'cover',
      zoom: number(frame, 'zoom', 1, 0.2, 20, 'Scene'),
      x: number(frame, 'x', 0, -1, 1, 'Scene'),
      y: number(frame, 'y', 0, -1, 1, 'Scene'),
    },
    look: {
      background,
      glow: number(look, 'glow', DEFAULT_LOOK.glow, 0, 3, 'Scene'),
      vignette: number(look, 'vignette', DEFAULT_LOOK.vignette, 0, 1, 'Scene'),
      scanlines: number(look, 'scanlines', DEFAULT_LOOK.scanlines, 0, 1, 'Scene'),
      font: typeof look.font === 'string' ? look.font.slice(0, 60) : DEFAULT_LOOK.font,
      weight: number(look, 'weight', DEFAULT_LOOK.weight, 100, 900, 'Scene'),
    },
    loop: number(json, 'loop', 6, 1, 600, 'Scene'),
    pulse: number(json, 'pulse', 0.6, 0, 1, 'Scene'),
    reveal: { type: type as RevealName, seconds: number(reveal, 'seconds', 2, 0.2, 10, 'Scene') },
    layers,
  };
}

function parseLayer(raw: unknown, index: number): LayerFile {
  const where = `layer ${index + 1}`;
  if (!isObject(raw)) throw new Error(`${where} must be an object`);
  if (typeof raw.element !== 'string') throw new Error(`${where} needs an "element" id`);
  const def = getElementDef(raw.element);

  const opacity = raw.opacity ?? 1;
  if (typeof opacity !== 'number' || !(opacity >= 0 && opacity <= 1)) {
    throw new Error(`${where}: opacity must be a number from 0 to 1`);
  }
  const blend = raw.blend ?? 'normal';
  if (blend !== 'normal' && blend !== 'add') throw new Error(`${where}: blend must be "normal" or "add"`);
  const visible = raw.visible ?? true;
  if (typeof visible !== 'boolean') throw new Error(`${where}: visible must be true or false`);
  if (raw.settings !== undefined && !isObject(raw.settings)) throw new Error(`${where}: settings must be an object`);
  if (raw.asset !== undefined && typeof raw.asset !== 'string') throw new Error(`${where}: asset must be a name`);

  const layer: LayerFile = {
    id: typeof raw.id === 'string' && raw.id ? raw.id.slice(0, 40) : `layer-${index + 1}`,
    element: raw.element,
    settings: resolveSettings(def, (raw.settings ?? {}) as Settings),
    opacity,
    blend,
    visible,
  };
  if (typeof raw.asset === 'string') layer.asset = raw.asset;
  if (typeof raw.name === 'string' && raw.name.trim()) layer.name = raw.name.slice(0, 60);
  if (raw.mask !== undefined) {
    if (!isObject(raw.mask) || typeof raw.mask.data !== 'string') throw new Error(`${where}: mask is damaged`);
    layer.mask = {
      data: unpackMask(raw.mask.data),
      feather: number(raw.mask, 'feather', 0.08, 0, 1, where),
      invert: raw.mask.invert === true,
    };
  }
  if (raw.paint !== undefined) layer.paint = unpackPaint(raw.paint);
  return layer;
}

/** The scene as plain JSON, ready to save. {@link parseScene} reads it back. */
export function sceneToJson(file: SceneFile): Json {
  return {
    ...file,
    layers: file.layers.map(({ mask, paint, ...layer }) => ({
      ...layer,
      ...(mask ? { mask: { ...mask, data: packMask(mask.data) } } : {}),
      ...(paint ? { paint: packPaint(paint) } : {}),
    })),
  };
}

/** Old files had no board or look, and gave every layer a depth. Now the order of the layers decides. */
function fromVersion1(json: Json): Json {
  const { layers } = json;
  return {
    ...json,
    version: 2,
    look: { background: '#020403', glow: 0.8, vignette: 0.35 },
    layers: Array.isArray(layers)
      ? layers.map((raw) => {
          if (!isObject(raw) || !isObject(raw.settings ?? {})) return raw;
          const { depth: _depth, ...settings } = (raw.settings ?? {}) as Settings;
          if (raw.element !== 'photo' && raw.element !== 'ascii-image') return { ...raw, settings };
          return { ...raw, element: 'picture', settings: oldPicture(raw.element, settings) };
        })
      : layers,
  };
}

function oldPicture(element: string, s: Settings): Settings {
  const contrast: Settings = typeof s.contrast === 'number' ? { contrast: s.contrast } : {};
  if (element === 'photo') return { ...contrast, motion: 'Shimmer', amount: Number(s.alive ?? 0.4) };
  const sets: Record<string, string> = { Classic: 'Classic', Blocks: 'Shades', Letters: 'Letters', Dots: 'Circles', Binary: 'Binary' };
  const out: Settings = {
    ...contrast,
    set: s.characters === 'Custom' ? 'Custom' : (sets[String(s.characters)] ?? 'Classic'),
    custom: String(s.custom ?? ''),
    brightness: Number(s.brightness ?? 0),
    invert: Number(s.invert ?? 0),
    edges: Number(s.edges ?? 0),
    dither: Number(s.dither ?? 0),
  };
  if (s.colors === 'mono') Object.assign(out, { colors: 'One colour', ink: String(s.monoColor ?? '#7cffb2') });
  return out;
}

/** The renderer settings for a scene's look. The preview and every export use this. */
export const renderSettings = (look: Look): Partial<RenderSettings> => ({
  background: hex(look.background),
  glow: look.glow,
  vignette: look.vignette,
  scanlines: look.scanlines,
});

/** What the host page supplies. */
export interface SceneEnv {
  /** Pictures by the names used in `asset`. */
  assets?: Record<string, ImageLike>;
  /** Measures characters. Without it, characters are taken to be in order from light to dark. */
  glyphs?: GlyphSource;
  /** Draws big lettering. */
  letterer?: Letterer;
  /** Pass the same one each time while a scene is being edited, so layers that didn't change are kept. */
  cache?: LayerCache;
}

/** Built layers by id, with everything they were built from. */
export type LayerCache = Map<string, { from: unknown[]; built: BuiltLayer }>;

/** The picture that masks are drawn over: the backmost one that's loaded. */
export function basePicture(file: SceneFile, assets: Record<string, ImageLike>): ImageLike | undefined {
  for (const layer of file.layers) {
    const image = layer.asset !== undefined ? assets[layer.asset] : undefined;
    if (image && image.width > 0) return image;
  }
  return undefined;
}

/** The part of the base picture that a grid shows. Without a picture, masks lie on the board itself. */
export function contentWindow(file: SceneFile, assets: Record<string, ImageLike>, cols: number, rows: number): Window {
  const base = basePicture(file, assets);
  return base ? windowFor(file.frame, base.width / base.height, boardAspect(cols, rows)) : { x: 0, y: 0, w: 1, h: 1 };
}

interface BuiltLayer {
  draw: Element;
  mask?: (cols: number, rows: number) => Float32Array;
}

function buildLayer(l: LayerFile, file: SceneFile, env: SceneEnv, assets: Record<string, ImageLike>): BuiltLayer {
  let weights: Float32Array | null = null;
  let size = '';
  const mask = l.mask
    ? (cols: number, rows: number): Float32Array => {
        // Live pictures only know their shape once they play, so it's part of the key.
        const view = contentWindow(file, assets, cols, rows);
        const key = [cols, rows, view.x, view.y, view.w, view.h].join();
        if (!weights || key !== size) weights = maskWeights(l.mask!, cols, rows, view);
        size = key;
        return weights;
      }
    : undefined;
  const draw = getElementDef(l.element).create(l.settings, {
    assets,
    layerAsset: l.asset,
    frame: file.frame,
    ground: hex(file.look.background),
    glyphs: env.glyphs ?? flatShapes,
    letterer: env.letterer,
    mask,
    paint: l.paint,
  });
  return { draw, mask };
}

/**
 * Turns a parsed scene into one drawable element. Hidden layers are dropped.
 * The same function draws the preview and every export.
 */
export function buildScene(file: SceneFile, env: SceneEnv = {}): Element {
  const assets = env.assets ?? {};
  const ground = hex(file.look.background);
  const base = basePicture(file, assets);
  const layers = file.layers
    .filter((l) => l.visible && l.opacity > 0)
    .map((l) => {
      const image = l.asset !== undefined ? assets[l.asset] : undefined;
      const from = [l.element, l.settings, l.mask, l.paint, image, base, file.frame, file.look.background, env.glyphs, env.letterer];
      const known = env.cache?.get(l.id);
      const built = known?.from.every((v, i) => v === from[i]) ? known.built : buildLayer(l, file, env, assets);
      env.cache?.set(l.id, { from, built });
      // Pictures meet themselves at the end of the loop without help.
      return { ...built, opacity: l.opacity, blend: l.blend, loops: l.element === 'picture' };
    });

  let scratch: CharGrid | null = null;

  const draw: Element = (grid: CharGrid, now: Tick): void => {
    const tick = now.level ? { ...now, level: now.level * file.pulse } : now;
    if (!scratch || scratch.cols !== grid.cols || scratch.rows !== grid.rows || scratch.charset !== grid.charset) {
      scratch = new CharGrid(grid.cols, grid.rows, grid.charset);
    }
    let first = true;
    for (const layer of layers) {
      const weights = layer.mask?.(grid.cols, grid.rows);
      const loop = tick.loop;
      // Effects such as snow don't repeat by themselves. Near the end, the start of the loop fades in over them.
      const seam = !layer.draw.still && !layer.loops && loop ? Math.min(1.5, loop / 4) : 0;
      const next = seam > 0 ? Math.max(0, (tick.time - (loop! - seam)) / seam) : 0;
      if (first && !weights && next === 0 && layer.opacity >= 1 && layer.blend === 'normal') {
        layer.draw(grid, tick);
        first = false;
        continue;
      }
      first = false;
      scratch.clear();
      layer.draw(scratch, tick);
      composite(grid, scratch, layer.opacity * (1 - next), layer.blend, ground, weights);
      if (next > 0) {
        scratch.clear();
        layer.draw(scratch, { ...tick, time: tick.time - loop! });
        composite(grid, scratch, layer.opacity * next, layer.blend, ground, weights);
      }
    }
    applyReveal(grid, scratch, file.reveal, ground, tick);
  };
  draw.still = layers.every((l) => l.draw.still) && file.reveal.type === 'None';
  return draw;
}

/** Decides which of two characters shows while one fades into the other. An even, fixed pattern. */
const toss = (x: number, y: number): number => {
  const v = 0.06711056 * x + 0.00583715 * y;
  const f = 52.9829189 * (v - Math.floor(v));
  return f - Math.floor(f);
};

/** Puts a layer's cells onto the grid. Later layers go in front. */
export function composite(
  target: CharGrid,
  src: CharGrid,
  opacity: number,
  blend: Blend,
  ground: RGB,
  weights?: Float32Array,
): void {
  const back = [ground.r * 255, ground.g * 255, ground.b * 255];
  const n = target.cols * target.rows;
  for (let i = 0; i < n; i++) {
    const w = weights ? opacity * weights[i]! : opacity;
    if (w <= 0.004) continue;
    const c = i * 4;
    const over = src.cells[c]! | (src.cells[c + 1]! << 8);
    const cover = src.fills[c + 3]! / 255;
    if (over === 0 && cover === 0) continue;
    const under = target.cells[c]! | (target.cells[c + 1]! << 8);
    const overLight = src.cells[c + 2]! / 255;
    const underLight = target.cells[c + 2]! / 255;
    const has = target.fills[c + 3]! / 255;

    let glyph = under;
    if (blend === 'add') {
      // Light on light: colours add up, and the brighter character shows.
      let a = 0;
      let b = 0;
      for (let k = 0; k < 3; k++) {
        const s = src.colors[c + k]! * overLight * w;
        const t = under ? target.colors[c + k]! * underLight : 0;
        a += s;
        b += t;
        const seen = under ? t : target.fills[c + k]! * has;
        if (over) target.colors[c + k] = Math.min(255, seen + s);
        else if (under) target.colors[c + k] = t;
        target.fills[c + k] = Math.min(255, target.fills[c + k]! + src.fills[c + k]! * cover * w);
      }
      target.fills[c + 3] = Math.max(target.fills[c + 3]!, Math.round(src.fills[c + 3]! * w));
      if (over && (!under || a > b)) glyph = over;
    } else {
      const a = cover * w;
      const out = a + has * (1 - a);
      const show = 1 - a; // how much of what's underneath still shows
      const hidden = !over && under && (a > 0.996 || show < toss(i % target.cols, Math.floor(i / target.cols)));
      if (over) {
        if (!under || w >= 0.996 || w > toss(i % target.cols, Math.floor(i / target.cols))) glyph = over;
      } else if (hidden) glyph = 0;
      for (let k = 0; k < 3; k++) {
        const fillUnder = target.fills[c + k]! * has + back[k]! * (1 - has);
        const inkUnder = under ? target.colors[c + k]! * underLight : fillUnder;
        if (over) target.colors[c + k] = inkUnder + (src.colors[c + k]! * overLight - inkUnder) * w;
        else target.colors[c + k] = inkUnder + (src.fills[c + k]! - inkUnder) * a;
        if (out > 0) {
          target.fills[c + k] = (src.fills[c + k]! * a + target.fills[c + k]! * has * (1 - a)) / out;
        }
      }
      target.fills[c + 3] = Math.round(out * 255);
    }
    target.cells[c] = glyph & 255;
    target.cells[c + 1] = glyph >> 8;
    target.cells[c + 2] = 255;
  }
}
