import type { Element } from './util';

export interface NumberSpec {
  kind: 'number';
  label: string;
  default: number;
  min: number;
  max: number;
  step: number;
}

export interface ColorSpec {
  kind: 'color';
  label: string;
  default: string;
}

/** A pick from a fixed list of names. */
export interface ChoiceSpec {
  kind: 'choice';
  label: string;
  default: string;
  options: string[];
}

/** On or off. Stored as 1 or 0. */
export interface ToggleSpec {
  kind: 'toggle';
  label: string;
  default: number;
}

/** Free text, such as your own characters. */
export interface TextSpec {
  kind: 'text';
  label: string;
  default: string;
  maxLength: number;
}

export type SettingSpec = NumberSpec | ColorSpec | ChoiceSpec | ToggleSpec | TextSpec;
export type SettingValue = number | string;
export type Settings = Record<string, SettingValue>;

/** Extra inputs for building an element: named images supplied by the host page. */
export interface BuildContext {
  assets: Record<string, ImageLike>;
  /** Asset name the layer points at, if any. */
  layerAsset?: string;
}

/** Just what the photo element needs from an image: size and RGBA pixels. */
export interface ImageLike {
  width: number;
  height: number;
  data: Uint8ClampedArray | Uint8Array | number[];
  /**
   * Set this when the pixels change (a video or webcam frame). Photo layers
   * resample when it changes. Leave it out for a still picture.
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

export const text = (label: string, def: string, maxLength = 40): TextSpec => ({
  kind: 'text',
  label,
  default: def,
  maxLength,
});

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
