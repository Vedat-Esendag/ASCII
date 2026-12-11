/**
 * Maps characters to glyph indices in the atlas.
 *
 * Index 0 is always the empty cell (a space). Characters are counted by code
 * point, so block and box-drawing characters like `░▒▓█` work as expected.
 * New characters can be added at any time with {@link Charset.ensure}; the
 * renderer watches {@link Charset.version} and rebuilds its atlas when it
 * changes.
 */
export class Charset {
  /** Maximum number of glyphs (indices are stored in 16 bits). */
  static readonly MAX_GLYPHS = 65536;

  private readonly chars: string[] = [' '];
  private readonly lookup = new Map<string, number>([[' ', 0]]);
  private _version = 0;

  constructor(initial = '') {
    this.add(initial);
  }

  /** Bumps every time a new character is added. */
  get version(): number {
    return this._version;
  }

  /** Number of glyphs, including the empty glyph at index 0. */
  get size(): number {
    return this.chars.length;
  }

  /** Adds every character of `text` that isn't known yet. */
  add(text: string): this {
    for (const ch of text) this.ensure(ch);
    return this;
  }

  /** Returns the index of `ch`, adding it if needed. */
  ensure(ch: string): number {
    const known = this.lookup.get(ch);
    if (known !== undefined) return known;
    if (this.chars.length >= Charset.MAX_GLYPHS) {
      throw new RangeError(`Charset is full (${Charset.MAX_GLYPHS} glyphs)`);
    }
    const index = this.chars.length;
    this.chars.push(ch);
    this.lookup.set(ch, index);
    this._version++;
    return index;
  }

  /** Index of `ch`, or -1 if it isn't in the charset. */
  indexOf(ch: string): number {
    return this.lookup.get(ch) ?? -1;
  }

  /** Character at `index`, or a space when out of range. */
  charAt(index: number): string {
    return this.chars[index] ?? ' ';
  }

  /** All characters in index order. */
  toArray(): readonly string[] {
    return this.chars;
  }
}

/** Common character ramps, ordered from darkest to brightest. */
export const RAMPS = {
  standard: ' .:-=+*#%@',
  detailed: " .'`^\",:;Il!i><~+_-?][}{1)(|\\/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$",
  blocks: ' ░▒▓█',
  dots: ' ·•●',
} as const;
