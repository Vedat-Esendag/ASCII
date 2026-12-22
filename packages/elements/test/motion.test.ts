import { describe, expect, it } from 'vitest';
import { MOTIONS, motionFrame, type MotionName, type MotionSpace, type Shift } from '../src/picture/motion';

const LOOP = 6;
const space: MotionSpace = { cols: 12, rows: 6, bounds: { left: 0, top: 0, right: 12, bottom: 6 } };

/** Every cell's shift at one moment, flattened. */
function shifts(type: MotionName, time: number): number[] {
  const fn = motionFrame(
    { type, amount: 0.6, cycles: 1, angle: 30, follow: 0 },
    space,
    { time, dt: 1 / 60, frame: 0, loop: LOOP },
  );
  const out: number[] = [];
  for (let y = 0; y < space.rows; y++) {
    for (let x = 0; x < space.cols; x++) {
      const s: Shift = { dx: 0, dy: 0, dx2: 0, dy2: 0, mix: 0, gain: 1 };
      fn(x, y, s);
      out.push(s.dx, s.dy, s.dx2, s.dy2, s.mix, s.gain);
    }
  }
  return out;
}

const largestGap = (a: number[], b: number[]): number => Math.max(...a.map((v, i) => Math.abs(v - b[i]!)));

describe('picture motion', () => {
  // Glitch is left out of the loop test: it jumps in 24 steps per cycle and the last step doesn't match the first.
  it('ends each loop where it started', () => {
    for (const name of MOTIONS.filter((m) => m !== 'Glitch')) {
      expect(largestGap(shifts(name, 0), shifts(name, LOOP - 1e-6)), name).toBeLessThan(1e-3);
    }
  });

  // Shimmer is drawn by the picture itself, not by these shifts, so it is left out here.
  it('moves in between, except for Still and Shimmer', () => {
    for (const name of MOTIONS.filter((m) => m !== 'Still' && m !== 'Shimmer')) {
      expect(largestGap(shifts(name, 0), shifts(name, LOOP / 4)), name).toBeGreaterThan(1e-3);
    }
  });

  it('does not move when it is Still', () => {
    expect(largestGap(shifts('Still', 0), shifts('Still', 2.5))).toBe(0);
  });

  it('gives the same result for the same time', () => {
    for (const name of MOTIONS) {
      expect(largestGap(shifts(name, 2.7), shifts(name, 2.7)), name).toBe(0);
    }
  });
});
