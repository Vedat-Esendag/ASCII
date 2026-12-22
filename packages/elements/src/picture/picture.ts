import {
  BRAILLE,
  BRAILLE_BITS,
  CELL_H,
  CELL_W,
  QUADRANTS,
  ZONES,
  type CharGrid,
  type Charset,
  type GlyphSource,
  type RGB,
  type Tick,
} from '@ascii-scene-studio/engine';
import type { ImageLike } from '../registry';
import { clamp01, rnd, type Element } from '../util';
import { ALTS, Matcher } from './match';
import { DEFAULT_LOOP, lineDirections, loopPhase, motionFrame, type Bounds, type MotionOptions, type Shift } from './motion';
import { zonesOf, type Frame, type Zones } from './resample';
import { NO_LEVELS, applyTone, brightnessOf, colorTone, findLevels, luma, type Levels, type ToneOptions } from './tone';

export type PictureMode = 'glyphs' | 'pixels' | 'braille' | 'words';

export interface PictureOptions {
  /** How cells are drawn: chosen characters, coloured blocks, braille dots, or running text. */
  mode: PictureMode;
  /** Characters to choose from, in any order. Used by `glyphs`. */
  chars: string;
  /** Text to write across the picture. Used by `words`. */
  words: string;
  /** Mix light, regular and bold letters, for finer tones. */
  weights: boolean;
  /** How strongly characters follow the shapes in the picture, 0..1. */
  follow: number;
  tone: Omit<ToneOptions, 'darkLines'>;
  invert: boolean;
  /** 0..1: flat areas take turns between characters that fit about equally well, instead of repeating one. */
  variety: number;
  /** 0..1: mixes neighbouring characters, so few characters can show many tones. */
  dither: number;
  colors: 'original' | 'one' | 'gradient';
  /** 1 = unchanged. */
  saturation: number;
  ink: RGB;
  /** Colours from the least ink to the most. */
  gradient: [RGB, RGB, RGB];
  /** 0 = every character at full colour, 1 = dark areas are dim too. */
  shading: number;
  /** Colour behind the characters, 0..1. */
  fill: number;
  /** For video, 0..1: ignore small noise, so characters hold still. */
  steady: number;
  motion: MotionOptions;
}

/** What a picture layer needs from the scene around it. */
export interface PictureSpace {
  frame: Frame;
  /** The colour behind everything. A light one switches to ink on paper. */
  ground: RGB;
  glyphs: GlyphSource;
  /** Strength per cell when only part of the picture is used. */
  mask?: (cols: number, rows: number) => Float32Array;
}

/** Font weights used when letters may be light or bold. */
const WEIGHTS = [300, 500, 800] as const;

/** How much worse than the best a character may fit, at full variety. */
const SLACK = 0.06;

/**
 * In a moving picture, colours change on every frame, but a character is only
 * chosen anew this many times a second. Faster looks like noise.
 */
const CHOICES_PER_SECOND = 8;
/** Cells choose in turns, so the picture never jumps as a whole. */
const TURNS = 6;

/** Parts of a cell each quadrant covers: top left, top right, bottom left, bottom right. */
const QUAD_PARTS = [0, 1, 2, 3].map((q) =>
  Array.from({ length: ZONES }, (_, k) => {
    const x = k % CELL_W;
    const y = Math.floor(k / CELL_W);
    const across = x === 1 ? 0.5 : x === (q % 2) * 2 ? 1 : 0;
    const down = y === 2 ? 0.5 : y < 2 === q < 2 ? 1 : 0;
    return (across * down) / (1.5 * 2.5);
  }),
);

/** How much each zone counts towards each of the 8 braille dots. */
const DOT_PARTS = Array.from({ length: 8 }, (_, d) => {
  const cx = ((d % 2) + 0.5) * (CELL_W / 2);
  const cy = (Math.floor(d / 2) + 0.5) * (CELL_H / 4);
  const parts = Array.from({ length: ZONES }, (_v, k) => {
    const wx = Math.max(0, 1 - Math.abs((k % CELL_W) + 0.5 - cx));
    const wy = Math.max(0, 1 - Math.abs(Math.floor(k / CELL_W) + 0.5 - cy));
    return wx * wy;
  });
  const sum = parts.reduce((a, b) => a + b, 0);
  return parts.map((p) => p / sum);
});

/** An 8 × 8 ordered pattern, evenly spread over 0..1. Doesn't move, so it doesn't flicker. */
const BAYER = Array.from({ length: 64 }, (_, i) => {
  let x = i % 8;
  let y = Math.floor(i / 8);
  let v = 0;
  for (let bit = 4; bit > 0; bit >>= 1) {
    v += (((x ^ y) & 1) * 2 + (y & 1)) * bit * bit;
    x >>= 1;
    y >>= 1;
  }
  return (v + 0.5) / 64;
});

/** A step that no character was chosen in. */
const NEVER = -1_000_000;

const byte = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 255 : Math.round(v * 255));

/** One finished layer, in the grid's own format. */
interface Plate {
  cells: Uint8Array;
  colors: Uint8Array;
  fills: Uint8Array;
}

/**
 * A picture drawn in characters.
 *
 * Tone comes from the amount of ink, and colour stays at full strength, so
 * dark areas are sparse and rich instead of grey and muddy. On a light ground
 * everything turns around: dark areas get the ink.
 */
export function picture(image: ImageLike, o: PictureOptions, space: PictureSpace): Element {
  const { ground } = space;
  const paper = luma(ground.r, ground.g, ground.b) > 0.5;
  const negative = paper !== o.invert;
  const tone: ToneOptions = { ...o.tone, darkLines: negative };
  const toneOf = o.colors === 'original' ? (r: number, g: number, b: number) => colorTone(r, g, b, paper) : luma;
  const live = image.version !== undefined;
  const moving = o.motion.type !== 'Still' && o.motion.amount > 0;

  const shapes = space.glyphs(o.mode === 'glyphs' ? o.chars : ' ', o.weights ? WEIGHTS : [0]);
  const matcher = new Matcher(shapes, o.follow);
  const letters = [...o.words.replace(/\s+/g, ' ').trim()];

  // ---- What the picture looks like at this grid size ----
  let cols = 0;
  let rows = 0;
  let version: number | undefined;
  /** Width / height of the image. A camera can be turned while it runs. */
  let shape = 0;
  let zones: Zones | null = null;
  let levels: Levels = NO_LEVELS;
  let lum: Float32Array = new Float32Array(0);
  let toned: Float32Array = new Float32Array(0);
  /** Average colour and tone around each zone, for moving pictures: r, g, b, tone. */
  let soft: Float32Array | null = null;
  let tangents: Float32Array | undefined;
  /** The letter of each cell in light, regular and bold. 0 where the text skips. */
  let script: Uint16Array | null = null;
  let weightsOf: Float32Array | null = null;
  let bounds: Bounds = { left: 0, top: 0, right: 0, bottom: 0 };
  // ---- Finished cells ----
  let charset: Charset | null = null;
  let index: Uint16Array = new Uint16Array(0);
  let plate: Plate | null = null;
  let alts: Uint16Array | null = null;
  /** Last character per cell, plus 1. Only kept for video. */
  let held = new Uint16Array(0);
  /** For moving pictures: the character per cell, and the step it was chosen in. */
  let chosen = new Uint16Array(0);
  let chosenAt = new Int32Array(0);

  // Scratch for one cell.
  const cell = new Float32Array(ZONES);
  const patch = new Float32Array(ZONES * 3);
  const quad = new Float32Array(4 * 4);
  let cr = 0;
  let cg = 0;
  let cb = 0;
  let kr = 0;
  let kg = 0;
  let kb = 0;
  const shift: Shift = { dx: 0, dy: 0, dx2: 0, dy2: 0, mix: 0, gain: 1 };

  function load(nextCols: number, nextRows: number): void {
    const resized = nextCols !== cols || nextRows !== rows || image.width / image.height !== shape;
    if (zones && !resized && image.version === version) return;
    shape = image.width / image.height;
    cols = nextCols;
    rows = nextRows;
    const next = zonesOf(image, cols, rows, space.frame);
    const nextLum = brightnessOf(next, toneOf);
    const nextLevels = findLevels(nextLum, next.alpha);
    if (live && o.steady > 0 && zones && !resized) settle(next, nextLum, nextLevels);
    else {
      zones = next;
      lum = nextLum;
      levels = nextLevels;
      held = new Uint16Array(cols * rows);
    }
    version = image.version;
    toned = applyTone(lum, zones!, levels, tone);
    soft = null;
    tangents = undefined;
    script = null;
    plate = null;
    alts = null;
    if (!live || resized) {
      chosen = new Uint16Array(cols * rows);
      chosenAt = new Int32Array(cols * rows).fill(NEVER);
    }
    if (resized || !weightsOf) {
      weightsOf = space.mask?.(cols, rows) ?? null;
      bounds = boundsOf(weightsOf, cols, rows);
    }
  }

  /** Blends a new video frame into the last one: noise is averaged away, real changes come through at once. */
  function settle(next: Zones, nextLum: Float32Array, nextLevels: Levels): void {
    const limit = 0.02 + 0.13 * o.steady;
    let change = 0;
    for (let i = 0; i < lum.length; i++) change += Math.abs(nextLum[i]! - lum[i]!);
    // A cut to another shot has nothing in common with the last frame.
    const cut = change / Math.max(1, lum.length) > 0.16;
    if (cut) {
      zones = next;
      lum = nextLum;
      levels = nextLevels;
      held.fill(0);
      return;
    }
    // The shared copy must not be changed, so the running average has its own.
    const mem = zones!;
    const rgb = Float32Array.from(mem.rgb);
    for (let i = 0; i < lum.length; i++) {
      const d = Math.abs(nextLum[i]! - lum[i]!) / limit;
      const a = Math.min(1, Math.max(1 - 0.85 * o.steady, d * d));
      lum[i]! += (nextLum[i]! - lum[i]!) * a;
      for (let k = i * 3; k < i * 3 + 3; k++) rgb[k]! += (next.rgb[k]! - rgb[k]!) * a;
    }
    zones = { ...next, rgb };
    const ease = (key: keyof Levels): number => levels[key] + (nextLevels[key] - levels[key]) * 0.12;
    levels = { lo: ease('lo'), hi: ease('hi'), bend: ease('bend') };
  }

  function useCharset(next: Charset): void {
    if (charset === next) return;
    charset = next;
    index = Uint16Array.from(shapes.chars, (ch, i) => next.ensure(ch, shapes.weights[i]));
    plate = null;
    script = null;
    held.fill(0);
    chosenAt.fill(NEVER);
  }

  /** Reads the 15 tones of a cell, turned into wanted ink. Returns their average. */
  function readStill(x: number, y: number): number {
    const z = zones!;
    const first = y * CELL_H * z.width + x * CELL_W;
    let sum = 0;
    let r = 0;
    let g = 0;
    let b = 0;
    for (let k = 0; k < ZONES; k++) {
      const i = first + Math.floor(k / CELL_W) * z.width + (k % CELL_W);
      const t = negative ? 1 - toned[i]! : toned[i]!;
      cell[k] = t;
      sum += t;
      r += z.rgb[i * 3]!;
      g += z.rgb[i * 3 + 1]!;
      b += z.rgb[i * 3 + 2]!;
      if (o.mode === 'pixels') for (let c = 0; c < 3; c++) patch[k * 3 + c] = z.rgb[i * 3 + c]!;
    }
    cr = r / ZONES;
    cg = g / ZONES;
    cb = b / ZONES;
    return sum / ZONES;
  }

  /** Reads one value between zones. */
  function between(src: Float32Array, x: number, y: number, step: number, offset: number): number {
    const z = zones!;
    const px = Math.min(z.width - 1.001, Math.max(0, x));
    const py = Math.min(z.height - 1.001, Math.max(0, y));
    const ix = Math.floor(px);
    const iy = Math.floor(py);
    const fx = px - ix;
    const fy = py - iy;
    const i = (iy * z.width + ix) * step + offset;
    const down = z.width * step;
    const a = src[i]! * (1 - fx) + src[i + step]! * fx;
    const b = src[i + down]! * (1 - fx) + src[i + down + step]! * fx;
    return a * (1 - fy) + b * fy;
  }

  /** Like {@link readStill}, but looking where `shift` points. Leaves the average colour out. */
  function readMoved(x: number, y: number, strength: number): number {
    const zx = x * CELL_W;
    const zy = y * CELL_H;
    const ax = shift.dx * strength;
    const ay = shift.dy * strength;
    const bx = shift.dx2 * strength;
    const by = shift.dy2 * strength;
    const mix = shift.mix;
    const gain = 1 + (shift.gain - 1) * strength;
    let sum = 0;
    for (let k = 0; k < ZONES; k++) {
      const px = zx + (k % CELL_W);
      const py = zy + Math.floor(k / CELL_W);
      let t = between(toned, px + ax, py + ay, 1, 0);
      if (mix > 0) t = t * (1 - mix) + between(toned, px + bx, py + by, 1, 0) * mix;
      t = clamp01(t * gain);
      if (negative) t = 1 - t;
      cell[k] = t;
      sum += t;
      if (o.mode === 'pixels') {
        for (let c = 0; c < 3; c++) {
          let v = between(zones!.rgb, px + ax, py + ay, 3, c);
          if (mix > 0) v = v * (1 - mix) + between(zones!.rgb, px + bx, py + by, 3, c) * mix;
          patch[k * 3 + c] = v;
        }
      }
    }
    return sum / ZONES;
  }

  /** The average colour and tone where `shift` points. Returns the wanted ink. */
  function readAverage(x: number, y: number, strength: number): number {
    soft ??= averages(zones!, toned);
    const px = x * CELL_W + (CELL_W - 1) / 2;
    const py = y * CELL_H + (CELL_H - 1) / 2;
    const { mix } = shift;
    const at = (c: number): number => {
      const a = between(soft!, px + shift.dx * strength, py + shift.dy * strength, 4, c);
      return mix > 0 ? a * (1 - mix) + between(soft!, px + shift.dx2 * strength, py + shift.dy2 * strength, 4, c) * mix : a;
    };
    if (o.colors === 'original') {
      cr = at(0);
      cg = at(1);
      cb = at(2);
    }
    const t = clamp01(at(3) * (1 + (shift.gain - 1) * strength));
    return negative ? 1 - t : t;
  }

  /** Finds the full-strength ink colour for a picture colour and an amount of ink. */
  function inkFor(r: number, g: number, b: number, t: number): void {
    if (o.colors === 'one') {
      kr = o.ink.r;
      kg = o.ink.g;
      kb = o.ink.b;
      return;
    }
    if (o.colors === 'gradient') {
      const at = clamp01(t) * 2;
      const from = o.gradient[at < 1 ? 0 : 1];
      const to = o.gradient[at < 1 ? 1 : 2];
      const f = at < 1 ? at : at - 1;
      kr = from.r + (to.r - from.r) * f;
      kg = from.g + (to.g - from.g) * f;
      kb = from.b + (to.b - from.b) * f;
      return;
    }
    if (o.saturation !== 1) {
      const l = luma(r, g, b);
      const most = Math.max(r, g, b);
      // Pale colours take most of the boost. Strong ones would only lose their detail.
      const strong = most > 0 ? 1 - Math.min(r, g, b) / most : 0;
      const k = o.saturation > 1 ? 1 + (o.saturation - 1) * (1 - 0.8 * strong) : o.saturation;
      r = clamp01(l + (r - l) * k);
      g = clamp01(l + (g - l) * k);
      b = clamp01(l + (b - l) * k);
    }
    // Scale to full strength. The small constant keeps noise in near-black areas from turning into confetti.
    const calm = 0.07;
    if (paper) {
      const top = Math.max(1 - r, 1 - g, 1 - b) + calm;
      kr = 1 - (1 - r + calm) / top;
      kg = 1 - (1 - g + calm) / top;
      kb = 1 - (1 - b + calm) / top;
    } else {
      const top = Math.max(r, g, b) + calm;
      kr = (r + calm) / top;
      kg = (g + calm) / top;
      kb = (b + calm) / top;
    }
  }

  const lift = o.fill * 0.35;
  const lit = paper ? 0 : 1;

  /** Writes a character and its fill, in the current ink colour. */
  function put(out: Plate, i: number, glyph: number, t: number, strength: number): void {
    const c = i * 4;
    const v = clamp01(strength);
    const f = clamp01(t ** 1.3 * o.fill * 0.9);
    out.cells[c] = glyph & 255;
    out.cells[c + 1] = glyph >> 8;
    out.cells[c + 2] = 255;
    out.cells[c + 3] = 0;
    // Over a fill, characters are lifted a little, so they stay visible.
    out.colors[c] = byte((ground.r + (kr - ground.r) * v) * (1 - lift) + lit * lift * v);
    out.colors[c + 1] = byte((ground.g + (kg - ground.g) * v) * (1 - lift) + lit * lift * v);
    out.colors[c + 2] = byte((ground.b + (kb - ground.b) * v) * (1 - lift) + lit * lift * v);
    out.fills[c] = byte(ground.r + (kr - ground.r) * f);
    out.fills[c + 1] = byte(ground.g + (kg - ground.g) * f);
    out.fills[c + 2] = byte(ground.b + (kb - ground.b) * f);
    out.fills[c + 3] = 255;
  }

  const covered = (x: number, y: number): boolean => {
    const z = zones!;
    return z.alpha[(y * CELL_H + 2) * z.width + x * CELL_W + 1]! >= 0.5;
  };

  /** Lays the text over the bright parts, once. Moving light then plays across letters that stay put. */
  function writeScript(set: Charset): Uint16Array {
    const out = new Uint16Array(cols * rows * 3);
    if (letters.length === 0) return out;
    let at = 0;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        if (!covered(x, y) || readStill(x, y) < 0.09) continue;
        const ch = letters[at++ % (letters.length + 1)] ?? ' ';
        for (let w = 0; w < 3; w++) out[(y * cols + x) * 3 + w] = set.ensure(ch, o.weights ? WEIGHTS[w] : 0);
      }
    }
    return out;
  }

  /** Blocks cover their whole cell, so they can show a colour exactly. This makes up for what {@link colorTone} holds back. */
  function solid(r: number, g: number, b: number): number {
    if (o.colors !== 'original') return 1;
    const need = paper ? 1 - Math.min(r, g, b) : Math.max(r, g, b);
    const got = paper ? 1 - toneOf(r, g, b) : toneOf(r, g, b);
    return got > 0.01 ? need / got : 1;
  }

  /** Splits a cell into two colours and picks the block that separates them. */
  function drawPixels(out: Plate, i: number, set: Charset, loud: number): void {
    let mean = 0;
    let lo = 2;
    let hi = -1;
    for (let q = 0; q < 4; q++) {
      const part = QUAD_PARTS[q]!;
      let t = 0;
      let r = 0;
      let g = 0;
      let b = 0;
      for (let k = 0; k < ZONES; k++) {
        const w = part[k]!;
        t += cell[k]! * w;
        r += patch[k * 3]! * w;
        g += patch[k * 3 + 1]! * w;
        b += patch[k * 3 + 2]! * w;
      }
      inkFor(r, g, b, t);
      const v = clamp01(t * loud * solid(r, g, b));
      quad[q * 4] = ground.r + (kr - ground.r) * v;
      quad[q * 4 + 1] = ground.g + (kg - ground.g) * v;
      quad[q * 4 + 2] = ground.b + (kb - ground.b) * v;
      quad[q * 4 + 3] = t;
      mean += t / 4;
      lo = Math.min(lo, t);
      hi = Math.max(hi, t);
    }
    let bits = 0;
    if (hi - lo > 0.035) for (let q = 0; q < 4; q++) if (quad[q * 4 + 3]! >= mean) bits |= 1 << q;
    const c = i * 4;
    const glyph = set.ensure(QUADRANTS[bits]!);
    out.cells[c] = glyph & 255;
    out.cells[c + 1] = glyph >> 8;
    out.cells[c + 2] = 255;
    out.cells[c + 3] = 0;
    for (let k = 0; k < 3; k++) {
      let on = 0;
      let off = 0;
      let nOn = 0;
      for (let q = 0; q < 4; q++) {
        if (bits & (1 << q)) {
          on += quad[q * 4 + k]!;
          nOn++;
        } else off += quad[q * 4 + k]!;
      }
      out.colors[c + k] = nOn ? byte(on / nOn) : 0;
      out.fills[c + k] = nOn < 4 ? byte(off / (4 - nOn)) : 0;
    }
    out.fills[c + 3] = 255;
  }

  /** Error-spreading dots: finer than a fixed pattern, but only calm on a still picture. */
  function spreadDots(): Uint8Array {
    const w = cols * 2;
    const h = rows * 4;
    const v = new Float32Array(w * h);
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        readStill(x, y);
        for (let d = 0; d < 8; d++) v[(y * 4 + (d >> 1)) * w + x * 2 + (d & 1)] = dotTone(d);
      }
    }
    const on = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      // Every other line runs backwards, which avoids worm-like streaks.
      const back = y & 1;
      const step = back ? -1 : 1;
      for (let n = 0; n < w; n++) {
        const x = back ? w - 1 - n : n;
        const i = y * w + x;
        const old = v[i]!;
        const now = old >= 0.5 ? 1 : 0;
        on[i] = now;
        const err = old - now;
        const ahead = x + step;
        if (ahead >= 0 && ahead < w) v[i + step]! += (err * 7) / 16;
        if (y + 1 < h) {
          if (x - step >= 0 && x - step < w) v[i + w - step]! += (err * 3) / 16;
          v[i + w]! += (err * 5) / 16;
          if (ahead >= 0 && ahead < w) v[i + w + step]! += err / 16;
        }
      }
    }
    return on;
  }

  function dotTone(d: number): number {
    const part = DOT_PARTS[d]!;
    let t = 0;
    for (let k = 0; k < ZONES; k++) t += cell[k]! * part[k]!;
    return t;
  }

  /** How strongly the ink shows. Where there's almost nothing, it sinks into the ground, so noise in black areas doesn't sparkle. */
  const strengthOf = (t: number, loud: number): number => (1 - o.shading * (1 - t)) * Math.min(1, t / 0.12) * loud;

  function putWord(out: Plate, i: number, t: number, loud: number): void {
    const weight = t < 0.34 ? 0 : t < 0.68 ? 1 : 2;
    // Letters can't get lighter than their own ink, so here light carries the picture.
    put(out, i, script![i * 3 + weight]!, t, (0.12 + 0.88 * t) * loud);
  }

  /** Braille dots from a fixed pattern. */
  function dotsFor(x: number, y: number, set: Charset): number {
    let bits = 0;
    for (let d = 0; d < 8; d++) {
      const dx = x * 2 + (d & 1);
      const dy = y * 4 + (d >> 1);
      if (dotTone(d) > BAYER[(dy % 8) * 8 + (dx % 8)]!) bits |= BRAILLE_BITS[d]!;
    }
    return bits ? set.ensure(String.fromCharCode(BRAILLE + bits)) : 0;
  }

  /** Draws every cell of a picture that doesn't move, or of a video frame. */
  function drawStill(out: Plate, set: Charset, level: number): void {
    const n = cols * rows;
    const loud = 1 + 0.5 * level;
    const errors = o.dither > 0 && !live && o.mode === 'glyphs' ? new Float32Array(n + cols + 2) : null;
    const dots = o.mode === 'braille' && !live ? spreadDots() : null;
    if (o.mode === 'words') script ??= writeScript(set);
    if (o.motion.type === 'Shimmer') alts ??= new Uint16Array(n * ALTS);

    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const i = y * cols + x;
        if ((weightsOf && weightsOf[i]! <= 0) || !covered(x, y)) continue;
        const t = readStill(x, y);
        if (o.mode === 'pixels') {
          drawPixels(out, i, set, loud);
          continue;
        }
        inkFor(cr, cg, cb, t);
        if (o.mode === 'words') {
          putWord(out, i, t, loud);
          continue;
        }
        if (o.mode === 'braille') {
          let glyph = 0;
          if (dots) {
            let bits = 0;
            for (let d = 0; d < 8; d++) if (dots[(y * 4 + (d >> 1)) * cols * 2 + x * 2 + (d & 1)]) bits |= BRAILLE_BITS[d]!;
            if (bits) glyph = set.ensure(String.fromCharCode(BRAILLE + bits));
          } else glyph = dotsFor(x, y, set);
          put(out, i, glyph, t, strengthOf(t, loud));
          continue;
        }

        let want = t;
        if (errors) want += errors[i]! * o.dither;
        else if (o.dither > 0) want += evenly(x, y);
        if (want !== t) for (let k = 0; k < ZONES; k++) cell[k]! += want - t;
        let g = matcher.find(cell, want);
        if (o.variety > 0) g = matcher.pick(i, o.variety * SLACK);
        if (live && o.steady > 0) {
          const last = held[i]! - 1;
          if (last >= 0 && last !== g && matcher.regret(last, want) < 0.05 * o.steady) g = last;
          held[i] = g + 1;
        }
        if (errors) {
          const err = want - shapes.mean[g]!;
          if (x + 1 < cols) errors[i + 1]! += (err * 7) / 16;
          if (x > 0) errors[i + cols - 1]! += (err * 3) / 16;
          errors[i + cols]! += (err * 5) / 16;
          if (x + 1 < cols) errors[i + cols + 1]! += err / 16;
        }
        if (alts) for (let a = 0; a < ALTS; a++) alts[i * ALTS + a] = index[matcher.best[a]!]!;
        put(out, i, index[g]!, t, strengthOf(t, loud));
      }
    }
  }

  /** A fixed pattern that mixes neighbouring characters. Doesn't flicker when the picture moves. */
  const evenly = (x: number, y: number): number =>
    ((BAYER[(y % 8) * 8 + (x % 8)]! - 0.5) * o.dither) / Math.max(1, shapes.chars.length - 1);

  /**
   * Draws a moving picture. Colours follow the motion on every frame. The
   * characters are chosen in steps, and which step a cell is in depends only on
   * the time, so the same moment always looks the same.
   */
  function drawMoving(out: Plate, set: Charset, tick: Tick, level: number): void {
    const loud = 1 + 0.5 * level;
    if (o.mode === 'words') script ??= writeScript(set);
    if (o.motion.type === 'Flow' && o.motion.follow > 0) tangents ??= lineDirections(toned, cols, rows);
    const space = { cols, rows, bounds, tangents };
    const loop = tick.loop ?? DEFAULT_LOOP;
    const steps = Math.max(1, Math.round(loop * CHOICES_PER_SECOND));
    const at = loopPhase(tick) * steps;
    const now = motionFrame(o.motion, space, tick);
    const turns = Array.from({ length: TURNS }, (_, k) => {
      const step = Math.floor(at + k / TURNS);
      return { step, move: motionFrame(o.motion, space, { ...tick, time: ((step - k / TURNS) / steps) * loop, loop }) };
    });
    const look = (move: (x: number, y: number, s: Shift) => void, x: number, y: number): void => {
      shift.dx = shift.dy = shift.dx2 = shift.dy2 = shift.mix = 0;
      shift.gain = 1;
      move(x, y, shift);
    };

    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const i = y * cols + x;
        const strength = weightsOf ? weightsOf[i]! : 1;
        if (strength <= 0 || !covered(x, y)) continue;
        if (o.mode === 'pixels') {
          look(now, x, y);
          readMoved(x, y, strength);
          drawPixels(out, i, set, loud);
          continue;
        }
        if (o.mode !== 'words') {
          const turn = turns[turnOf(x, y)]!;
          if (chosenAt[i] !== turn.step) {
            look(turn.move, x, y);
            let want = readMoved(x, y, strength);
            if (o.mode === 'braille') chosen[i] = dotsFor(x, y, set);
            else {
              if (o.dither > 0) {
                const more = evenly(x, y);
                for (let k = 0; k < ZONES; k++) cell[k]! += more;
                want += more;
              }
              matcher.find(cell, want);
              chosen[i] = index[matcher.pick(i, o.variety * SLACK)]!;
            }
            chosenAt[i] = turn.step;
          }
        }
        look(now, x, y);
        const t = readAverage(x, y, strength);
        inkFor(cr, cg, cb, t);
        if (o.mode === 'words') putWord(out, i, t, loud);
        else put(out, i, chosen[i]!, t, strengthOf(t, loud));
      }
    }
  }

  const draw: Element = (grid: CharGrid, tick: Tick): void => {
    if (image.width === 0 || image.height === 0 || grid.cols === 0 || grid.rows === 0) return;
    load(grid.cols, grid.rows);
    useCharset(grid.charset);

    const level = tick.level ?? 0;
    if (moving && o.motion.type !== 'Shimmer') {
      drawMoving(grid, grid.charset, tick, level);
      return;
    }

    if (level > 0) plate = null;
    if (!plate) {
      plate = {
        cells: new Uint8Array(cols * rows * 4),
        colors: new Uint8Array(cols * rows * 4),
        fills: new Uint8Array(cols * rows * 4),
      };
      drawStill(plate, grid.charset, level);
    }
    grid.cells.set(plate.cells);
    grid.colors.set(plate.colors);
    grid.fills.set(plate.fills);
    if (level > 0) plate = null;
    if (moving) shimmer(grid, tick);
  };

  /** Each cell takes turns between characters that fit almost equally well, and a few cells glint. */
  function shimmer(grid: CharGrid, tick: Tick): void {
    const phase = loopPhase(tick) * Math.max(1, Math.round(o.motion.cycles));
    const amount = o.motion.amount;
    for (let i = 0; i < cols * rows; i++) {
      const c = i * 4;
      const glyph = grid.cells[c]! | (grid.cells[c + 1]! << 8);
      if (glyph === 0) continue;
      const h = rnd(i + 11);
      const turn = (h + phase) % 1;
      if (alts && rnd(i + 4001) < amount) {
        const pick = alts[i * ALTS + Math.floor(turn * ALTS)]!;
        if (pick !== 0) {
          grid.cells[c] = pick & 255;
          grid.cells[c + 1] = pick >> 8;
        }
      }
      const glint = Math.max(0, Math.sin(Math.PI * 2 * turn)) ** 10;
      grid.cells[c + 2] = byte(1 - amount * 0.45 * (1 - glint));
    }
  }

  draw.still = !moving;
  return draw;
}

function boundsOf(weights: Float32Array | null, cols: number, rows: number): Bounds {
  const whole = { left: 0, top: 0, right: cols, bottom: rows };
  if (!weights) return whole;
  const b = { left: cols, top: rows, right: 0, bottom: 0 };
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (weights[y * cols + x]! < 0.25) continue;
      b.left = Math.min(b.left, x);
      b.right = Math.max(b.right, x + 1);
      b.top = Math.min(b.top, y);
      b.bottom = Math.max(b.bottom, y + 1);
    }
  }
  return b.right > b.left ? b : whole;
}

/** Which turn a cell takes when characters are chosen anew. Neighbours take different ones. */
const turnOf = (x: number, y: number): number => (x * 5 + y * 3 + ((x * 7) ^ (y * 11))) % TURNS;

/** Each zone's colour and tone, averaged over one cell around it: r, g, b, tone. */
function averages(z: Zones, toned: Float32Array): Float32Array {
  const { width, height, rgb } = z;
  const row = width * 4;
  const mid = new Float32Array(row * height);
  const out = new Float32Array(row * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const l = x > 0 ? i - 1 : i;
      const r = x + 1 < width ? i + 1 : i;
      for (let c = 0; c < 3; c++) mid[i * 4 + c] = (rgb[l * 3 + c]! + rgb[i * 3 + c]! + rgb[r * 3 + c]!) / 3;
      mid[i * 4 + 3] = (toned[l]! + toned[i]! + toned[r]!) / 3;
    }
  }
  for (let y = 0; y < height; y++) {
    const at = [-2, -1, 0, 1, 2].map((d) => Math.min(height - 1, Math.max(0, y + d)) * row);
    for (let x = 0; x < row; x++) {
      out[y * row + x] = (mid[at[0]! + x]! + mid[at[1]! + x]! + mid[at[2]! + x]! + mid[at[3]! + x]! + mid[at[4]! + x]!) / 5;
    }
  }
  return out;
}
