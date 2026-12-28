import type { Tick } from '../clock/Clock';

/** Number of frames in a clip. */
export const frameCount = (duration: number, fps: number): number => Math.max(1, Math.round(duration * fps));

/**
 * The exact tick for frame `index`: time is always index / fps, never
 * accumulated. With a loop, time starts again at each loop's end.
 */
export function tickFor(index: number, fps: number, loop?: number, time = index / fps): Tick {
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
  /**
   * Records in real time, for sources that can't be rewound, such as a
   * webcam. Each frame carries the moment it was really drawn.
   */
  realtime?: boolean;
  onProgress?: (done: number, total: number) => void;
  /** Stops the export when aborted. */
  signal?: AbortSignal;
}

/**
 * The frames of a clip, one after the other. In real time, each one waits for
 * its moment, and frames are left out when drawing can't keep up.
 */
export async function* framesOf(
  duration: number,
  fps: number,
  { realtime, signal }: Pick<ClipOptions, 'realtime' | 'signal'> = {},
): AsyncGenerator<{ index: number; time: number }> {
  const total = frameCount(duration, fps);
  const started = performance.now();
  const passed = (): number => (performance.now() - started) / 1000;
  for (let index = 0; index < total; index++) {
    signal?.throwIfAborted();
    let time = index / fps;
    if (realtime) {
      const early = time - passed();
      if (early > 0) await new Promise((r) => setTimeout(r, early * 1000));
      time = Math.max(time, passed());
      if (time >= duration) return;
      index = Math.max(index, Math.floor(time * fps));
    }
    yield { index, time };
  }
}
