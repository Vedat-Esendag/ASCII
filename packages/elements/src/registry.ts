import type { GlyphSource, RGB } from '@ascii-scene-studio/engine';
import type { Paint } from './paint';
import type { Frame } from './picture/resample';
import type { Letterer } from './text';
import type { Element } from './util';

/** Where a setting belongs in the editor, and when it applies. */
export interface SpecBase {
  /** Heading the setting sits under. */
  group?: string;
  /** Only used when another setting has one of these values. */
  when?: { key: string; is: SettingValue[] };
}

export interface NumberSpec extends SpecBase {
  kind: 'number';
  label: string;
  default: number;
  min: number;
  max: number;
  step: number;
}

export interface ColorSpec extends SpecBase {
  kind: 'color';
  label: string;
  default: string;
}

/** A pick from a fixed list of names. */
export interface ChoiceSpec extends SpecBase {
  kind: 'choice';
  label: string;
  default: string;
  options: string[];
}

/** On or off. Stored as 1 or 0. */
export interface ToggleSpec extends SpecBase {
  kind: 'toggle';
  label: string;
  default: number;
}

/** Free text, such as your own characters. */
export interface TextSpec extends SpecBase {
  kind: 'text';
  label: string;
  default: string;
  maxLength: number;
  /** Long text, edited in a box with several lines. */
  long?: boolean;
}

export type SettingSpec = NumberSpec | ColorSpec | ChoiceSpec | ToggleSpec | TextSpec;
export type SettingValue = number | string;
export type Settings = Record<string, SettingValue>;

/** Everything around a layer that its element may need. */
export interface BuildContext {
  /** Pictures supplied by the host page, by name. */
  assets: Record<string, ImageLike>;
  /** Asset name the layer points at, if any. */
  layerAsset?: string;
  /** How pictures sit in the artboard. */
  frame: Frame;
  /** The artboard's background. */
  ground: RGB;
  /** Measures the ink of characters. */
  glyphs: GlyphSource;
  /** Draws big lettering. Missing where there is no canvas. */
  letterer?: Letterer;
  /** Strength per cell, when the layer has a mask. */
  mask?: (cols: number, rows: number) => Float32Array;
  /** Characters placed by hand on this layer. */
  paint?: Paint;
}

/** Just what a picture layer needs from an image: size and RGBA pixels. */
export interface ImageLike {
  width: number;
  height: number;
  data: Uint8ClampedArray | Uint8Array | number[];
  /**
   * Set this when the pixels change (a video or webcam frame). Picture layers
   * sample again when it changes. Leave it out for a still picture.
   */
  version?: number;
}

/** Describes an element: what it's called, what it can be tuned by, and how to build it. */
export interface ElementDef {
  id: string;
  name: string;
  settings: Record<string, SettingSpec>;
  create: (settings: Settings, ctx: BuildContext) => Element;
}

export const num = (label: string, def: number, min: number, max: number, step = 0.01): NumberSpec => ({
  kind: 'number',
  label,
  default: def,
  min,
  max,
  step,
});

export const color = (label: string, def: string): ColorSpec => ({ kind: 'color', label, default: def });

export const choice = (label: string, def: string, options: string[]): ChoiceSpec => ({
  kind: 'choice',
  label,
  default: def,
  options,
});

export const toggle = (label: string, def: boolean): ToggleSpec => ({
  kind: 'toggle',
  label,
  default: def ? 1 : 0,
});

export const text = (label: string, def: string, maxLength = 40, long = false): TextSpec => ({
  kind: 'text',
  label,
  default: def,
  maxLength,
  ...(long ? { long } : {}),
});

/** Puts settings under a heading. */
export const group = <T extends Record<string, SettingSpec>>(name: string, specs: T): T =>
  Object.fromEntries(Object.entries(specs).map(([key, spec]) => [key, { ...spec, group: name }])) as T;

/** Marks a setting as only used when another setting has one of these values. */
export const when = <T extends SettingSpec>(key: string, is: SettingValue[], spec: T): T => ({ ...spec, when: { key, is } });

/** Whether a setting has any effect with the current values. */
export function applies(spec: SettingSpec, values: Settings): boolean {
  return !spec.when || spec.when.is.includes(values[spec.when.key]!);
}

const registry = new Map<string, ElementDef>();

export function defineElement(def: ElementDef): ElementDef {
  if (registry.has(def.id)) throw new Error(`Element "${def.id}" is already defined`);
  registry.set(def.id, def);
  return def;
}

export function getElementDef(id: string): ElementDef {
  const def = registry.get(id);
  if (!def) throw new Error(`Unknown element "${id}"`);
  return def;
}

export function listElementDefs(): ElementDef[] {
  return [...registry.values()];
}

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/**
 * Checks `input` against an element's settings. Numbers are clamped to their
 * range, colors must be hex, and unknown keys are rejected. Missing keys get
 * their defaults.
 */
export function resolveSettings(def: ElementDef, input: Settings = {}): Settings {
  for (const key of Object.keys(input)) {
    if (!Object.hasOwn(def.settings, key)) throw new Error(`"${def.id}" has no setting "${key}"`);
  }
  const out: Settings = {};
  for (const [key, spec] of Object.entries(def.settings)) {
    const raw = input[key] ?? spec.default;
    if (spec.kind === 'number') {
      if (typeof raw !== 'number' || !Number.isFinite(raw)) {
        throw new Error(`"${def.id}.${key}" must be a number`);
      }
      out[key] = Math.min(spec.max, Math.max(spec.min, raw));
    } else if (spec.kind === 'choice') {
      if (typeof raw !== 'string' || !spec.options.includes(raw)) {
        throw new Error(`"${def.id}.${key}" must be one of: ${spec.options.join(', ')}`);
      }
      out[key] = raw;
    } else if (spec.kind === 'toggle') {
      if (raw !== 0 && raw !== 1) throw new Error(`"${def.id}.${key}" must be 0 or 1`);
      out[key] = raw;
    } else if (spec.kind === 'text') {
      if (typeof raw !== 'string' || raw.length > spec.maxLength) {
        throw new Error(`"${def.id}.${key}" must be text of at most ${spec.maxLength} characters`);
      }
      out[key] = raw;
    } else {
      if (typeof raw !== 'string' || !HEX.test(raw)) {
        throw new Error(`"${def.id}.${key}" must be a hex color like #a1b2c3`);
      }
      out[key] = raw;
    }
  }
  return out;
}
