import { describe, expect, it } from 'vitest';
import { buildScene, parseScene } from '../src/index';
import starry from '../../../scenes/starry-night.json';
import winter from '../../../scenes/winter-night.json';

describe('preset scenes', () => {
  for (const [name, json] of [['winter night', winter], ['starry night', starry]] as const) {
    it(`${name} parses and builds`, () => {
      const file = parseScene(json);
      expect(file.layers.length).toBeGreaterThan(0);
      expect(() => buildScene(file)).not.toThrow();
    });
  }
});
