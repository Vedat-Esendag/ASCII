import type { Touch } from '@ascii-scene-studio/engine';

export interface Point {
  x: number;
  y: number;
}

/** Points of a hand, in the order the tracker gives them. */
const WRIST = 0;
const THUMB_TIP = 4;
const INDEX_TIP = 8;
const PALM = 9;
const TIPS = [4, 8, 12, 16, 20];
/** Tip and middle joint of each finger except the thumb. */
const FINGERS = [
  [8, 6],
  [12, 10],
  [16, 14],
  [20, 18],
] as const;

/** Thumb and index tip this close count as a pinch, and this far apart as open again. Measured in palm lengths. */
const PINCH_ON = 0.28;
const PINCH_OFF = 0.5;
/** Fingertips follow the camera this quickly, per second. Higher is quicker, lower is calmer. */
const FOLLOW = 24;
/** A hand may vanish for this many seconds, because trackers blink. On a slow device, for two answers, up to a limit. */
const PATIENCE = 0.25;
const MOST_PATIENCE = 1.5;

/** A palm that grows this much within this many seconds was thrust at the camera. */
const THRUST = 1.32;
const THRUST_TIME = 0.35;
/** Seconds before the same hand can do it again. */
const THRUST_REST = 0.8;
/** Two closed hands tear when they start within so many palms of each other, and get so much further apart. */
const TEAR_FROM = 3;
const TEAR_BY = 2.5;

const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);

/** Length of the palm, which doesn't change when fingers bend. */
const palmOf = (hand: Point[]): number => Math.max(1e-6, distance(hand[WRIST]!, hand[PALM]!));

/** True for a fist: all four fingertips are nearer to the wrist than their middle joints. A pointing hand isn't one. */
export function isFist(hand: Point[]): boolean {
  const wrist = hand[WRIST]!;
  return FINGERS.every(([tip, joint]) => distance(hand[tip]!, wrist) < distance(hand[joint]!, wrist));
}

/** True for a flat hand: all four fingers are stretched. */
export function isFlat(hand: Point[]): boolean {
  const wrist = hand[WRIST]!;
  return FINGERS.every(([tip, joint]) => distance(hand[tip]!, wrist) > distance(hand[joint]!, wrist) * 1.1);
}

/** Whether a hand holds something. `before` keeps it from flickering on the edge. */
export function isClosed(hand: Point[], before: boolean): boolean {
  const gap = distance(hand[THUMB_TIP]!, hand[INDEX_TIP]!) / palmOf(hand);
  return gap < (before ? PINCH_OFF : PINCH_ON) || isFist(hand);
}

interface Finger {
  at: Point;
  to: Point;
  vx: number;
  vy: number;
}

interface Hand {
  fingers: Finger[];
  /** Between thumb and index tip for a pinch, in the palm for a fist. */
  grip: Finger;
  palm: number;
  closed: boolean;
  /** Seconds it has been closed. */
  held: number;
  /** Seconds since the camera last saw it. */
  unseen: number;
  /** Palm sizes of a flat hand, lately, and when they were. */
  sizes: { at: number; palm: number }[];
  /** When it last thrust. */
  thrustAt: number;
}

const finger = (p: Point): Finger => ({ at: { ...p }, to: { ...p }, vx: 0, vy: 0 });

/** What hands can do besides touching. */
export interface Moves {
  /** A full hand opens. */
  release(x: number, y: number, radius: number, power: number): void;
  /** A flat hand is thrust at the camera. */
  thrust?(x: number, y: number): void;
  /** Two closed hands are pulled apart. The place is halfway between them. */
  tear?(x: number, y: number): void;
}

/**
 * Turns hands seen by the camera into touches on the characters. The camera
 * gives maybe 30 rough positions a second. In between, fingertips glide.
 */
export class Hands {
  private hands: Hand[] = [];
  /** Seconds since the camera last answered, and how long it took the time before. */
  private since = 0;
  private gap = 0;

  private clock = 0;
  /** How far apart two closed hands were at the start. */
  private grasp: number | null = null;

  constructor(private readonly moves: Moves) {}

  get count(): number {
    return this.hands.length;
  }

  /** Takes what the camera saw, in the same units as the touches. */
  see(seen: Point[][]): void {
    this.gap = this.since;
    this.since = 0;
    const free = new Set(this.hands);
    for (const points of seen) {
      const palm = palmOf(points);
      const middle = points[PALM]!;
      // The same hand is the one that was nearest, unless it's too far to have moved there.
      let known: Hand | null = null;
      let least = palm * 3;
      for (const h of free) {
        const d = distance(h.fingers[0]!.to, middle);
        if (d < least) [known, least] = [h, d];
      }
      const closed = isClosed(points, known?.closed ?? false);
      const [thumb, index] = [points[THUMB_TIP]!, points[INDEX_TIP]!];
      const grip = isFist(points) ? middle : { x: (thumb.x + index.x) / 2, y: (thumb.y + index.y) / 2 };
      const places = [middle, ...TIPS.map((i) => points[i]!)];
      if (!known) {
        this.hands.push({ fingers: places.map(finger), grip: finger(grip), palm, closed, held: 0, unseen: 0, sizes: closed ? [] : [{ at: this.clock, palm }], thrustAt: -Infinity });
        continue;
      }
      free.delete(known);
      known.unseen = 0;
      known.palm += (palm - known.palm) * 0.3;
      known.fingers.forEach((f, i) => (f.to = { ...places[i]! }));
      known.grip.to = grip;
      if (known.closed && !closed) this.open(known);
      known.closed = closed;
      this.feelThrust(known, palm, !closed && isFlat(points));
    }
    this.feelTear();
  }

  private feelThrust(hand: Hand, palm: number, flat: boolean): void {
    if (!flat) {
      hand.sizes = [];
      return;
    }
    // On a slow device the last answer may be older than that, and still counts.
    hand.sizes = hand.sizes.filter((s, i, all) => this.clock - s.at <= THRUST_TIME || i === all.length - 1);
    const least = Math.min(...hand.sizes.map((s) => s.palm));
    hand.sizes.push({ at: this.clock, palm });
    if (palm < least * THRUST || hand.sizes.length < 2 || this.clock - hand.thrustAt < THRUST_REST) return;
    hand.thrustAt = this.clock;
    hand.sizes = [];
    this.moves.thrust?.(hand.fingers[0]!.to.x, hand.fingers[0]!.to.y);
  }

  private feelTear(): void {
    const [a, b] = this.hands.filter((h) => h.closed);
    if (!a || !b) {
      this.grasp = null;
      return;
    }
    const palm = (a.palm + b.palm) / 2;
    const apart = distance(a.grip.to, b.grip.to) / palm;
    this.grasp = Math.min(this.grasp ?? apart, apart);
    if (this.grasp > TEAR_FROM || apart < this.grasp + TEAR_BY) return;
    // Not again until a hand has opened, or both come back together.
    this.grasp = Infinity;
    this.moves.tear?.((a.grip.to.x + b.grip.to.x) / 2, (a.grip.to.y + b.grip.to.y) / 2);
  }

  /** Moves time on, and returns what touches the characters now. */
  step(dt: number): Touch[] {
    this.since += dt;
    this.clock += dt;
    const patience = Math.min(MOST_PATIENCE, Math.max(PATIENCE, this.gap * 2));
    const touches: Touch[] = [];
    for (const hand of this.hands) {
      hand.unseen += dt;
      for (const f of [...hand.fingers, hand.grip]) glide(f, dt);
      if (hand.unseen > patience) {
        if (hand.closed) this.open(hand);
        continue;
      }
      if (hand.closed) {
        hand.held += dt;
        touches.push(touch(hand.grip, 'gather', reach(hand.palm, 1.9, 9, 34)));
        continue;
      }
      hand.fingers.forEach((f, i) => touches.push(touch(f, 'push', i === 0 ? reach(hand.palm, 0.5, 2, 9) : reach(hand.palm, 0.32, 1.8, 6))));
    }
    this.hands = this.hands.filter((h) => h.unseen <= patience);
    return touches;
  }

  clear(): void {
    this.hands = [];
    this.grasp = null;
  }

  private open(hand: Hand): void {
    // The longer it was held, the harder it flies.
    this.moves.release(hand.grip.at.x, hand.grip.at.y, reach(hand.palm, 1.6, 8, 28), 45 + 60 * Math.min(1, hand.held / 1.2));
    hand.held = 0;
  }
}

/** A size that goes with the size of the hand, within limits. */
const reach = (palm: number, share: number, min: number, max: number): number => Math.min(max, Math.max(min, palm * share));

const touch = (f: Finger, kind: Touch['kind'], radius: number): Touch => ({ x: f.at.x, y: f.at.y, vx: f.vx, vy: f.vy, radius, kind });

function glide(f: Finger, dt: number): void {
  if (dt <= 0) return;
  const k = 1 - Math.exp(-FOLLOW * dt);
  const dx = (f.to.x - f.at.x) * k;
  const dy = (f.to.y - f.at.y) * k;
  f.at.x += dx;
  f.at.y += dy;
  f.vx = dx / dt;
  f.vy = dy / dt;
}
