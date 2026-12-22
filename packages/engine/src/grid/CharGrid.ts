import { Charset } from './Charset';

/** An RGB color with channels in the 0..1 range. */
export interface RGB {
  r: number;
  g: number;
  b: number;
}

/** Depth of an empty cell. Anything drawn is closer than this. */
export const FAR = 1;

/** What a cell holds, as returned by {@link CharGrid.get}. */
export interface Cell {
  char: string;
  color: RGB;
  brightness: number;
  depth: number;
  /** Colour behind the character. */
  fill: RGB;
  /** How strongly the fill covers what's behind it, 0..1. */
  fillAlpha: number;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const toByte = (v: number) => Math.round(clamp01(v) * 255);

/**
 * The character grid every layer draws into.
 *
 * Each cell has a character, a color, a brightness and a depth. Depth runs
 * from 0 (nearest) to 1 (farthest); a write only lands if it is at least as
 * close as what is already there, so layers can overlap in any order.
 *
 * The data is stored in packed typed arrays that the renderer uploads to the
 * GPU as-is:
 * - `cells`: RGBA8 per cell = glyph index low byte, high byte, brightness, depth
 * - `colors`: RGBA8 per cell = red, green, blue, unused
 * - `fills`: RGBA8 per cell = the colour behind the character, and how strongly it covers
 */
export class CharGrid {
  readonly cols: number;
  readonly rows: number;
  readonly charset: Charset;

  /** Packed glyph (16 bit), brightness and depth, 4 bytes per cell. */
  readonly cells: Uint8Array;
  /** Packed RGB color, 4 bytes per cell. */
  readonly colors: Uint8Array;
  /** Packed RGBA of the colour behind each character, 4 bytes per cell. */
  readonly fills: Uint8Array;
  /** Full-precision depth used for the depth test. */
  readonly depth: Float32Array;

  constructor(cols: number, rows: number, charset: Charset = new Charset()) {
    if (!Number.isInteger(cols) || !Number.isInteger(rows) || cols < 0 || rows < 0) {
      throw new RangeError(`Invalid grid size ${cols}x${rows}`);
    }
    this.cols = cols;
    this.rows = rows;
    this.charset = charset;
    const n = cols * rows;
    this.cells = new Uint8Array(n * 4);
    this.colors = new Uint8Array(n * 4);
    this.fills = new Uint8Array(n * 4);
    this.depth = new Float32Array(n);
    this.clear();
  }

  /** Empties every cell. */
  clear(): void {
    this.cells.fill(0);
    this.colors.fill(0);
    this.fills.fill(0);
    this.depth.fill(FAR);
    for (let i = 3; i < this.cells.length; i += 4) this.cells[i] = 255;
  }

  /** True when (x, y) is inside the grid. */
  inBounds(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.cols && y < this.rows;
  }

  /**
   * Writes one cell. Coordinates are rounded down; writes outside the grid or
   * behind what is already there are ignored.
   *
   * @param ch a character, or a glyph index from the charset
   * @param color 0..1 RGB
   * @param brightness 0..1 multiplier on the color
   * @param depth 0 (nearest) .. 1 (farthest)
   * @returns whether the write landed
   */
  set(
    x: number,
    y: number,
    ch: string | number,
    color: RGB,
    brightness = 1,
    depth = 0,
  ): boolean {
    x = Math.floor(x);
    y = Math.floor(y);
    if (!this.inBounds(x, y)) return false;
    const i = y * this.cols + x;
    if (depth > this.depth[i]!) return false;

    const glyph = typeof ch === 'number' ? ch : this.charset.ensure(ch);
    const d = clamp01(depth);
    this.depth[i] = d;
    const c = i * 4;
    this.cells[c] = glyph & 0xff;
    this.cells[c + 1] = (glyph >> 8) & 0xff;
    this.cells[c + 2] = toByte(brightness);
    this.cells[c + 3] = toByte(d);
    this.colors[c] = toByte(color.r);
    this.colors[c + 1] = toByte(color.g);
    this.colors[c + 2] = toByte(color.b);
    return true;
  }

  /** Colours the cell behind its character. `alpha` 1 hides whatever is behind the grid. */
  fill(x: number, y: number, color: RGB, alpha = 1): void {
    x = Math.floor(x);
    y = Math.floor(y);
    if (!this.inBounds(x, y)) return;
    const c = (y * this.cols + x) * 4;
    this.fills[c] = toByte(color.r);
    this.fills[c + 1] = toByte(color.g);
    this.fills[c + 2] = toByte(color.b);
    this.fills[c + 3] = toByte(alpha);
  }

  /** Copies every cell from a grid of the same size. */
  copyFrom(other: CharGrid): void {
    if (other.cols !== this.cols || other.rows !== this.rows) throw new RangeError('Grids must be the same size');
    this.cells.set(other.cells);
    this.colors.set(other.colors);
    this.fills.set(other.fills);
    this.depth.set(other.depth);
  }

  /** Writes a string left to right, starting at (x, y). Spaces are skipped. */
  text(
    x: number,
    y: number,
    str: string,
    color: RGB,
    brightness = 1,
    depth = 0,
  ): void {
    let cx = Math.floor(x);
    for (const ch of str) {
      if (ch !== ' ') this.set(cx, y, ch, color, brightness, depth);
      cx++;
    }
  }

  /** Reads a cell back, or undefined when out of bounds. */
  get(x: number, y: number): Cell | undefined {
    if (!this.inBounds(x, y)) return undefined;
    const i = y * this.cols + x;
    const c = i * 4;
    const glyph = this.cells[c]! | (this.cells[c + 1]! << 8);
    return {
      char: this.charset.charAt(glyph),
      color: {
        r: this.colors[c]! / 255,
        g: this.colors[c + 1]! / 255,
        b: this.colors[c + 2]! / 255,
      },
      brightness: this.cells[c + 2]! / 255,
      depth: this.depth[i]!,
      fill: { r: this.fills[c]! / 255, g: this.fills[c + 1]! / 255, b: this.fills[c + 2]! / 255 },
      fillAlpha: this.fills[c + 3]! / 255,
    };
  }
}
