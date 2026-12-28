import { CELL_ASPECT } from '../grid/cell';

/** How loose characters behave when nothing touches them. */
export type Feel = 'Spring' | 'Water' | 'Float' | 'Fall';
export const FEELS: readonly Feel[] = ['Spring', 'Water', 'Float', 'Fall'];

/**
 * Something that touches the characters, such as a fingertip. Positions are in
 * cell widths, from the top left. See {@link Loose.height}.
 */
export interface Touch {
  x: number;
  y: number;
  /** Speed, in cell widths per second. */
  vx: number;
  vy: number;
  /** How far it reaches. */
  radius: number;
  /** `push` parts the characters, `gather` pulls them in. */
  kind: 'push' | 'gather';
}

interface Body {
  /** Pull back to where a character belongs. */
  pull: number;
  /** How quickly speed is lost. */
  drag: number;
}

const BODIES: Record<Feel, Body> = {
  Spring: { pull: 17, drag: 3.4 },
  Water: { pull: 260, drag: 24 },
  Float: { pull: 1.5, drag: 0.9 },
  Fall: { pull: 34, drag: 7 },
};

/** Height of one character in a heap, in cell widths. */
const HEAP_STEP = 0.8;
/** Seconds a fallen character lies still, at least, before it climbs home. */
const HEAP_REST = 2.5;
/** Faster than this, characters are only a blur. */
const TOP_SPEED = 220;
/** The simulation never takes longer steps than this, so it can't blow up. */
const MAX_STEP = 1 / 50;

/** How far a body in front pushes the characters at its edge aside, in cell widths, for a slope of one. */
const BERTH = 16;
/** Radius of the soft edge around a body, in cell widths. */
const EDGE = 3;
/** Seconds a character stays in front after a hand lets go of it. */
const IN_FRONT = 0.5;
/** Speed and half the width of a shock wave, in cell widths. */
const WAVE_SPEED = 85;
const WAVE_WIDTH = 7;

const ON_GRID = 0;
const FALLING = 1;
const RESTING = 2;

interface Wave {
  x: number;
  y: number;
  radius: number;
  power: number;
}

const scatter = (n: number): number => {
  const v = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return v - Math.floor(v);
};

/**
 * Lets every character of a grid leave its cell. Each one is a small body with
 * a place, a speed and a turn, which touches push around and which finds its
 * way home again. The grid itself is left alone: this only says how far from
 * its cell each character is drawn, so the picture underneath can keep moving.
 */
export class Loose {
  readonly cols: number;
  readonly rows: number;
  /** Per cell: shift across and down in cell widths, turn in radians, and heat 0..1, plus 2 while it's held. The renderer reads this as it is. */
  readonly pose: Float32Array;
  feel: Feel = 'Spring';

  private readonly speed: Float32Array;
  private time = 0;

  /** Water: how high the surface stands, and how fast it moves. */
  private readonly level: Float32Array;
  private readonly rise: Float32Array;

  /** Fall: what each character is doing, for how long, and the column it lies in. */
  private readonly state: Uint8Array;
  private readonly timer: Float32Array;
  private readonly column: Int16Array;
  private readonly restY: Float32Array;
  private readonly heap: Int16Array;

  /** Seconds each character still counts as held. */
  private readonly held: Float32Array;
  /** Someone in front of the characters: 1 inside, 0 outside, with a soft edge. */
  private body: Float32Array | null = null;
  private waves: Wave[] = [];

  constructor(cols: number, rows: number) {
    const n = cols * rows;
    this.cols = cols;
    this.rows = rows;
    this.pose = new Float32Array(n * 4);
    this.speed = new Float32Array(n * 3);
    this.level = new Float32Array(n);
    this.rise = new Float32Array(n);
    this.held = new Float32Array(n);
    this.state = new Uint8Array(n);
    this.timer = new Float32Array(n);
    this.column = new Int16Array(n);
    this.restY = new Float32Array(n);
    this.heap = new Int16Array(cols);
  }

  /** Height of the grid in cell widths. */
  get height(): number {
    return this.rows / CELL_ASPECT;
  }

  /** Changes how characters behave. Any that lie in a heap set off for home. */
  setFeel(feel: Feel): void {
    if (feel === this.feel) return;
    this.feel = feel;
    this.state.fill(ON_GRID);
    this.heap.fill(0);
    this.level.fill(0);
    this.rise.fill(0);
  }

  /** Puts every character back at once. */
  reset(): void {
    for (const a of [this.pose, this.speed, this.level, this.rise, this.held, this.state, this.timer, this.heap]) a.fill(0);
    this.waves = [];
  }

  /** Moves time on by `seconds`. */
  step(seconds: number, touches: readonly Touch[] = []): void {
    const steps = Math.max(1, Math.ceil(seconds / MAX_STEP - 1e-9));
    for (let s = 0; s < steps; s++) this.advance(seconds / steps, touches);
  }

  /** Throws everything near a point outwards, as when a full hand opens. */
  burst(x: number, y: number, radius: number, power = 60): void {
    this.around(x, y, radius, (i, dx, dy, d) => {
      const near = 1 - d / radius;
      // Characters gathered in one point still need a way to go.
      const turn = scatter(i) * Math.PI * 2;
      const ux = d > 0.3 ? dx / d : Math.cos(turn);
      const uy = d > 0.3 ? dy / d : Math.sin(turn);
      const v = power * near * (0.5 + 0.8 * scatter(i + 5));
      this.speed[i * 3]! += ux * v;
      this.speed[i * 3 + 1]! += uy * v;
      this.speed[i * 3 + 2]! += (scatter(i + 9) - 0.5) * 24 * near;
      if (this.feel === 'Fall') this.drop(i);
    });
    if (this.feel === 'Water') this.disturb(x, y, radius * 0.6, 4);
  }

  /** Sends out a ring that throws characters outwards as it passes, as from a thrust palm. */
  wave(x: number, y: number, power = 1): void {
    this.waves.push({ x, y, radius: 0, power });
  }

  /** Scatters every character far outside, so they rush in from all sides. */
  enter(): void {
    this.reset();
    const { cols, rows, pose } = this;
    const far = Math.hypot(cols, this.height) / 2;
    for (let i = 0; i < cols * rows; i++) {
      const dx = (i % cols) + 0.5 - cols / 2;
      const dy = (Math.floor(i / cols) + 0.5) / CELL_ASPECT - this.height / 2;
      const d = Math.hypot(dx, dy) || 1;
      const out = far * (0.7 + 0.9 * scatter(i));
      pose[i * 4] = (dx / d) * out;
      pose[i * 4 + 1] = (dy / d) * out;
      pose[i * 4 + 2] = (scatter(i + 4) - 0.5) * 8;
    }
  }

  /**
   * Says which cells someone stands in front of, 0 or more than 0 per cell.
   * Characters make room around them, and are swept along when they move.
   */
  setBody(cover: ArrayLike<number> | null): void {
    if (!cover) {
      this.body = null;
      return;
    }
    const { cols, rows, pose, speed, state, level } = this;
    const before = this.body;
    const body = (this.body = soften(cover, cols, rows));
    if (!before) return;
    for (let i = 0; i < body.length; i++) {
      if (this.feel === 'Water') {
        level[i] = Math.max(-4, Math.min(4, level[i]! + (body[i]! - before[i]!) * 1.6));
        continue;
      }
      if (state[i] === RESTING) continue;
      const at = this.cellAt(i % cols, Math.floor(i / cols), pose[i * 4]!, pose[i * 4 + 1]!);
      if (at < 0) continue;
      const grown = body[at]! - before[at]!;
      if (grown < 0.02) continue;
      speed[i * 3]! -= this.slopeX(at) * grown * 560;
      speed[i * 3 + 1]! -= this.slopeY(at) * grown * 560;
    }
  }

  /** The cell a character is over right now, or -1 outside the grid. */
  private cellAt(col: number, row: number, shiftX: number, shiftY: number): number {
    const c = Math.floor(col + 0.5 + shiftX);
    const r = Math.floor(row + 0.5 + shiftY * CELL_ASPECT);
    return c < 0 || r < 0 || c >= this.cols || r >= this.rows ? -1 : r * this.cols + c;
  }

  /** How steeply the edge of the body rises here, per cell width. */
  private slopeX(at: number): number {
    const { body, cols } = this;
    const col = at % cols;
    return (body![col + 1 < cols ? at + 1 : at]! - body![col > 0 ? at - 1 : at]!) / 2;
  }

  private slopeY(at: number): number {
    const { body, cols } = this;
    return ((body![at + cols] ?? body![at]!) - (body![at - cols] ?? body![at]!)) * (CELL_ASPECT / 2);
  }

  private advance(dt: number, touches: readonly Touch[]): void {
    this.time += dt;
    const { pose, held } = this;
    for (let i = 0; i < held.length; i++) if (pose[i * 4 + 3]! > 1.5) pose[i * 4 + 3]! -= 2;
    for (const t of touches) {
      if (t.kind === 'gather') this.gather(t, dt);
      else if (this.feel === 'Water') this.disturb(t.x, t.y, t.radius * 1.3, (0.6 + Math.hypot(t.vx, t.vy) * 0.12) * dt * 9);
      else this.push(t, dt);
    }
    this.spread(dt);
    if (this.feel === 'Water') this.ripple(dt);
    this.move(dt);
    for (let i = 0; i < held.length; i++) {
      if (held[i]! <= 0) continue;
      held[i]! -= dt;
      pose[i * 4 + 3]! += 2;
    }
  }

  /** Calls `fn` for each character that is within `radius` of a point right now. */
  private around(x: number, y: number, radius: number, fn: (i: number, dx: number, dy: number, d: number) => void): void {
    const { cols, rows, pose } = this;
    for (let row = 0; row < rows; row++) {
      const hy = (row + 0.5) / CELL_ASPECT - y;
      for (let col = 0; col < cols; col++) {
        const i = row * cols + col;
        const dx = col + 0.5 + pose[i * 4]! - x;
        if (dx > radius || dx < -radius) continue;
        const dy = hy + pose[i * 4 + 1]!;
        const d2 = dx * dx + dy * dy;
        if (d2 < radius * radius) fn(i, dx, dy, Math.sqrt(d2));
      }
    }
  }

  private push(t: Touch, dt: number): void {
    const { speed } = this;
    const fast = Math.hypot(t.vx, t.vy);
    // Characters are carried along by a moving finger, and part around one that's still.
    const carry = (1 - Math.exp(-dt * 26)) * Math.min(1, fast / 12);
    const part = (24 + fast * 5) * dt;
    this.around(t.x, t.y, t.radius, (i, dx, dy, d) => {
      const near = (1 - (d / t.radius) ** 2) ** 2;
      const k = i * 3;
      const nx = d > 0.01 ? dx / d : 0;
      const ny = d > 0.01 ? dy / d : 0;
      speed[k]! += (t.vx * 0.9 - speed[k]!) * near * carry + nx * near * part;
      speed[k + 1]! += (t.vy * 0.9 - speed[k + 1]!) * near * carry + ny * near * part;
      speed[k + 2]! += (nx * t.vy - ny * t.vx) * near * dt * 5;
      if (this.feel === 'Fall' && fast * near > 6) this.drop(i);
    });
  }

  private gather(t: Touch, dt: number): void {
    const { speed } = this;
    const hold = 1 - Math.exp(-dt * 9);
    this.around(t.x, t.y, t.radius, (i, dx, dy, d) => {
      const near = 1 - d / t.radius;
      const nx = d > 0.01 ? dx / d : 0;
      const ny = d > 0.01 ? dy / d : 0;
      const core = t.radius * (0.1 + 0.14 * scatter(i));
      // In towards the hand, round it, and out again when it gets crowded.
      const inward = Math.max(-1, Math.min(1, (d - core) / 3)) * (10 + 46 * near);
      const round = 9 + 20 * near;
      const k = i * 3;
      const grip = hold * Math.min(1, near * 2.2);
      speed[k]! += (t.vx - nx * inward - ny * round - speed[k]!) * grip;
      speed[k + 1]! += (t.vy - ny * inward + nx * round - speed[k + 1]!) * grip;
      speed[k + 2]! += near * dt * 14 * (scatter(i + 3) - 0.5);
      // Only what's in the hand comes to the front, not all that's on its way.
      if (near > 0.6) this.held[i] = IN_FRONT;
      if (this.feel === 'Fall') this.lift(i);
    });
  }

  /** Moves the shock waves outwards. */
  private spread(dt: number): void {
    const { speed } = this;
    const end = Math.hypot(this.cols, this.height);
    for (const w of this.waves) {
      w.radius += WAVE_SPEED * dt;
      const left = w.power * (1 - w.radius / end) ** 1.5 || 0;
      this.around(w.x, w.y, w.radius + WAVE_WIDTH, (i, dx, dy, d) => {
        const near = 1 - Math.abs(d - w.radius) / WAVE_WIDTH;
        if (near <= 0) return;
        if (this.feel === 'Water') {
          this.level[i] = Math.min(4, this.level[i]! + near * left * dt * 60);
          return;
        }
        const force = near * left * dt * 900;
        speed[i * 3]! += (dx / (d || 1)) * force;
        speed[i * 3 + 1]! += (dy / (d || 1)) * force;
        speed[i * 3 + 2]! += (scatter(i + 9) - 0.5) * force * 0.5;
        if (this.feel === 'Fall' && left > 0.45) this.drop(i);
      });
    }
    this.waves = this.waves.filter((w) => w.radius < end);
  }

  private move(dt: number): void {
    const { cols, rows, pose, speed, state, level, feel, time } = this;
    const { pull, drag } = BODIES[feel];
    const slow = Math.exp(-drag * dt);
    const slowTurn = Math.exp(-(drag * 0.7 + 1) * dt);
    const turnPull = Math.min(pull, 60);
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const i = row * cols + col;
        const p = i * 4;
        const v = i * 3;
        if (state[i] !== ON_GRID && this.fall(i, col, row, dt)) continue;

        let wantX = 0;
        let wantY = 0;
        if (feel === 'Water') {
          const left = level[col > 0 ? i - 1 : i]!;
          const right = level[col + 1 < cols ? i + 1 : i]!;
          const up = level[row > 0 ? i - cols : i]!;
          const down = level[row + 1 < rows ? i + cols : i]!;
          wantX = Math.max(-2.5, Math.min(2.5, (left - right) * 2.2));
          wantY = Math.max(-2.5, Math.min(2.5, (up - down) * 2.2));
        }
        const ox = pose[p]!;
        const oy = pose[p + 1]!;
        const at = this.body ? this.cellAt(col, row, ox, oy) : -1;
        if (at >= 0) {
          wantX -= this.slopeX(at) * BERTH;
          wantY -= this.slopeY(at) * BERTH;
        }
        let ax = (wantX - ox) * pull;
        let ay = (wantY - oy) * pull;
        if (feel === 'Float') {
          // Slow currents, felt only by characters that are away from home. Always weaker than the pull, so all get back.
          const away = Math.min(1, Math.hypot(ox, oy) / 3);
          ax += Math.sin(oy * 0.35 + row * 0.21 + time * 0.7) * 2.2 * away;
          ay += Math.cos(ox * 0.3 + col * 0.17 - time * 0.6) * 2.2 * away;
        }
        speed[v] = limit((speed[v]! + ax * dt) * slow);
        speed[v + 1] = limit((speed[v + 1]! + ay * dt) * slow);
        speed[v + 2] = (speed[v + 2]! - pose[p + 2]! * turnPull * dt) * slowTurn;
        pose[p] = ox + speed[v]! * dt;
        pose[p + 1] = oy + speed[v + 1]! * dt;
        pose[p + 2]! += speed[v + 2]! * dt;
        const fast = feel === 'Water' ? Math.abs(level[i]!) * 0.35 : Math.hypot(speed[v]!, speed[v + 1]!) / 45;
        pose[p + 3]! += (Math.min(1, fast) - pose[p + 3]!) * Math.min(1, dt * 9);
      }
    }
  }

  // ---- Water ----

  private disturb(x: number, y: number, radius: number, power: number): void {
    const { cols, rows, level } = this;
    for (let row = 0; row < rows; row++) {
      const dy = (row + 0.5) / CELL_ASPECT - y;
      if (Math.abs(dy) > radius) continue;
      for (let col = 0; col < cols; col++) {
        const d = Math.hypot(col + 0.5 - x, dy) / radius;
        if (d >= 1) continue;
        const i = row * cols + col;
        level[i] = Math.min(4, Math.max(-4, level[i]! + (1 - d * d) ** 2 * power));
      }
    }
  }

  private ripple(dt: number): void {
    const { cols, rows, level, rise } = this;
    // Rows are further apart than columns, so waves still make circles.
    const down2 = CELL_ASPECT * CELL_ASPECT;
    const fade = Math.exp(-0.7 * dt);
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const i = row * cols + col;
        const here = level[i]!;
        const across = level[col > 0 ? i - 1 : i]! + level[col + 1 < cols ? i + 1 : i]! - 2 * here;
        const along = level[row > 0 ? i - cols : i]! + level[row + 1 < rows ? i + cols : i]! - 2 * here;
        rise[i] = (rise[i]! + (across + along * down2) * 620 * dt) * fade;
      }
    }
    for (let i = 0; i < level.length; i++) level[i] = (level[i]! + rise[i]! * dt) * fade;
  }

  // ---- Fall ----

  private drop(i: number): void {
    if (this.state[i] === RESTING) this.heap[this.column[i]!]!--;
    this.state[i] = FALLING;
  }

  /** Takes a character out of the air or the heap, so a hand can hold it. */
  private lift(i: number): void {
    this.drop(i);
    this.timer[i] = 0;
  }

  /** Moves a falling or resting character. Returns false once it's on its way home. */
  private fall(i: number, col: number, row: number, dt: number): boolean {
    const { pose, speed, state, timer, heap, column, restY, cols } = this;
    const p = i * 4;
    const v = i * 3;
    if (state[i] === RESTING) {
      timer[i]! -= dt;
      pose[p + 3]! *= 0.95;
      const nudged = Math.hypot(speed[v]!, speed[v + 1]!) > 10;
      if (timer[i]! > 0 && !nudged) {
        const homeY = (row + 0.5) / CELL_ASPECT;
        pose[p + 1]! += (restY[i]! - homeY - pose[p + 1]!) * Math.min(1, dt * 20);
        speed[v] = speed[v + 1] = 0;
        return true;
      }
      heap[column[i]!]!--;
      state[i] = nudged ? FALLING : ON_GRID;
      if (!nudged) return false;
    }

    const slow = Math.exp(-0.5 * dt);
    speed[v] = limit(speed[v]! * slow);
    speed[v + 1] = limit(speed[v + 1]! * slow + 130 * dt);
    pose[p]! += speed[v]! * dt;
    pose[p + 1]! += speed[v + 1]! * dt;
    pose[p + 2]! += speed[v + 2]! * dt;
    pose[p + 3] = Math.min(1, Math.hypot(speed[v]!, speed[v + 1]!) / 70);

    // The sides are walls.
    let x = col + 0.5 + pose[p]!;
    if (x < 0.5 || x > cols - 0.5) {
      x = Math.min(cols - 0.5, Math.max(0.5, x));
      pose[p] = x - col - 0.5;
      speed[v]! *= -0.4;
    }
    let c = Math.min(cols - 1, Math.max(0, Math.floor(x)));
    const floor = (at: number): number => this.height - 0.5 - heap[at]! * HEAP_STEP;
    const y = (row + 0.5) / CELL_ASPECT + pose[p + 1]!;
    if (y < floor(c) || speed[v + 1]! < 0) return true;
    pose[p + 1]! -= y - floor(c);

    if (speed[v + 1]! > 34) {
      // One bounce, a little to the side.
      speed[v + 1]! *= -0.28;
      speed[v]! += (scatter(i + 2) - 0.5) * 16;
      return true;
    }
    // Roll down to a lower neighbour, so heaps get slopes instead of towers.
    for (let roll = 0; roll < 6; roll++) {
      const left = c > 0 ? heap[c - 1]! : Infinity;
      const right = c + 1 < cols ? heap[c + 1]! : Infinity;
      if (Math.min(left, right) >= heap[c]! - 1) break;
      c += left < right ? -1 : 1;
    }
    pose[p] = c - col + (scatter(i + 7) - 0.5) * 0.6;
    restY[i] = floor(c);
    column[i] = c;
    heap[c]!++;
    state[i] = RESTING;
    timer[i] = HEAP_REST + scatter(i + 1) * 2.5;
    speed[v] = speed[v + 1] = speed[v + 2] = 0;
    return true;
  }
}

/** Blurs a shape, twice, so its edge becomes a slope. */
function soften(cover: ArrayLike<number>, cols: number, rows: number): Float32Array {
  let from = Float32Array.from(cover, (v) => (v > 0 ? 1 : 0));
  let to = new Float32Array(from.length);
  const blur = (length: number, lines: number, step: number, next: number, reach: number): void => {
    for (let line = 0; line < lines; line++) {
      const start = line * next;
      const get = (k: number): number => from[start + Math.max(0, Math.min(length - 1, k)) * step]!;
      let sum = 0;
      for (let k = -reach; k <= reach; k++) sum += get(k);
      for (let k = 0; k < length; k++) {
        to[start + k * step] = sum / (reach * 2 + 1);
        sum += get(k + reach + 1) - get(k - reach);
      }
    }
    [from, to] = [to, from];
  };
  for (let pass = 0; pass < 2; pass++) {
    blur(cols, rows, 1, cols, EDGE);
    blur(rows, cols, cols, 1, Math.round(EDGE * CELL_ASPECT));
  }
  return from;
}

const limit = (v: number): number => Math.max(-TOP_SPEED, Math.min(TOP_SPEED, v));
