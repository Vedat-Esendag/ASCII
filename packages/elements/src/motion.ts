import { CELL_ASPECT, CharGrid, hex, mix, type RGB, type Tick } from '@ascii-scene-studio/engine';
import { clamp01, rampChar, rnd, wrap, type ColorInput, type Element } from './util';

const toRgb = (c: ColorInput): RGB => (typeof c === 'string' ? hex(c) : c);

/** Slow colour waves that flow across the grid. */
export interface PlasmaOptions {
  /** Size of the waves in cells. Smaller is busier. Default 0.12. */
  scale?: number;
  /** Speed of the flow. Default 0.6. */
  speed?: number;
  colorA?: ColorInput;
  colorB?: ColorInput;
  depth?: number;
}

export function plasma({
  scale = 0.12,
  speed = 0.6,
  colorA = hex('#7cffb2'),
  colorB = hex('#ffb454'),
  depth = 0.4,
}: PlasmaOptions = {}): Element {
  const a = toRgb(colorA);
  const b = toRgb(colorB);
  const ramp = ' ·:+*#';
  return (grid: CharGrid, tick: Tick): void => {
    const t = tick.time * speed;
    for (let y = 0; y < grid.rows; y++) {
      for (let x = 0; x < grid.cols; x++) {
        // Cells are taller than wide, so x is scaled to keep waves round.
        const px = x * CELL_ASPECT;
        const py = y;
        const v =
          Math.sin(px * scale * 4 + t) +
          Math.sin(py * scale * 5 - t * 0.7) +
          Math.sin((px + py) * scale * 3 + t * 0.5) +
          Math.sin(Math.hypot(px - (grid.cols * CELL_ASPECT) / 2, py - grid.rows / 2) * scale * 3 - t);
        const k = clamp01((v + 4) / 8);
        grid.set(x, y, rampChar(ramp, k), mix(a, b, k), 0.2 + 0.5 * k, depth);
      }
    }
  };
}

/** Rings rushing toward the middle of the screen. */
export interface TunnelOptions {
  /** How many rings are on screen at once. Default 8. */
  rings?: number;
  /** Speed of the rush. Default 1.2. */
  speed?: number;
  color?: ColorInput;
  depth?: number;
}

export function tunnel({ rings = 8, speed = 1.2, color = hex('#7cffb2'), depth = 0.4 }: TunnelOptions = {}): Element {
  const c = toRgb(color);
  return (grid: CharGrid, tick: Tick): void => {
    const cx = grid.cols / 2;
    const cy = grid.rows / 2;
    for (let y = 0; y < grid.rows; y++) {
      for (let x = 0; x < grid.cols; x++) {
        const dx = (x - cx) * CELL_ASPECT;
        const dy = y - cy;
        const r = Math.hypot(dx, dy) + 0.5;
        // Rings get closer together near the middle, like a real tunnel.
        const phase = wrap(rings / r + tick.time * speed, 1);
        const band = clamp01(1 - Math.abs(phase - 0.5) * 6);
        if (band < 0.05) continue;
        const fade = clamp01(r / 6);
        grid.set(x, y, rampChar(' ·-=+#', band * fade), c, (0.2 + 0.7 * band) * fade, depth);
      }
    }
  };
}

/** Columns of falling characters with a bright head and a fading trail. */
export interface MatrixOptions {
  /** Fall speed in cells per second. Default 14. */
  speed?: number;
  /** Longest trail in cells. Default 16. */
  trail?: number;
  color?: ColorInput;
  depth?: number;
}

const GLYPHS = '01#$%&*+=<>/\\|';

export function matrix({ speed = 14, trail = 16, color = hex('#7cffb2'), depth = 0.5 }: MatrixOptions = {}): Element {
  const c = toRgb(color);
  return (grid: CharGrid, tick: Tick): void => {
    for (let x = 0; x < grid.cols; x++) {
      const v = 0.5 + rnd(x * 17 + 3) * 1.0; // each column has its own speed
      const len = 6 + Math.floor(rnd(x * 29 + 5) * trail);
      const span = grid.rows + len;
      const head = wrap(rnd(x * 7 + 1) * span + tick.time * speed * v, span);
      for (let k = 0; k <= len; k++) {
        const y = Math.floor(head) - k;
        if (y < 0 || y >= grid.rows) continue;
        const fade = 1 - k / len;
        // Characters flicker as the trail falls.
        const pick = Math.floor(rnd(x * 131 + y * 37 + Math.floor(tick.time * 10)) * GLYPHS.length);
        const headColor = k === 0 ? mix(c, { r: 1, g: 1, b: 1 }, 0.6) : c;
        grid.set(x, y, GLYPHS.charAt(pick), headColor, (k === 0 ? 1 : 0.15 + 0.6 * fade) * 0.9, depth);
      }
    }
  };
}

/** Embers that rise from the bottom and cool as they go. */
export interface SparksOptions {
  /** How many embers. Default 140. */
  amount?: number;
  /** Rise speed: how many times each ember climbs per 10 seconds. Default 1. */
  rate?: number;
  hot?: ColorInput;
  cool?: ColorInput;
  depth?: number;
}

export function sparks({
  amount = 140,
  rate = 1,
  hot = hex('#ffb454'),
  cool = hex('#ff5a3c'),
  depth = 0.3,
}: SparksOptions = {}): Element {
  const h = toRgb(hot);
  const k2 = toRgb(cool);
  return (grid: CharGrid, tick: Tick): void => {
    for (let i = 0; i < amount; i++) {
      const life = wrap(tick.time * rate * 0.1 + rnd(i + 1), 1);
      const x = rnd(i * 3 + 2) * grid.cols + Math.sin(life * 6 + i) * 1.5;
      const y = grid.rows * (1 - life);
      const cx = Math.floor(wrap(x, grid.cols));
      const cy = Math.floor(y);
      if (cy < 0 || cy >= grid.rows) continue;
      grid.set(cx, cy, life < 0.5 ? '*' : '+', mix(h, k2, life), 1 - life * 0.7, depth);
    }
  };
}

/** Rolling water: rows of waves that fill the lower half of the screen. */
export interface WavesOptions {
  /** Wave speed. Default 1. */
  speed?: number;
  /** Surface height, 0..1 from the top. Default 0.55. */
  level?: number;
  near?: ColorInput;
  far?: ColorInput;
  depth?: number;
}

export function waves({
  speed = 1,
  level = 0.55,
  near = hex('#2a9d8f'),
  far = hex('#0b3d4f'),
  depth = 0.6,
}: WavesOptions = {}): Element {
  const n = toRgb(near);
  const f = toRgb(far);
  return (grid: CharGrid, tick: Tick): void => {
    const t = tick.time * speed;
    const top = grid.rows * level;
    for (let x = 0; x < grid.cols; x++) {
      const surface = top + Math.sin(x * 0.12 + t) * 1.6 + Math.sin(x * 0.05 - t * 0.6) * 1.4;
      for (let y = Math.floor(surface); y < grid.rows; y++) {
        if (y < 0) continue;
        const depthRow = (y - top) / (grid.rows - top);
        const ch = y - surface < 1 ? '~' : depthRow < 0.5 ? '-' : '_';
        grid.set(x, y, ch, mix(f, n, clamp01(1 - depthRow)), 0.35 + 0.4 * (1 - depthRow), depth);
      }
    }
  };
}
