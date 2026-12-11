import { CharGrid, type CodePanel, type Tick } from '@ascii-scene-studio/engine';
import { getElementDef, resolveSettings, type Settings } from './registry';
import type { Element } from './util';

export type Blend = 'normal' | 'add';

export interface LayerFile {
  element: string;
  settings: Settings;
  opacity: number;
  blend: Blend;
  visible: boolean;
}

export interface SceneFile {
  format: 'ascii-scene';
  version: 1;
  name: string;
  layers: LayerFile[];
  /** Optional scrolling code panel for exports. */
  codePanel?: CodePanel;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Checks a scene file and fills in defaults. Throws with a message that names
 * the problem, so a bad file fails before anything draws.
 */
export function parseScene(json: unknown): SceneFile {
  if (!isObject(json)) throw new Error('Scene must be an object');
  if (json.format !== 'ascii-scene') throw new Error('Not an ASCII scene file (format must be "ascii-scene")');
  if (json.version !== 1) throw new Error(`Unsupported scene version ${String(json.version)}`);
  if (typeof json.name !== 'string' || json.name.trim() === '') throw new Error('Scene needs a name');
  if (!Array.isArray(json.layers)) throw new Error('Scene "layers" must be a list');

  const scene: SceneFile = {
    format: 'ascii-scene',
    version: 1,
    name: json.name,
    layers: json.layers.map((raw, i) => parseLayer(raw, i)),
  };
  if (json.codePanel !== undefined) scene.codePanel = parseCodePanel(json.codePanel);
  return scene;
}

function parseCodePanel(raw: unknown): CodePanel {
  if (!isObject(raw)) throw new Error('codePanel must be an object');
  if (typeof raw.text !== 'string') throw new Error('codePanel needs a "text" string');
  const speed = raw.speed ?? 4;
  if (typeof speed !== 'number' || !(speed >= 0 && speed <= 20)) throw new Error('codePanel speed must be 0 to 20');
  const height = raw.height ?? 0.25;
  if (typeof height !== 'number' || !(height >= 0.1 && height <= 0.5)) throw new Error('codePanel height must be 0.1 to 0.5');
  return { text: raw.text, speed, height };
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

  return {
    element: raw.element,
    settings: resolveSettings(def, (raw.settings ?? {}) as Settings),
    opacity,
    blend,
    visible,
  };
}

/** Turns a parsed scene into one drawable element. Hidden layers are dropped. */
export function buildScene(file: SceneFile): Element {
  const layers = file.layers
    .filter((l) => l.visible && l.opacity > 0)
    .map((l) => ({
      draw: getElementDef(l.element).create(l.settings),
      opacity: l.opacity,
      blend: l.blend,
    }));

  // Layers that need a separate pass draw into this scratch grid first.
  let scratch: CharGrid | null = null;

  return (grid: CharGrid, tick: Tick): void => {
    for (const layer of layers) {
      if (layer.opacity >= 1 && layer.blend === 'normal') {
        layer.draw(grid, tick);
        continue;
      }
      if (!scratch || scratch.cols !== grid.cols || scratch.rows !== grid.rows) {
        scratch = new CharGrid(grid.cols, grid.rows, grid.charset);
      }
      scratch.clear();
      layer.draw(scratch, tick);
      composite(grid, scratch, layer.opacity, layer.blend);
    }
  };
}

/** Puts a layer's cells onto the target: normal layers obey depth; add layers stack their light onto what's there. */
function composite(target: CharGrid, src: CharGrid, opacity: number, blend: Blend): void {
  for (let y = 0; y < src.rows; y++) {
    for (let x = 0; x < src.cols; x++) {
      const s = src.get(x, y);
      if (!s || s.char === ' ') continue;
      const brightness = s.brightness * opacity;
      const t = target.get(x, y);

      if (blend === 'normal' || !t || t.char === ' ') {
        target.set(x, y, s.char, s.color, brightness, s.depth);
        continue;
      }
      // Add: keep the nearer character, and sum the light.
      const color = {
        r: Math.min(1, t.color.r + s.color.r * opacity),
        g: Math.min(1, t.color.g + s.color.g * opacity),
        b: Math.min(1, t.color.b + s.color.b * opacity),
      };
      target.set(x, y, t.char, color, Math.max(t.brightness, brightness), Math.min(t.depth, s.depth));
    }
  }
}
