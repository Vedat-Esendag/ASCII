import { describe, expect, it, vi } from 'vitest';
import { Hands, isClosed, isFist, type Point } from '../src/camera/hands';

type Pose = 'open' | 'pinch' | 'fist';

/** Builds 21 points in MediaPipe's order, with a palm one unit long, then moves and scales them. */
function hand(pose: Pose, at: Point = { x: 0, y: 0 }, scale = 1, pinchGap = 0.1): Point[] {
  const p: Point[] = Array.from({ length: 21 }, () => ({ x: 0, y: 0 }));
  const set = (i: number, x: number, y: number) => (p[i] = { x, y });
  set(0, 0, 1);
  set(9, 0, 0);
  set(5, -0.5, 0);
  set(13, 0.2, 0);
  set(17, 0.5, 0.1);
  set(1, -0.7, 0.6);
  set(2, -0.8, 0.3);
  set(3, -0.9, 0.1);
  set(4, -1.1, -0.3);
  const fingers: [number, number][] = [
    [8, 6],
    [12, 10],
    [16, 14],
    [20, 18],
  ];
  for (const [tip, joint] of fingers) {
    const x = (tip - 9) * 0.2;
    if (pose === 'fist') {
      set(joint, x, -1);
      set(tip, x, 0.5);
    } else {
      set(joint, x, -1);
      set(tip, x, -2);
    }
  }
  if (pose === 'pinch') set(4, -0.2 + pinchGap, -2);
  else if (pose === 'fist') set(4, 0.4, 0.4);
  else set(4, -1.1, -0.3);
  return p.map((q) => ({ x: at.x + q.x * scale, y: at.y + q.y * scale }));
}

describe('hand shapes', () => {
  it('tells a fist from an open hand', () => {
    expect(isFist(hand('fist'))).toBe(true);
    expect(isFist(hand('open'))).toBe(false);
  });

  it('does not call a pinch a fist', () => {
    expect(isFist(hand('pinch'))).toBe(false);
  });

  it('holds a pinch closed until the fingers part far enough', () => {
    const gap = hand('pinch', undefined, 1, 0.4);
    expect(isClosed(gap, false)).toBe(false);
    expect(isClosed(gap, true)).toBe(true);
  });

  it('closes a pinch that is tight enough', () => {
    expect(isClosed(hand('pinch', undefined, 1, 0.1), false)).toBe(true);
  });

  it('counts a fist as closed', () => {
    expect(isClosed(hand('fist'), false)).toBe(true);
  });

  it('does not close an open hand', () => {
    expect(isClosed(hand('open'), false)).toBe(false);
    expect(isClosed(hand('open'), true)).toBe(false);
  });
});

describe('Hands', () => {
  it('gives push touches for an open hand', () => {
    const release = vi.fn();
    const hands = new Hands({ release });
    hands.see([hand('open', { x: 5, y: 5 })]);
    const touches = hands.step(1 / 60);
    expect(touches.length).toBeGreaterThan(0);
    expect(touches.every((t) => t.kind === 'push')).toBe(true);
  });

  it('gives one gather for a closed hand', () => {
    const hands = new Hands({ release: vi.fn() });
    hands.see([hand('fist', { x: 5, y: 5 })]);
    const touches = hands.step(1 / 60);
    expect(touches).toHaveLength(1);
    expect(touches[0]!.kind).toBe('gather');
  });

  it('releases once when a closed hand opens', () => {
    const release = vi.fn();
    const hands = new Hands({ release });
    hands.see([hand('fist')]);
    hands.step(0.1);
    hands.see([hand('fist')]);
    hands.step(0.1);
    expect(release).not.toHaveBeenCalled();
    hands.see([hand('open')]);
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('forgets a hand not seen for over a quarter second', () => {
    const hands = new Hands({ release: vi.fn() });
    hands.see([hand('open')]);
    hands.step(0.2);
    expect(hands.count).toBe(1);
    hands.step(0.1);
    expect(hands.count).toBe(0);
  });

  it('holds on between the answers of a slow camera', () => {
    const release = vi.fn();
    const hands = new Hands({ release });
    for (let answer = 0; answer < 5; answer++) {
      hands.see([hand('fist')]);
      for (let i = 0; i < 24; i++) hands.step(1 / 60);
      // The first gap can't be known yet.
      if (answer === 0) release.mockClear();
    }
    expect(release).not.toHaveBeenCalled();
    expect(hands.count).toBe(1);
  });

  it('gives up on a hand after a while, however slow the camera is', () => {
    const hands = new Hands({ release: vi.fn() });
    hands.see([hand('open')]);
    hands.step(5);
    hands.see([hand('open')]);
    hands.step(1.6);
    expect(hands.count).toBe(0);
  });

  it('releases a closed hand that disappears', () => {
    const release = vi.fn();
    const hands = new Hands({ release });
    hands.see([hand('fist', { x: 2, y: 2 })]);
    hands.step(0.3);
    expect(release).toHaveBeenCalledTimes(1);
    expect(hands.count).toBe(0);
  });

  it('keeps two hands as two when their order swaps', () => {
    const release = vi.fn();
    const hands = new Hands({ release });
    const left = hand('fist', { x: -6, y: 0 });
    const right = hand('open', { x: 6, y: 0 });
    hands.see([left, right]);
    hands.step(1 / 60);
    hands.see([right, left]);
    expect(hands.count).toBe(2);
    expect(release).not.toHaveBeenCalled();
    const touches = hands.step(1 / 60);
    const gather = touches.filter((t) => t.kind === 'gather');
    expect(gather).toHaveLength(1);
    expect(gather[0]!.x).toBeLessThan(0);
  });

  it('gives velocity in the direction the hand moves', () => {
    const hands = new Hands({ release: vi.fn() });
    hands.see([hand('open', { x: 0, y: 0 })]);
    hands.step(1 / 60);
    hands.see([hand('open', { x: 0.5, y: 0 })]);
    const right = hands.step(1 / 60).find((t) => t.kind === 'push')!;
    expect(right.vx).toBeGreaterThan(0);
    expect(Math.abs(right.vy)).toBeLessThan(Math.abs(right.vx));

    const down = new Hands({ release: vi.fn() });
    down.see([hand('open', { x: 0, y: 0 })]);
    down.step(1 / 60);
    down.see([hand('open', { x: 0, y: 0.5 })]);
    const moved = down.step(1 / 60).find((t) => t.kind === 'push')!;
    expect(moved.vy).toBeGreaterThan(0);
    expect(Math.abs(moved.vx)).toBeLessThan(Math.abs(moved.vy));
  });
});

describe('big moves', () => {
  /** Shows a new picture 30 times a second. */
  const play = (hands: Hands, frames: number, at: (share: number) => Point[][]): void => {
    for (let i = 0; i <= frames; i++) {
      hands.see(at(i / frames));
      hands.step(1 / 30);
    }
  };
  const moves = () => ({ release: vi.fn(), thrust: vi.fn(), tear: vi.fn() });

  it('knows a palm that is thrust at the camera, once', () => {
    const m = moves();
    play(new Hands(m), 8, (t) => [hand('open', { x: 50, y: 50 }, 10 + 6 * t)]);
    expect(m.thrust).toHaveBeenCalledTimes(1);
  });

  it('knows it too when the camera only answers a few times a second', () => {
    const m = moves();
    const hands = new Hands(m);
    for (const size of [10, 10, 15]) {
      hands.see([hand('open', { x: 50, y: 50 }, size)]);
      for (let i = 0; i < 25; i++) hands.step(1 / 50);
    }
    expect(m.thrust).toHaveBeenCalledTimes(1);
  });

  it('ignores a hand that comes closer slowly, goes away, or is a fist', () => {
    const m = moves();
    play(new Hands(m), 90, (t) => [hand('open', { x: 50, y: 50 }, 10 + 6 * t)]);
    play(new Hands(m), 8, (t) => [hand('open', { x: 50, y: 50 }, 16 - 6 * t)]);
    play(new Hands(m), 8, (t) => [hand('fist', { x: 50, y: 50 }, 10 + 6 * t)]);
    expect(m.thrust).not.toHaveBeenCalled();
  });

  it('knows two fists that are pulled apart, once, halfway between them', () => {
    const m = moves();
    play(new Hands(m), 20, (t) => [hand('fist', { x: 90 - 40 * t, y: 50 }, 10), hand('fist', { x: 110 + 40 * t, y: 50 }, 10)]);
    expect(m.tear).toHaveBeenCalledTimes(1);
    expect(m.tear.mock.calls[0]![0]).toBeCloseTo(100, 0);
  });

  it('ignores open hands that part, and fists that were far apart from the start', () => {
    const m = moves();
    play(new Hands(m), 20, (t) => [hand('open', { x: 85 - 40 * t, y: 50 }, 10), hand('open', { x: 115 + 40 * t, y: 50 }, 10)]);
    play(new Hands(m), 20, (t) => [hand('fist', { x: 70 - 40 * t, y: 50 }, 10), hand('fist', { x: 130 + 40 * t, y: 50 }, 10)]);
    expect(m.tear).not.toHaveBeenCalled();
  });
});
