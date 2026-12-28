import { LOOKS } from '@ascii-scene-studio/elements';
import { CELL_ASPECT } from '@ascii-scene-studio/engine';
import { describe, expect, it } from 'vitest';
import { DETAILS, EMPTY, PLACES, ROOM, SHAPES, YOU, gridFor, worldScene } from '../src/camera/world';

describe('the grid of the camera page', () => {
  it('has the asked shape and about the asked number of characters', () => {
    for (const count of Object.values(DETAILS)) {
      for (const shape of Object.values(SHAPES).filter(Boolean)) {
        const { cols, rows } = gridFor(count, shape);
        expect((cols * CELL_ASPECT) / rows / shape).toBeCloseTo(1, 1);
        expect((cols * rows) / count).toBeCloseTo(1, 1);
      }
    }
  });

  it('is always even, so a video can be made of it', () => {
    for (let aspect = 0.4; aspect < 3; aspect += 0.07) {
      const { cols, rows } = gridFor(9000, aspect);
      expect([cols % 2, rows % 2]).toEqual([0, 0]);
    }
  });
});

describe('the scene of the camera page', () => {
  it('puts you in front of every place', () => {
    for (const place of PLACES) {
      const { layers } = worldScene(LOOKS[0]!, place);
      expect(layers.at(-1)).toMatchObject({ id: YOU, asset: YOU, element: 'picture' });
      expect(layers.length > 1).toBe(place !== ROOM && place !== EMPTY);
    }
  });
});
