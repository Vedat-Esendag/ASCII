import { describe, expect, it } from 'vitest';
import { CELL_ASPECT } from '../src/grid/cell';
import { FEELS, Loose, type Touch } from '../src/loose/Loose';

const COLS = 24;
const ROWS = 12;

const pushAt = (x: number, y: number, radius = 2.5, vx = 0, vy = 0): Touch => ({ x, y, vx, vy, radius, kind: 'push' });
const gatherAt = (x: number, y: number, radius = 6): Touch => ({ x, y, vx: 0, vy: 0, radius, kind: 'gather' });

const homeX = (col: number): number => col + 0.5;
const homeY = (row: number): number => (row + 0.5) / CELL_ASPECT;

const shiftX = (l: Loose, col: number, row: number): number => l.pose[(row * COLS + col) * 4]!;
const shiftY = (l: Loose, col: number, row: number): number => l.pose[(row * COLS + col) * 4 + 1]!;

/** Moves a push touch across the grid from left to right at `speed`, one frame at a time. */
function sweep(l: Loose, seconds: number, speed = 30, y = homeY(ROWS / 2)): void {
  const frame = 1 / 60;
  let x = -2;
  for (let t = 0; t < seconds; t += frame) {
    l.step(frame, [pushAt(x, y, 2.5, speed, 0)]);
    x += speed * frame;
  }
}

/** Runs `seconds` with nothing touching the characters. */
function settle(l: Loose, seconds: number): void {
  for (let t = 0; t < seconds; t += 1 / 60) l.step(1 / 60);
}

function everyShift(l: Loose): number[] {
  const out: number[] = [];
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) out.push(Math.hypot(shiftX(l, col, row), shiftY(l, col, row)));
  }
  return out;
}

describe('Loose', () => {
  it('does not move anything without touches', () => {
    const l = new Loose(COLS, ROWS);
    l.step(2);
    expect(Math.max(...l.pose)).toBe(0);
    expect(Math.min(...l.pose)).toBe(0);
  });

  it('carries nearby characters along a moving push touch', () => {
    const l = new Loose(COLS, ROWS);
    const y = homeY(ROWS / 2);
    const x0 = 6;
    for (let i = 0; i < 30; i++) l.step(1 / 60, [pushAt(x0 + (i / 60) * 20, y, 2.5, 20, 0)]);
    const ahead = [9, 10, 11, 12, 13].map((col) => shiftX(l, col, ROWS / 2));
    expect(ahead.reduce((a, b) => a + b, 0)).toBeGreaterThan(0.5);
    expect(shiftX(l, 0, ROWS / 2)).toBe(0);
    expect(shiftX(l, COLS - 1, ROWS / 2)).toBe(0);
  });

  for (const feel of FEELS) {
    it(`brings every character home after a touch with ${feel}`, () => {
      const l = new Loose(COLS, ROWS);
      l.feel = feel;
      sweep(l, 1);
      settle(l, 15);
      for (const value of l.pose) expect(Number.isFinite(value)).toBe(true);
      for (let row = 0; row < ROWS; row++) {
        for (let col = 0; col < COLS; col++) {
          expect(Math.abs(shiftX(l, col, row))).toBeLessThan(0.3);
          expect(Math.abs(shiftY(l, col, row))).toBeLessThan(0.3);
        }
      }
    });
  }

  it('keeps every pose value finite while characters move', () => {
    for (const feel of FEELS) {
      const l = new Loose(COLS, ROWS);
      l.setFeel(feel);
      sweep(l, 2, 40);
      for (const value of l.pose) expect(Number.isFinite(value)).toBe(true);
    }
  });

  it('lets fallen characters lie in a heap for a while before they climb home', () => {
    const l = new Loose(COLS, ROWS);
    l.setFeel('Fall');
    sweep(l, 1, 60);
    settle(l, 2);
    expect(everyShift(l).some((d) => d > 0.3)).toBe(true);
    settle(l, 13);
    expect(Math.max(...everyShift(l))).toBeLessThan(0.3);
  });

  it('keeps dropped characters inside the grid', () => {
    const l = new Loose(COLS, ROWS);
    l.setFeel('Fall');
    const frame = 1 / 60;
    let x = -2;
    for (let t = 0; t < 6; t += frame) {
      l.step(frame, [pushAt(x, homeY(2), 3, 60, 0)]);
      x += 60 * frame;
      if (x > COLS + 2) x = -2;
      for (let row = 0; row < ROWS; row++) {
        for (let col = 0; col < COLS; col++) {
          const p = (row * COLS + col) * 4;
          const px = homeX(col) + l.pose[p]!;
          const py = homeY(row) + l.pose[p + 1]!;
          // One that's only nudged may lean over the side for a moment.
          expect(px).toBeGreaterThanOrEqual(-1);
          expect(px).toBeLessThanOrEqual(COLS + 1);
          expect(py).toBeLessThan(l.height);
        }
      }
    }
  });

  it('pulls characters closer to a gathering touch', () => {
    const l = new Loose(COLS, ROWS);
    const cx = 12;
    const cy = homeY(ROWS / 2);
    const radius = 6;
    const inside = (): number[] => {
      const out: number[] = [];
      for (let row = 0; row < ROWS; row++) {
        for (let col = 0; col < COLS; col++) {
          const dx = homeX(col) - cx;
          const dy = homeY(row) - cy;
          if (Math.hypot(dx, dy) < radius - 1) out.push(row * COLS + col);
        }
      }
      return out;
    };
    const distanceNow = (i: number): number => {
      const col = i % COLS;
      const row = Math.floor(i / COLS);
      const x = homeX(col) + l.pose[i * 4]!;
      const y = homeY(row) + l.pose[i * 4 + 1]!;
      return Math.hypot(x - cx, y - cy);
    };
    const cells = inside();
    const before = cells.reduce((sum, i) => sum + distanceNow(i), 0) / cells.length;
    for (let t = 0; t < 2; t += 1 / 60) l.step(1 / 60, [gatherAt(cx, cy, radius)]);
    const after = cells.reduce((sum, i) => sum + distanceNow(i), 0) / cells.length;
    expect(after).toBeLessThan(before * 0.8);
  });

  it('sends characters away from a point when a burst happens', () => {
    const l = new Loose(COLS, ROWS);
    const cx = 12;
    const cy = homeY(ROWS / 2);
    const radius = 6;
    const near: number[] = [];
    for (let row = 0; row < ROWS; row++) {
      for (let col = 0; col < COLS; col++) {
        if (Math.hypot(homeX(col) - cx, homeY(row) - cy) < radius - 1) near.push(row * COLS + col);
      }
    }
    const distanceNow = (i: number): number => {
      const col = i % COLS;
      const row = Math.floor(i / COLS);
      return Math.hypot(homeX(col) + l.pose[i * 4]! - cx, homeY(row) + l.pose[i * 4 + 1]! - cy);
    };
    const before = near.reduce((sum, i) => sum + distanceNow(i), 0) / near.length;
    l.burst(cx, cy, radius);
    l.step(0.2);
    const after = near.reduce((sum, i) => sum + distanceNow(i), 0) / near.length;
    expect(after).toBeGreaterThan(before);
  });

  it('lets every character go home when the feel changes during a heap', () => {
    const l = new Loose(COLS, ROWS);
    l.setFeel('Fall');
    sweep(l, 1, 60);
    settle(l, 4);
    expect(Math.max(...everyShift(l))).toBeGreaterThan(0.3);
    l.setFeel('Spring');
    settle(l, 15);
    expect(Math.max(...everyShift(l))).toBeLessThan(0.3);
  });

  it('gives the same result for two instances with the same steps', () => {
    for (const feel of FEELS) {
      const a = new Loose(COLS, ROWS);
      const b = new Loose(COLS, ROWS);
      a.setFeel(feel);
      b.setFeel(feel);
      for (let t = 0; t < 3; t += 1 / 60) {
        const x = -2 + t * 30;
        a.step(1 / 60, [pushAt(x, homeY(ROWS / 2), 2.5, 30, 0)]);
        b.step(1 / 60, [pushAt(x, homeY(ROWS / 2), 2.5, 30, 0)]);
      }
      expect(b.pose).toEqual(a.pose);
    }
  });

  it('stays finite with a long step', () => {
    for (const feel of FEELS) {
      const l = new Loose(COLS, ROWS);
      l.setFeel(feel);
      for (let i = 0; i < 30; i++) l.step(0.1, [pushAt(4 + i, homeY(3), 3, 40, 10), gatherAt(18, homeY(8), 4)]);
      for (const value of l.pose) expect(Number.isFinite(value)).toBe(true);
    }
  });
});

describe('Loose around a body', () => {
  /** A body over the columns from `from` up to `to`. */
  const body = (from: number, to: number): Uint8Array => Uint8Array.from({ length: COLS * ROWS }, (_, i) => (i % COLS >= from && i % COLS < to ? 255 : 0));

  it.each(FEELS)('makes room at both sides of someone who stands still (%s)', (feel) => {
    const l = new Loose(COLS, ROWS);
    l.setFeel(feel);
    l.setBody(body(9, 15));
    settle(l, 6);
    expect(shiftX(l, 8, 6)).toBeLessThan(-0.3);
    expect(shiftX(l, 15, 6)).toBeGreaterThan(0.3);
    expect(Math.max(...everyShift(l))).toBeLessThan(6);
  });

  it('sweeps characters along with someone who moves', () => {
    const still = new Loose(COLS, ROWS);
    const moving = new Loose(COLS, ROWS);
    still.setBody(body(6, 12));
    moving.setBody(body(3, 9));
    moving.setBody(body(6, 12));
    for (const l of [still, moving]) l.step(0.1);
    expect(shiftX(moving, 13, 6)).toBeGreaterThan(shiftX(still, 13, 6) + 0.3);
  });

  it('closes again when nobody is there', () => {
    const l = new Loose(COLS, ROWS);
    l.setBody(body(9, 15));
    settle(l, 2);
    l.setBody(null);
    settle(l, 5);
    expect(Math.max(...everyShift(l))).toBeLessThan(0.05);
  });
});

describe('Loose in one go', () => {
  it('sends a wave outwards, that reaches near characters first', () => {
    const l = new Loose(COLS, ROWS);
    l.wave(homeX(2), homeY(6));
    l.step(0.05);
    const near = shiftX(l, 5, 6);
    expect(near).toBeGreaterThan(0.05);
    expect(Math.abs(shiftX(l, 20, 6))).toBeLessThan(1e-6);
    settle(l, 0.25);
    expect(shiftX(l, 20, 6)).toBeGreaterThan(0.2);
  });

  it.each(FEELS)('gets over a wave (%s)', (feel) => {
    const l = new Loose(COLS, ROWS);
    l.setFeel(feel);
    l.wave(12, 10);
    settle(l, 20);
    expect(Math.max(...everyShift(l))).toBeLessThan(0.3);
  });

  it('lets characters rush in from outside', () => {
    const l = new Loose(COLS, ROWS);
    l.enter();
    expect(Math.min(...everyShift(l))).toBeGreaterThan(8);
    settle(l, 6);
    expect(Math.max(...everyShift(l))).toBeLessThan(0.05);
  });

  it('marks what a hand holds, and forgets it soon after', () => {
    const l = new Loose(COLS, ROWS);
    const held = (): number => Array.from({ length: COLS * ROWS }, (_, i) => l.pose[i * 4 + 3]!).filter((w) => w > 1.5).length;
    for (let i = 0; i < 30; i++) l.step(1 / 60, [gatherAt(12, 10)]);
    expect(held()).toBeGreaterThan(5);
    expect(held()).toBeLessThan(COLS * ROWS);
    settle(l, 1);
    expect(held()).toBe(0);
    for (let i = 0; i < COLS * ROWS; i++) expect(l.pose[i * 4 + 3]!).toBeLessThanOrEqual(1);
  });
});
