import { describe, expect, it } from 'vitest';
import { buildScene, parseScene } from '../src/index';
import starry from '../../../scenes/starry-night.json';
import winter from '../../../scenes/winter-night.json';
import plasma from '../../../scenes/plasma.json';
import tunnel from '../../../scenes/tunnel.json';
import matrix from '../../../scenes/matrix.json';
import embers from '../../../scenes/embers.json';
import ocean from '../../../scenes/ocean.json';

describe('preset scenes', () => {
  const all = [
    ['winter night', winter],
    ['starry night', starry],
    ['plasma', plasma],
    ['tunnel', tunnel],
    ['matrix', matrix],
    ['embers', embers],
    ['ocean', ocean],
  ] as const;
  for (const [name, json] of all) {
    it(`${name} parses and builds`, () => {
      const file = parseScene(json);
      expect(file.layers.length).toBeGreaterThan(0);
      expect(() => buildScene(file)).not.toThrow();
    });
  }
});
