import type { Tick } from '../clock/Clock';

/** Number of frames in a clip. */
export const frameCount = (duration: number, fps: number): number => Math.round(duration * fps);

/** The exact tick for frame `index`: time is always index / fps, never accumulated. */
export function tickFor(index: number, fps: number): Tick {
  return { time: index / fps, dt: 1 / fps, frame: index };
}
