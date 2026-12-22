import type { Tick } from '../clock/Clock';

/** Number of frames in a clip. */
export const frameCount = (duration: number, fps: number): number => Math.max(1, Math.round(duration * fps));

/**
 * The exact tick for frame `index`: time is always index / fps, never
 * accumulated. With a loop, time starts again at each loop's end.
 */
export function tickFor(index: number, fps: number, loop?: number): Tick {
  const time = index / fps;
  return loop ? { time: time % loop, dt: 1 / fps, frame: index, loop } : { time, dt: 1 / fps, frame: index };
}

/** What the video and GIF exporters share. */
export interface ClipOptions {
  draw: import('./offline').DrawScene;
  /** Frames per second. */
  fps?: number;
  /** Seconds. */
  duration?: number;
  /** Loop length in seconds, passed to the scene so its motion meets itself. */
  loop?: number;
  /** Runs before each frame, with that frame's time in the clip. Use it to seek a video source. */
  beforeFrame?: (time: number) => Promise<void> | void;
  /** Loudness of the soundtrack at a time in the clip, 0..1. */
  level?: (time: number) => number;
  onProgress?: (done: number, total: number) => void;
  /** Stops the export when aborted. */
  signal?: AbortSignal;
}
