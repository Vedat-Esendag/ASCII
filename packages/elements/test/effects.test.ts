import { CharGrid } from '@ascii-scene-studio/engine';
import { describe, expect, it } from 'vitest';
import { buildScene, listElementDefs, parseScene, type Element, type SettingSpec, type SettingValue, type Settings } from '../src/index';
import { frame, same, steps, visible } from './helpers';

const NEEDS_SOMETHING = ['picture', 'text', 'paint'];
const effects = listElementDefs()
  .filter((def) => !NEEDS_SOMETHING.includes(def.id))
  .map((def) => def.id);

const effect = (element: string, settings: Settings = {}): Element =>
  buildScene(parseScene({ format: 'ascii-scene', version: 2, name: 'Test', layers: [{ element, settings }] }));

/** Two values that should look different. */
function ends(spec: SettingSpec): [SettingValue, SettingValue] {
  if (spec.kind === 'number') return [spec.min, spec.max];
  if (spec.kind === 'toggle') return [0, 1];
  if (spec.kind === 'choice') return [spec.options[0]!, spec.options[1]!];
  return spec.kind === 'color' ? ['#ff0000', '#00ff00'] : ['a', 'b'];
}

it('has a good number of effects', () => {
  expect(effects.length).toBeGreaterThanOrEqual(12);
});

describe.each(effects)('%s', (id) => {
  it('shows something, and the same thing at the same moment', () => {
    const element = effect(id);
    const later = frame(element, 60, 26, 3.7);
    expect(visible(later)).toBeGreaterThan(20);
    frame(element, 60, 26, 9);
    expect(same(frame(element, 60, 26, 3.7), later)).toBe(true);
    expect(same(frame(effect(id), 60, 26, 3.7), later)).toBe(true);
  });

  it('copes with any size', () => {
    for (const [cols, rows] of [[0, 0], [1, 1], [2, 60], [200, 3]] as const) {
      expect(() => frame(effect(id), cols, rows, 1.3)).not.toThrow();
    }
  });

  it('goes round without a cut', () => {
    const changes = steps(effect(id), 60, 26, 5, 60);
    const back = changes.pop()!;
    expect(back).toBeLessThanOrEqual(Math.max(...changes) * 1.3 + 1e-6);
  });

  it('has no control without an effect', () => {
    const { settings } = listElementDefs().find((def) => def.id === id)!;
    for (const [key, spec] of Object.entries(settings)) {
      const [a, b] = ends(spec).map((value) => effect(id, { [key]: value }));
      const differs = [0.6, 2.5, 4.1].some((time) => !same(frame(a!, 60, 26, time), frame(b!, 60, 26, time)));
      expect(differs, key).toBe(true);
    }
  });
});

it('moves over time, apart from the moon and the mountains', () => {
  const quiet = effects.filter((id) => {
    const element = effect(id);
    const [a, b]: CharGrid[] = [frame(element, 60, 26, 1), frame(element, 60, 26, 2)];
    return same(a!, b!);
  });
  expect(quiet.sort()).toEqual(['moon', 'mountains']);
  expect(quiet.every((id) => effect(id).still)).toBe(true);
});
