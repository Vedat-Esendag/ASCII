import { describe, expect, it } from 'vitest';
import { DEFAULT_LOOK, LOOKS, applyLook, boardLook, findLook, getElementDef, resolveSettings } from '../src/index';

const picture = getElementDef('picture');

describe('looks', () => {
  it('have unique names', () => {
    const names = LOOKS.map((p) => p.name);
    expect(names.every((n) => n.length > 0)).toBe(true);
    expect(new Set(names).size).toBe(LOOKS.length);
  });

  it('are found again from the settings they produce', () => {
    for (const preset of LOOKS) {
      expect(findLook(applyLook(preset), boardLook(preset))?.name).toBe(preset.name);
    }
  });

  it('are not found once a setting is changed by hand', () => {
    const settings = { ...applyLook(LOOKS.find((p) => p.name === 'Neon')!), contrast: 0.5 };
    expect(findLook(settings, null)).toBeUndefined();
  });

  it('give picture settings the picture element accepts unchanged', () => {
    for (const preset of LOOKS) {
      const settings = applyLook(preset);
      expect(resolveSettings(picture, settings), preset.name).toEqual(settings);
    }
  });

  it('keep the work settings and reset the look settings', () => {
    const neon = LOOKS.find((p) => p.name === 'Neon')!;
    const out = applyLook(neon, { motion: 'Water', amount: 0.9, words: 'hello', ink: '#ffffff' });
    expect(out.motion).toBe('Water');
    expect(out.amount).toBe(0.9);
    expect(out.words).toBe('hello');
    expect(out.ink).toBe(picture.settings.ink!.default);
  });

  it('do not change the settings they are given', () => {
    const current = { motion: 'Flow', amount: 0.4, style: 'Blocks' };
    const before = JSON.stringify(current);
    applyLook(LOOKS[2]!, current);
    expect(JSON.stringify(current)).toBe(before);
  });

  it('give a full board look, with the preset colours where it sets them', () => {
    expect(Object.keys(boardLook(LOOKS[0]!)).sort()).toEqual(Object.keys(DEFAULT_LOOK).sort());
    expect(boardLook(LOOKS[0]!)).toEqual(DEFAULT_LOOK);
    expect(boardLook(LOOKS.find((p) => p.name === 'Terminal')!).background).toBe('#020403');
  });
});
