import { describe, expect, it } from 'vitest';
import { Clock, FpsMeter } from '../src/clock/Clock';

describe('Clock', () => {
  it('runs one step per 1/60 s at 60 fps', () => {
    const c = new Clock({ fps: 60 });
    expect(c.advance(1 / 60)).toBe(1);
    expect(c.advance(1 / 60)).toBe(1);
  });

  it('carries leftover time between frames', () => {
    const c = new Clock({ fps: 60 });
    // A 144 Hz display: most frames run no step, some run one.
    let steps = 0;
    for (let i = 0; i < 144; i++) steps += c.advance(1 / 144);
    expect(steps).toBe(60);
  });

  it('catches up after a slow frame, up to the cap', () => {
    const c = new Clock({ fps: 60, maxStepsPerFrame: 4 });
    expect(c.advance(3 / 60)).toBe(3);
    expect(c.advance(10)).toBe(4);
    // The backlog is dropped instead of fast-forwarding.
    expect(c.advance(1 / 120)).toBe(0);
  });

  it('keeps time in whole steps', () => {
    const c = new Clock({ fps: 30 });
    for (let i = 0; i < 45; i++) c.step();
    expect(c.frame).toBe(45);
    expect(c.time).toBeCloseTo(1.5);
    expect(c.tick).toEqual({ time: c.time, dt: 1 / 30, frame: 45 });
  });

  it('stops while paused and respects time scale', () => {
    const c = new Clock({ fps: 60 });
    c.paused = true;
    expect(c.advance(1)).toBe(0);
    c.paused = false;
    c.timeScale = 0.5;
    expect(c.advance(2 / 60)).toBe(1);
  });

  it('ignores bad input and resets', () => {
    const c = new Clock();
    expect(c.advance(-1)).toBe(0);
    expect(c.advance(Number.NaN)).toBe(0);
    c.step();
    c.reset();
    expect(c.frame).toBe(0);
    expect(() => new Clock({ fps: 0 })).toThrow(RangeError);
  });
});

describe('FpsMeter', () => {
  it('settles on the frame rate', () => {
    const m = new FpsMeter();
    for (let i = 0; i < 200; i++) m.sample(i * (1000 / 60));
    expect(m.value).toBeCloseTo(60, 0);
  });
});
