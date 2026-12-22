import { blankScene, emptyMask, newLayer, sceneToJson } from '@ascii-scene-studio/elements';
import { expect, it } from 'vitest';
import { packScene, unpackScene } from '../src/link';

const scene = {
  ...blankScene('Søren’s night ✨'),
  layers: [
    newLayer('picture', 'p', { asset: 'sample:starry', settings: { style: 'Words', words: 'ночь' } }),
    newLayer('text', 't', { settings: { text: 'Hello\nworld' }, mask: { ...emptyMask(), feather: 0.2 } }),
  ],
};

it('packs a scene into a short address and back', async () => {
  const code = await packScene(scene);
  expect(code).toMatch(/^s=[\w-]+$/);
  expect(code.length).toBeLessThan(1500);
  expect(sceneToJson((await unpackScene(`#${code}`))!)).toEqual(JSON.parse(JSON.stringify(sceneToJson(scene))));
});

it('opens links from the first version', async () => {
  const old = { format: 'ascii-scene', version: 1, name: 'Old', layers: [{ element: 'snow', settings: { depth: 0.1, amount: 50 } }] };
  const opened = await unpackScene(`#scene=${btoa(JSON.stringify(old))}`);
  expect(opened).toMatchObject({ version: 2, name: 'Old', layers: [{ element: 'snow', settings: { amount: 50 } }] });
});

it('finds nothing in an ordinary address, and refuses a damaged link', async () => {
  expect(await unpackScene('')).toBeNull();
  expect(await unpackScene('#about')).toBeNull();
  expect(await unpackScene('#others=1')).toBeNull();
  await expect(unpackScene('#s=AAAA')).rejects.toThrow();
  await expect(unpackScene(`#${(await packScene(scene)).slice(0, -20)}`)).rejects.toThrow();
});
