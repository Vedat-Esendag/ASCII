import { describe, expect, it } from 'vitest';
import { buildScene, parseScene, type SceneFile } from '../src/index';
import { frame, image, visible } from './helpers';

const files: Record<string, unknown> = import.meta.glob('../../../scenes/**/*.json', { eager: true, import: 'default' });
const samples = Object.keys(import.meta.glob('../../../apps/composer/public/samples/*.jpg')).map((path) => /(\w+)\.jpg$/.exec(path)![1]!);
const scenes: [string, SceneFile][] = Object.entries(files).map(([path, json]) => [path.split('/scenes/')[1]!, parseScene(json)]);

it('there are scenes and pieces to start from, each with its own name', () => {
  expect(scenes.length).toBeGreaterThanOrEqual(15);
  expect(new Set(scenes.map(([, s]) => s.name)).size).toBe(scenes.length);
});

describe.each(scenes)('%s', (_path, scene) => {
  it('uses the current file format', () => {
    expect((files[`../../../scenes/${_path}`] as { version: number }).version).toBe(2);
  });

  it('points at pictures that exist', () => {
    for (const { asset } of scene.layers) if (asset !== undefined) expect(samples).toContain(asset.replace('sample:', ''));
  });

  it('fills a good part of the board', () => {
    const picture = image(60, 40, (u, v) => (u + v) / 2);
    const assets = Object.fromEntries(scene.layers.flatMap(({ asset }) => (asset === undefined ? [] : [[asset, picture]])));
    const grid = frame(buildScene(scene, { assets }), 60, 30, scene.loop / 2, scene.loop);
    expect(visible(grid)).toBeGreaterThan(60 * 30 * 0.15);
  });
});
