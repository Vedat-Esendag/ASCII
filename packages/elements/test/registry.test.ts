import { describe, expect, it } from 'vitest';
import { applies, getElementDef, listElementDefs, resolveSettings, type Settings, type SettingSpec } from '../src/index';

const picture = getElementDef('picture');

const defaultsOf = (specs: Record<string, SettingSpec>): Settings =>
  Object.fromEntries(Object.entries(specs).map(([key, spec]) => [key, spec.default]));

describe('element settings', () => {
  it('clamps numbers to their range', () => {
    expect(resolveSettings(picture, { contrast: 99 }).contrast).toBe(3);
    expect(resolveSettings(picture, { contrast: -5 }).contrast).toBe(0.2);
    expect(resolveSettings(picture, { brightness: -2 }).brightness).toBe(-1);
    expect(resolveSettings(picture, { brightness: 0.25 }).brightness).toBe(0.25);
  });

  it('fills in defaults for settings that are missing', () => {
    const out = resolveSettings(picture, { contrast: 2 });
    expect(out.contrast).toBe(2);
    expect(out.brightness).toBe(picture.settings.brightness!.default);
    expect(out).toEqual({ ...defaultsOf(picture.settings), contrast: 2 });
  });

  it('refuses unknown settings with a clear message', () => {
    expect(() => resolveSettings(picture, { nope: 1 })).toThrow('"picture" has no setting "nope"');
  });

  it('refuses bad values with a clear message', () => {
    expect(() => resolveSettings(picture, { colors: 'Neon' })).toThrow(/must be one of: Original, One colour, Gradient/);
    expect(() => resolveSettings(picture, { ink: 'red' })).toThrow(/must be a hex color like #a1b2c3/);
    expect(() => resolveSettings(picture, { invert: 2 })).toThrow(/must be 0 or 1/);
    expect(() => resolveSettings(picture, { contrast: NaN })).toThrow(/must be a number/);
    expect(() => resolveSettings(picture, { words: 'x'.repeat(6001) })).toThrow(/at most 6000 characters/);
  });

  it('accepts short and long hex colours', () => {
    expect(resolveSettings(picture, { ink: '#abc' }).ink).toBe('#abc');
    expect(resolveSettings(picture, { ink: '#A1B2C3' }).ink).toBe('#A1B2C3');
  });

  it('applies a setting only when the setting it depends on has a matching value', () => {
    const set = picture.settings.set!;
    expect(applies(set, { style: 'Characters' })).toBe(true);
    expect(applies(set, { style: 'Words' })).toBe(false);
    expect(applies(picture.settings.brightness!, {})).toBe(true);
  });

  it('every element accepts its own defaults', () => {
    const defs = listElementDefs();
    expect(defs.length).toBeGreaterThan(0);
    for (const def of defs) {
      const defaults = defaultsOf(def.settings);
      expect(resolveSettings(def, defaults), def.id).toEqual(defaults);
    }
  });
});
