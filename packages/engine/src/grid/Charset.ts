/**
 * Maps characters to glyph indices in the atlas.
 *
 * Index 0 is always the empty cell (a space). Characters are counted by code
 * point, so block and box-drawing characters like `░▒▓█` work as expected.
 * A character can also be stored at its own font weight, so one grid can mix
 * light and bold letters. New characters can be added at any time with
 * {@link Charset.ensure}; the renderer watches {@link Charset.version} and
 * redraws its atlas when it changes.
 */
export class Charset {
  /** Maximum number of glyphs (indices are stored in 16 bits). */
  static readonly MAX_GLYPHS = 65536;

  private readonly chars: string[] = [' '];
  private readonly weights: number[] = [0];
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

  /**
   * Returns the index of `ch`, adding it if needed.
   *
   * @param weight a font weight such as 300 or 800, or 0 for the atlas's own weight
   */
  ensure(ch: string, weight = 0): number {
    if (ch === ' ') return 0;
    const key = weight ? `${weight}:${ch}` : ch;
    const known = this.lookup.get(key);
    if (known !== undefined) return known;
    if (this.chars.length >= Charset.MAX_GLYPHS) {
      throw new RangeError(`Charset is full (${Charset.MAX_GLYPHS} glyphs)`);
    }
    const index = this.chars.length;
    this.chars.push(ch);
    this.weights.push(weight);
    this.lookup.set(key, index);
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

  /** Font weight of the glyph at `index`; 0 means the atlas's own weight. */
  weightAt(index: number): number {
    return this.weights[index] ?? 0;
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
