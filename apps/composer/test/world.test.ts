import { LOOKS } from '@ascii-scene-studio/elements';
import { CELL_ASPECT } from '@ascii-scene-studio/engine';
import { describe, expect, it } from 'vitest';
import { DETAILS, PLACES, REST, ROOM, SHAPES, WORLDS, YOU, gridFor, nextPlace, worldScene, youScene } from '../src/camera/world';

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

describe('the scenes of the camera page', () => {
  it('keep you out of the world, so it can break without you', () => {
    expect(youScene(LOOKS[0]!).layers).toMatchObject([{ id: YOU, asset: YOU, element: 'picture' }]);
    for (const place of PLACES) {
      const { layers } = worldScene(LOOKS[0]!, place);
      expect(layers.length).toBeGreaterThan(0);
      expect(layers.some((l) => l.asset === YOU)).toBe(false);
      expect(layers.some((l) => l.asset === REST)).toBe(place === ROOM);
    }
  });

  it('gives every world a look that exists', () => {
    for (const look of Object.values(WORLDS)) expect(LOOKS.map((l) => l.name)).toContain(look);
  });

  it('visits every world before the first one comes again', () => {
    const seen = new Set<string>();
    let place = PLACES[0]!;
    for (let i = 0; i < PLACES.length; i++) seen.add((place = nextPlace(place)));
    expect(seen.size).toBe(PLACES.length);
    expect(place).toBe(PLACES[0]);
  });
});
