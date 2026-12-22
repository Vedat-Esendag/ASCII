import { CELL_H, CELL_W, noise2, type Tick } from '@ascii-scene-studio/engine';
import { clamp01, rnd } from '../util';

/** The ways a still picture can move. Every one of them meets itself at the end of the loop. */
export const MOTIONS = ['Still', 'Water', 'Flow', 'Ripple', 'Sway', 'Breathe', 'Shimmer', 'Glitch'] as const;
export type MotionName = (typeof MOTIONS)[number];

export interface MotionOptions {
  type: MotionName;
  /** 0..1. */
  amount: number;
  /** Whole number of cycles per loop, so the end meets the start. */
  cycles: number;
  /** Direction in degrees, for Flow. 0 = right, 90 = down. */
  angle: number;
  /** Flow only: 0 = straight, 1 = bends along the lines of the picture. */
  follow: number;
}

/** Where one cell looks in the picture, instead of straight ahead. In zones. */
export interface Shift {
  dx: number;
  dy: number;
  /** A second place to look, mixed in by `mix`. Used to hide the restart of a flow. */
  dx2: number;
  dy2: number;
  mix: number;
  /** Multiplies the brightness. */
  gain: number;
}

/** The area that moves, in cells. */
export interface Bounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface MotionSpace {
  cols: number;
  rows: number;
  bounds: Bounds;
  /** Direction of the picture's lines per cell, as (x, y, strength). Only needed for Flow. */
  tangents?: Float32Array;
}

/** Used when nothing sets a loop, such as in tests. */
export const DEFAULT_LOOP = 6;

/** Position in the loop, 0..1. */
export const loopPhase = (tick: Tick): number => {
  const loop = tick.loop ?? DEFAULT_LOOP;
  return (((tick.time / loop) % 1) + 1) % 1;
};

const TAU = Math.PI * 2;
const fract = (v: number): number => v - Math.floor(v);

/** Sets up a motion for one frame. The returned function fills `out` for a cell. */
export function motionFrame(o: MotionOptions, s: MotionSpace, tick: Tick): (x: number, y: number, out: Shift) => void {
  const phase = loopPhase(tick);
  const m = Math.max(1, Math.round(o.cycles));
  const phi = TAU * phase * m;
  const unit = s.rows * CELL_H; // zones from top to bottom: sizes stay the same at every density
  const { left, top, right, bottom } = s.bounds;
  const tall = Math.max(1, bottom - top);
  // Height above and across, in shares of the picture's height, so shapes aren't stretched.
  const across = (x: number): number => (x * CELL_W) / unit;

  switch (o.type) {
    case 'Water': {
      const size = o.amount * unit * 0.045;
      return (x, y, out) => {
        // Waves crowd together towards the far edge, as they do on a real lake.
        const near = clamp01((y - top) / tall);
        const line = Math.log(near + 0.1);
        const scale = 0.25 + near;
        const u = across(x);
        const a = Math.sin(line * 24 - phi + u * 3);
        const b = Math.sin(line * 41 + u * 9 - phi * 2);
        out.dx = size * scale * (a * 0.7 + b * 0.3);
        out.dy = size * scale * 0.4 * Math.sin(line * 31 - phi + u * 5);
        out.gain = 1 + o.amount * 0.35 * Math.max(0, a * b) + o.amount * 0.12 * a;
      };
    }
    case 'Flow': {
      const reach = o.amount * unit * 0.16;
      const dirX = Math.cos((o.angle * Math.PI) / 180);
      const dirY = Math.sin((o.angle * Math.PI) / 180);
      return (x, y, out) => {
        let fx = dirX;
        let fy = dirY;
        if (o.follow > 0 && s.tangents) {
          // The part of the direction that runs along the picture's own lines.
          const i = (y * s.cols + x) * 3;
          const tx = s.tangents[i]!;
          const ty = s.tangents[i + 1]!;
          const k = o.follow * s.tangents[i + 2]!;
          const along = tx * dirX + ty * dirY;
          fx = dirX * (1 - k) + tx * along * k;
          fy = dirY * (1 - k) + ty * along * k;
        }
        // Two copies slide and take turns fading, so neither is ever seen jumping back.
        const at = fract(phase * m + noise2(across(x) * 5 + 3, (y / s.rows) * 5));
        const other = fract(at + 0.5);
        out.dx = -fx * reach * (at - 0.5);
        out.dy = -fy * reach * (at - 0.5);
        out.dx2 = -fx * reach * (other - 0.5);
        out.dy2 = -fy * reach * (other - 0.5);
        out.mix = Math.abs(1 - 2 * at);
      };
    }
    case 'Ripple': {
      const cx = across((left + right) / 2);
      const cy = (top + bottom) / 2 / s.rows;
      const size = o.amount * unit * 0.035;
      return (x, y, out) => {
        const vx = across(x) - cx;
        const vy = y / s.rows - cy;
        const r = Math.hypot(vx, vy) + 1e-4;
        const wave = Math.sin(r * 42 - phi);
        const fade = Math.exp(-r * 1.6) * Math.min(1, r * 12);
        out.dx = (vx / r) * wave * size * fade;
        out.dy = (vy / r) * wave * size * fade;
        out.gain = 1 + o.amount * 0.45 * wave * fade;
      };
    }
    case 'Sway': {
      const size = o.amount * unit * 0.06;
      return (x, y, out) => {
        // Rooted at the bottom, free at the top.
        const free = clamp01((bottom - y) / tall) ** 1.6;
        const u = across(x);
        out.dx = size * free * (Math.sin(phi - u * 5) + 0.35 * Math.sin(phi * 2 - u * 13 + 1.3));
        out.dy = Math.abs(out.dx) * 0.12;
      };
    }
    case 'Breathe': {
      const k = (o.amount * 0.22 * (1 - Math.cos(phi))) / 2;
      const cx = (left + right) / 2;
      const cy = (top + bottom) / 2;
      return (x, y, out) => {
        out.dx = -(x - cx) * CELL_W * k;
        out.dy = -(y - cy) * CELL_H * k;
      };
    }
    case 'Glitch': {
      // Bands of rows jump sideways in short bursts. 24 fixed moments per cycle.
      const beat = Math.floor(phase * m * 24);
      const live = rnd(beat * 7 + 1) > 0.55;
      const band = Math.max(1, Math.round(s.rows / 22));
      return (_x, y, out) => {
        if (!live) return;
        const b = Math.floor(y / band);
        const pick = rnd(b * 31 + beat * 17);
        if (pick < 1 - 0.5 * o.amount) return;
        out.dx = (rnd(b * 13 + beat * 5) - 0.5) * unit * 0.35 * o.amount;
        out.gain = 1.15;
      };
    }
    default:
      return () => {};
  }
}

/**
 * The direction the picture's lines run in, per cell: (x, y, strength). Found
 * from how brightness changes nearby, and smoothed so neighbours agree.
 */
export function lineDirections(lum: Float32Array, cols: number, rows: number): Float32Array {
  const w = cols * CELL_W;
  const h = rows * CELL_H;
  const n = cols * rows;
  let xx = new Float32Array(n);
  let xy = new Float32Array(n);
  let yy = new Float32Array(n);
  for (let y = 1; y < h - 1; y++) {
    const row = Math.floor(y / CELL_H) * cols;
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const gx = lum[i + 1]! - lum[i - 1]!;
      const gy = lum[i + w]! - lum[i - w]!;
      const c = row + Math.floor(x / CELL_W);
      xx[c]! += gx * gx;
      xy[c]! += gx * gy;
      yy[c]! += gy * gy;
    }
  }
  const smooth = (src: Float32Array): Float32Array<ArrayBuffer> => {
    const out = new Float32Array(n);
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        let sum = 0;
        for (let j = -1; j <= 1; j++) {
          for (let i = -2; i <= 2; i++) {
            sum += src[Math.min(rows - 1, Math.max(0, y + j)) * cols + Math.min(cols - 1, Math.max(0, x + i))]!;
          }
        }
        out[y * cols + x] = sum / 15;
      }
    }
    return out;
  };
  for (let pass = 0; pass < 2; pass++) {
    xx = smooth(xx);
    xy = smooth(xy);
    yy = smooth(yy);
  }
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    // The line runs at right angles to the strongest change.
    const angle = 0.5 * Math.atan2(2 * xy[i]!, xx[i]! - yy[i]!) + Math.PI / 2;
    const sum = xx[i]! + yy[i]!;
    const spread = Math.hypot(xx[i]! - yy[i]!, 2 * xy[i]!);
    out[i * 3] = Math.cos(angle);
    out[i * 3 + 1] = Math.sin(angle);
    out[i * 3 + 2] = sum > 1e-5 ? Math.min(1, (spread / sum) * 1.4) : 0;
  }
  return out;
}
