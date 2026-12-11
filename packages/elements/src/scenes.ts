import { aurora } from './aurora';
import { moon } from './moon';
import { snow } from './snow';
import { starfield } from './starfield';
import type { Element } from './util';

/**
 * "Winter night": starfield and moon far back, aurora in the middle, snow in
 * front. Depth decides what covers what, so the order of the list doesn't
 * matter.
 */
export function winterNight(): Element {
  const layers: Element[] = [
    starfield({ count: 180, depth: 0.92 }),
    aurora({ depth: 0.8 }),
    moon({ depth: 0.7 }),
    snow({ amount: 160, depth: 0.05 }),
  ];
  return (grid, tick) => {
    for (const layer of layers) layer(grid, tick);
  };
}
