import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { frameCount, framesOf, tickFor } from '../src/export/timing';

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

describe('framesOf', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  /** Goes through a clip whose frames each take `drawing` milliseconds to draw. */
  const record = async (drawing: number, ...clip: Parameters<typeof framesOf>): Promise<{ index: number; time: number }[]> => {
    const frames: { index: number; time: number }[] = [];
    const done = (async () => {
      for await (const frame of framesOf(...clip)) {
        frames.push(frame);
        await new Promise((r) => setTimeout(r, drawing));
      }
    })();
    await vi.runAllTimersAsync();
    await done;
    return frames;
  };

  it('gives every frame its exact time, however long drawing takes', async () => {
    expect(await record(5000, 2, 2)).toEqual([
      { index: 0, time: 0 },
      { index: 1, time: 0.5 },
      { index: 2, time: 1 },
      { index: 3, time: 1.5 },
    ]);
  });

  it('waits for each moment in real time', async () => {
    const started = performance.now();
    const frames = await record(20, 1, 10, { realtime: true });
    expect(frames.map((f) => f.index)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(frames.at(-1)!.time).toBeCloseTo(0.9, 2);
    expect(performance.now() - started).toBeGreaterThanOrEqual(900);
  });

  it('leaves frames out in real time when drawing is slow, so the speed stays right', async () => {
    const frames = await record(250, 1, 10, { realtime: true });
    expect(frames.map((f) => f.index)).toEqual([0, 2, 5, 7]);
    frames.forEach((f, i) => expect(f.time).toBeCloseTo(i * 0.25, 2));
  });

  it('stops when told to', async () => {
    const stop = new AbortController();
    const frames = framesOf(10, 10, { signal: stop.signal });
    await frames.next();
    stop.abort();
    await expect(frames.next()).rejects.toThrow();
  });
});
