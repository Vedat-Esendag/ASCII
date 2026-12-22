export interface ClockOptions {
  /** Simulation steps per second. Default 60. */
  fps?: number;
  /**
   * Most steps to run for one real frame. Caps catch-up after a stall (a
   * background tab, a breakpoint) so the scene doesn't fast-forward. Default 5.
   */
  maxStepsPerFrame?: number;
}

/** Passed to every update. */
export interface Tick {
  /** Scene time in seconds. Always a whole number of steps. */
  time: number;
  /** Optional audio loudness, 0..1, supplied by the host when a song plays. */
  level?: number;
  /** Length of the loop in seconds, when there is one. The frame at `loop` equals the frame at 0. */
  loop?: number;
  /** Seconds per step (1 / fps). Constant. */
  dt: number;
  /** Step counter, starting at 0. */
  frame: number;
}

/**
 * A fixed-step clock.
 *
 * Scenes always advance in equal steps of `1 / fps` seconds, whatever the
 * display's refresh rate, so motion is steady on a 60 Hz laptop, a 120 Hz
 * phone, and in a frame-by-frame video export. Real time is fed in with
 * {@link Clock.advance}; it reports how many steps are due and keeps the
 * remainder for next time.
 */
export class Clock {
  readonly fps: number;
  readonly dt: number;
  readonly maxStepsPerFrame: number;

  /** Speed multiplier for real time. 0.5 = slow motion. */
  timeScale = 1;
  paused = false;

  private _frame = 0;
  private accumulator = 0;

  constructor({ fps = 60, maxStepsPerFrame = 5 }: ClockOptions = {}) {
    if (!(fps > 0)) throw new RangeError(`fps must be positive, got ${fps}`);
    this.fps = fps;
    this.dt = 1 / fps;
    this.maxStepsPerFrame = Math.max(1, Math.floor(maxStepsPerFrame));
  }

  get frame(): number {
    return this._frame;
  }

  /** Scene time in seconds. */
  get time(): number {
    return this._frame * this.dt;
  }

  /** Current tick, for passing to updates. */
  get tick(): Tick {
    return { time: this.time, dt: this.dt, frame: this._frame };
  }

  /**
   * How far between the last step and the next one real time is, 0..1.
   * Renderers can use it to interpolate.
   */
  get alpha(): number {
    return this.accumulator / this.dt;
  }

  /**
   * Feeds in real elapsed seconds and returns how many steps to run now.
   * Call {@link Clock.step} that many times.
   */
  advance(realSeconds: number): number {
    if (this.paused || !(realSeconds > 0)) return 0;
    this.accumulator += realSeconds * this.timeScale;
    // A small epsilon keeps 1/60 + 1/60 + 1/60 from landing just under 3 steps.
    let steps = Math.floor(this.accumulator / this.dt + 1e-9);
    if (steps > this.maxStepsPerFrame) {
      steps = this.maxStepsPerFrame;
      this.accumulator = 0;
    } else {
      this.accumulator = Math.max(0, this.accumulator - steps * this.dt);
    }
    return steps;
  }

  /** Moves forward exactly one step and returns the new tick. */
  step(): Tick {
    this._frame++;
    return this.tick;
  }

  /** Jumps to the step nearest to a time in seconds. */
  seek(time: number): void {
    this._frame = Math.max(0, Math.round(time * this.fps));
    this.accumulator = 0;
  }

  /** Back to frame 0. */
  reset(): void {
    this._frame = 0;
    this.accumulator = 0;
  }
}

/** Smoothed frames-per-second meter for the real display rate. */
export class FpsMeter {
  private last = -1;
  private avg = 0;

  /** Call once per displayed frame with a timestamp in ms. */
  sample(nowMs: number): number {
    if (this.last >= 0) {
      const dt = nowMs - this.last;
      if (dt > 0) {
        const fps = 1000 / dt;
        this.avg = this.avg === 0 ? fps : this.avg * 0.95 + fps * 0.05;
      }
    }
    this.last = nowMs;
    return this.avg;
  }

  get value(): number {
    return this.avg;
  }
}
