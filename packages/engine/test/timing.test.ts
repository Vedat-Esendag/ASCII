import { describe, expect, it } from 'vitest';
import { frameCount, tickFor } from '../src/export/timing';

describe('frameCount', () => {
  it('counts whole frames for a duration', () => {
    expect(frameCount(2, 30)).toBe(60);
    expect(frameCount(2.5, 24)).toBe(60);
  });

  it('always has at least one frame', () => {
    expect(frameCount(0, 30)).toBe(1);
    expect(frameCount(0.001, 30)).toBe(1);
  });
});

describe('tickFor', () => {
  it('gives each frame its exact time, without drift', () => {
    const fps = 30;
    const tick = tickFor(90_000, fps);
    expect(tick.time).toBe(3000);
    expect(tick.dt).toBeCloseTo(1 / fps, 12);
    expect(tick.frame).toBe(90_000);
    expect(tick.loop).toBeUndefined();
  });

  it('starts the time again at each loop end', () => {
    const tick = tickFor(75, 30, 2);
    expect(tick.loop).toBe(2);
    expect(tick.time).toBeCloseTo(0.5, 12);
    expect(tick.frame).toBe(75);
  });

  it('gives the frame after a loop the same time as the first frame', () => {
    expect(tickFor(60, 30, 2).time).toBe(tickFor(0, 30, 2).time);
    expect(tickFor(60, 30, 2).time).toBe(0);
  });
});
