import { CELL_ASPECT, flatShapes, hex, mix, noise2, type GlyphSource } from '@ascii-scene-studio/engine';
import { Light } from './light';
import { clamp01, rnd, smoothstep, wrap, type Element } from './util';

const WHITE = { r: 1, g: 1, b: 1 };

export interface PlasmaOptions {
  /** Size of the waves. Smaller is busier. */
  scale?: number;
  speed?: number;
  colorA?: string;
  colorB?: string;
}

/** Slow colour waves that flow into each other. */
export function plasma(
  { scale = 0.12, speed = 0.6, colorA = '#2b59ff', colorB = '#ff5fa2' }: PlasmaOptions = {},
  glyphs: GlyphSource = flatShapes,
): Element {
  const a = hex(colorA);
  const b = hex(colorB);
  const light = new Light(glyphs, 0.75);

  return (grid, tick) => {
    const t = tick.time * speed;
    const wide = (grid.cols * CELL_ASPECT) / grid.rows;
    const k = 1.2 / Math.max(0.02, scale);
    light.begin(grid);
    for (let y = 0; y < grid.rows; y++) {
      for (let x = 0; x < grid.cols; x++) {
        const u = (x * CELL_ASPECT) / grid.rows;
        const v = y / grid.rows;
        const wave =
          Math.sin(u * k * 0.9 + t * 1.3) +
          Math.sin(v * k * 1.1 - t) +
          Math.sin((u + v) * k * 0.7 + t * 0.6) +
          Math.sin(Math.hypot(u - wide / 2, v - 0.5) * k * 1.3 - t * 1.1);
        const at = 0.5 + 0.5 * Math.sin(wave * 1.6);
        light.add(x, y, mix(a, b, at), 0.12 + 0.88 * smoothstep(0.1, 1, 0.5 + wave / 6));
      }
    }
    light.end(grid);
  };
}

export interface TunnelOptions {
  /** How close together the rings are. */
  rings?: number;
  speed?: number;
  color?: string;
}

/** Flying through a tunnel of rings, with beams along its walls. */
export function tunnel(
  { rings = 8, speed = 1.2, color = '#7cffb2' }: TunnelOptions = {},
  glyphs: GlyphSource = flatShapes,
): Element {
  const c = hex(color);
  const light = new Light(glyphs, 0.6);

  return (grid, tick) => {
    light.begin(grid);
    for (let y = 0; y < grid.rows; y++) {
      for (let x = 0; x < grid.cols; x++) {
        const dx = ((x + 0.5 - grid.cols / 2) * CELL_ASPECT) / grid.rows;
        const dy = (y + 0.5) / grid.rows - 0.5;
        const r = Math.hypot(dx, dy) + 0.004;
        const far = 0.12 / r; // distance along the tunnel
        const ring = Math.abs(wrap(far * rings + tick.time * speed, 1) - 0.5) * 2;
        const beam = Math.abs(Math.cos(Math.atan2(dy, dx) * 4 + far * 1.4 + tick.time * 0.25)) ** 18;
        // The far end lies in the dark, and thin rings there would only flicker.
        const seen = smoothstep(0.03, 0.42, r);
        const glow = ring ** 7 + beam * 0.45 + 0.05;
        light.add(x, y, mix(c, WHITE, ring ** 20 * 0.5), glow * seen);
      }
    }
    light.end(grid);
  };
}

export interface MatrixOptions {
  /** Fall speed in rows per second. */
  speed?: number;
  /** Longest trail in rows. */
  trail?: number;
  color?: string;
}

const SYMBOLS = '0123456789ABCDEFGHJKLMNPRSTUVXYZ:=*+<>|#$%&';

/** Columns of falling characters with a bright head and a fading trail. */
export function matrix({ speed = 14, trail = 16, color = '#7cffb2' }: MatrixOptions = {}): Element {
  const c = hex(color);
  const head = mix(c, WHITE, 0.75);

  return (grid, tick) => {
    for (let x = 0; x < grid.cols; x++) {
      const pace = 0.5 + rnd(x * 17 + 3);
      const long = 6 + Math.floor(rnd(x * 29 + 5) * trail);
      const span = grid.rows + long;
      const tip = Math.floor(wrap(rnd(x * 7 + 1) * span + tick.time * speed * pace, span));
      for (let k = 0; k <= long; k++) {
        const y = tip - k;
        if (y < 0 || y >= grid.rows) continue;
        // Characters stay where they are while the light passes over them. Now and then one changes.
        const seed = x * 131 + y * 37;
        const turn = Math.floor(tick.time * 2.5 + rnd(seed) * 9);
        const mark = SYMBOLS.charAt(Math.floor(rnd(seed + turn * 7) * SYMBOLS.length));
        const fade = (1 - k / (long + 1)) ** 1.4;
        grid.set(x, y, mark, k === 0 ? head : c, k === 0 ? 1 : 0.1 + 0.75 * fade);
        grid.fill(x, y, c, k === 0 ? 0.4 : 0.22 * fade);
      }
    }
  };
}

export interface SparksOptions {
  /** How many embers. */
  amount?: number;
  /** How many times each ember climbs in 10 seconds. */
  rate?: number;
  /** Height of the fire below them, 0..1. */
  fire?: number;
  hot?: string;
  cool?: string;
}

/** Embers that rise from a fire and cool as they go. */
export function sparks(
  { amount = 140, rate = 1, fire = 0.5, hot = '#ffb454', cool = '#ff3d1f' }: SparksOptions = {},
  glyphs: GlyphSource = flatShapes,
): Element {
  const h = hex(hot);
  const k = hex(cool);
  const light = new Light(glyphs, 0.5);

  return (grid, tick) => {
    const { cols, rows } = grid;
    const t = tick.time;
    light.begin(grid);
    const tall = fire * 0.7;
    for (let y = Math.floor(rows * (1 - tall)); fire > 0 && y < rows; y++) {
      const v = (1 - (y + 0.5) / rows) / tall; // 0 at the bottom, 1 at the tips
      for (let x = 0; x < cols; x++) {
        const u = (x * CELL_ASPECT) / rows;
        const sway = (noise2(u * 2.5, t * 0.6) - 0.5) * 0.5 * v;
        const n = noise2((u + sway) * 7, v * 2.4 - t * 1.7) * 0.55 + noise2((u + sway) * 19 + 5, v * 6 - t * 3.2) * 0.45;
        const flame = clamp01((n * 1.45 - v - 0.12) * 1.5);
        if (flame > 0.01) light.add(x, y, mix(k, h, flame), 0.1 + flame * 1.05);
      }
    }
    for (let i = 0; i < amount; i++) {
      const life = wrap(t * rate * 0.1 * (0.7 + 0.6 * rnd(i + 40)) + rnd(i + 1), 1);
      const x = rnd(i * 3 + 2) * cols + (Math.sin(life * 9 + i) + Math.sin(life * 23 + i * 2)) * rows * 0.02;
      const y = rows * (1 - life * (0.6 + 0.5 * rnd(i + 80)));
      const flicker = 0.75 + 0.25 * Math.sin(t * 9 + i * 5);
      const size = rnd(i + 120) ** 2;
      light.glow(wrap(x, cols), y, 0.75 + rows * 0.014 * size, mix(h, k, life), (1 - life) ** 0.7 * flicker * (1 + size));
    }
    light.end(grid);
  };
}

export interface WavesOptions {
  speed?: number;
  /** Where the horizon is, 0..1 from the top. */
  level?: number;
  near?: string;
  far?: string;
  /** Strength of the moonlight on the water, 0..1. */
  shine?: number;
  /** Where the moonlight falls, 0..1 from the left. */
  shineX?: number;
}

const MOONLIGHT = hex('#fff3d6');

/** The sea, from the horizon to the shore. */
export function waves(
  { speed = 1, level = 0.55, near = '#1f8fa8', far = '#0d2c52', shine = 0.6, shineX = 0.7 }: WavesOptions = {},
  glyphs: GlyphSource = flatShapes,
): Element {
  const n = hex(near);
  const f = hex(far);
  const light = new Light(glyphs, 0.65);

  return (grid, tick) => {
    const t = tick.time * speed;
    const wide = (grid.cols * CELL_ASPECT) / grid.rows;
    light.begin(grid);
    for (let y = Math.floor(level * grid.rows); y < grid.rows; y++) {
      const v = clamp01(((y + 0.5) / grid.rows - level) / (1 - level)); // 0 at the horizon, 1 at the shore
      const away = 1 / (v + 0.09);
      const calm = clamp01(0.25 + v * 5); // far waves are too small to see one by one
      const water = mix(f, n, v ** 0.7);
      for (let x = 0; x < grid.cols; x++) {
        const u = (x * CELL_ASPECT) / grid.rows - wide / 2;
        const px = u * away;
        const swell = noise2(px * 1.3 + 40, away * 3 + t * 0.6);
        const chop = noise2(px * 4.5 + 9, away * 8 + t);
        const h = 0.5 + (swell * 0.55 + chop * 0.45 - 0.5) * calm;
        const crest = smoothstep(0.62, 0.86, h);
        light.add(x, y, mix(water, WHITE, crest * 0.55), 0.16 + 0.5 * h * h + crest * 0.6);
        if (shine > 0) {
          const off = (u + wide / 2 - shineX * wide) / (0.05 + 0.2 * v);
          const glint = Math.exp(-off * off) * smoothstep(0.4, 0.72, h);
          if (glint > 0.02) light.add(x, y, MOONLIGHT, glint * shine * 1.3);
        }
      }
    }
    light.end(grid);
  };
}
