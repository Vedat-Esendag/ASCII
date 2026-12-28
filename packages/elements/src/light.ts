import { CELL_ASPECT, CELL_H, CELL_W, CharGrid, ZONES, type Charset, type GlyphSource, type RGB } from '@ascii-scene-studio/engine';
import { Matcher } from './picture/match';
import type { Element } from './util';

/** Every printable ASCII character. */
export const PRINTABLE = Array.from({ length: 94 }, (_, i) => String.fromCharCode(33 + i)).join('');

const WEIGHTS = [300, 500, 800] as const;
/** Steps of brightness, and how many characters take turns at each step. */
const TONES = 64;
const KINDS = 8;

/**
 * Light that falls on cells and adds up, drawn the way pictures are: colour
 * behind, and on top a character with the right amount of ink. Effects that
 * shine use it.
 */
export class Light {
  /** Red, green and blue per cell. 1 is full strength, and more than that turns white. */
  rgb = new Float32Array(0);
  private cols = 0;
  private rows = 0;
  private charset: Charset | null = null;
  private glyphs = new Uint16Array(TONES * KINDS);
  private readonly shapes;
  private readonly picks = new Uint16Array(TONES * KINDS);

  constructor(
    source: GlyphSource,
    /** Colour behind the characters, 0..1. */
    private readonly fill = 0.55,
    chars = PRINTABLE,
  ) {
    this.shapes = source(chars, WEIGHTS);
    const matcher = new Matcher(this.shapes, 0);
    const cell = new Float32Array(ZONES);
    for (let t = 0; t < TONES; t++) {
      const tone = t / (TONES - 1);
      matcher.find(cell.fill(tone), tone);
      for (let k = 0; k < KINDS; k++) this.picks[t * KINDS + k] = matcher.pick(k, 0.03);
    }
  }

  /** Starts a frame in the dark. */
  begin(grid: CharGrid): void {
    if (grid.cols === this.cols && grid.rows === this.rows) this.rgb.fill(0);
    else {
      this.cols = grid.cols;
      this.rows = grid.rows;
      this.rgb = new Float32Array(grid.cols * grid.rows * 3);
    }
    if (grid.charset === this.charset) return;
    this.charset = grid.charset;
    const index = this.shapes.chars.map((ch, i) => grid.charset.ensure(ch, this.shapes.weights[i]));
    this.glyphs = Uint16Array.from(this.picks, (g) => index[g]!);
  }

  add(x: number, y: number, c: RGB, strength: number): void {
    if (x < 0 || y < 0 || x >= this.cols || y >= this.rows) return;
    const i = (y * this.cols + x) * 3;
    this.rgb[i]! += c.r * strength;
    this.rgb[i + 1]! += c.g * strength;
    this.rgb[i + 2]! += c.b * strength;
  }

  /** A round, soft light around a point. `radius` is in rows. */
  glow(x: number, y: number, radius: number, c: RGB, strength: number): void {
    const wide = radius / CELL_ASPECT;
    for (let py = Math.floor(y - radius); py <= y + radius; py++) {
      for (let px = Math.floor(x - wide); px <= x + wide; px++) {
        const d = Math.hypot((px + 0.5 - x) * CELL_ASPECT, py + 0.5 - y) / radius;
        if (d < 1) this.add(px, py, c, strength * (1 - d) ** 2);
      }
    }
  }

  /** Writes the light into the grid. */
  end(grid: CharGrid): void {
    const { rgb, glyphs } = this;
    for (let i = 0; i < this.cols * this.rows; i++) {
      const r = rgb[i * 3]!;
      const g = rgb[i * 3 + 1]!;
      const b = rgb[i * 3 + 2]!;
      const top = Math.max(r, g, b);
      if (top < 0.02) continue;
      const t = Math.min(1, top);
      const white = Math.min(1, (top - t) * 0.6);
      const c = i * 4;
      const kind = (Math.imul(i, 0x9e3779b1) >>> 24) % KINDS;
      const glyph = glyphs[Math.round(t * (TONES - 1)) * KINDS + kind]!;
      grid.cells[c] = glyph & 255;
      grid.cells[c + 1] = glyph >> 8;
      // The faintest light fades in, so a glow has no visible edge.
      grid.cells[c + 2] = Math.round(255 * (0.4 + 0.6 * t) * Math.min(1, t / 0.16));
      const ink = [r, g, b];
      for (let k = 0; k < 3; k++) {
        const v = Math.round(255 * (ink[k]! / top + (1 - ink[k]! / top) * white));
        grid.colors[c + k] = v;
        grid.fills[c + k] = v;
      }
      grid.fills[c + 3] = Math.round(255 * Math.min(1, t ** 1.3 * this.fill));
    }
  }
}

/** Draws single cells from 15 small tones, with the character whose ink fits the shape. */
export class Sketch {
  /** Wanted ink per zone, 0..1. Fill this before {@link Sketch.put}. */
  readonly cell = new Float32Array(ZONES);
  private readonly matcher: Matcher;

  constructor(source: GlyphSource, chars = PRINTABLE) {
    this.matcher = new Matcher(source(chars, WEIGHTS), 1);
  }

  /** Middle of zone `k` of the cell at (x, y), in cells. */
  static at(x: number, y: number, k: number): [number, number] {
    return [x + ((k % CELL_W) + 0.5) / CELL_W, y + (Math.floor(k / CELL_W) + 0.5) / CELL_H];
  }

  /**
   * @param back colour behind the character
   * @param cover how much the cell hides what's behind it, 0..1
   */
  put(grid: CharGrid, x: number, y: number, ink: RGB, back: RGB, cover: number): void {
    let sum = 0;
    for (let k = 0; k < ZONES; k++) sum += this.cell[k]!;
    const g = this.matcher.find(this.cell, sum / ZONES);
    const { chars, weights } = this.matcher.shapes;
    grid.fill(x, y, back, cover);
    if (chars[g] !== ' ') grid.set(x, y, grid.charset.ensure(chars[g]!, weights[g]), ink);
  }
}

/** Something that never changes: it's drawn once for each grid size, and copied from then on. */
export function still(draw: (grid: CharGrid) => void): Element {
  let plate: CharGrid | null = null;
  const out: Element = (grid) => {
    if (!plate || plate.cols !== grid.cols || plate.rows !== grid.rows || plate.charset !== grid.charset) {
      plate = new CharGrid(grid.cols, grid.rows, grid.charset);
      draw(plate);
    }
    grid.copyFrom(plate);
  };
  out.still = true;
  return out;
}
