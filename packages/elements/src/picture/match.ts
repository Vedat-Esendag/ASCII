import { ZONES, type GlyphShapes } from '@ascii-scene-studio/engine';

/** How many near matches are kept per cell, best first. */
export const ALTS = 6;

/** Mixes two whole numbers into one that looks random. */
function scramble(a: number, b: number): number {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 1, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return (h ^ (h >>> 13)) >>> 0;
}

/**
 * Finds the character that fits a cell best. Two things count: the amount of
 * ink (tone), and where the ink sits (shape). In a flat area only tone
 * matters, so skies stay calm. Along an edge the shape decides, so a slope
 * gets a `/` and a corner gets an `L`.
 */
export class Matcher {
  /** Indices of the best characters after {@link Matcher.find}, best first. */
  readonly best = new Uint16Array(ALTS);
  private readonly costs = new Float64Array(ALTS);
  /** Each character's ink pattern, without its average, scaled to length 1. */
  private readonly unit: Float32Array;
  /** A small cost for characters with lopsided ink. Breaks ties, so flat areas look even instead of striped. */
  private readonly uneven: Float32Array;
  private readonly zones = new Float32Array(ZONES);

  constructor(
    readonly shapes: GlyphShapes,
    /** 0 = tone only, 1 = follow shapes strongly. */
    private readonly follow: number,
  ) {
    const n = shapes.chars.length;
    this.unit = new Float32Array(n * ZONES);
    this.uneven = new Float32Array(n);
    for (let g = 0; g < n; g++) {
      let size = 0;
      for (let k = 0; k < ZONES; k++) size += (shapes.ink[g * ZONES + k]! - shapes.mean[g]!) ** 2;
      size = Math.sqrt(size) || 1;
      this.uneven[g] = shapes.chars[g] === ' ' ? 0 : size * 0.012;
      for (let k = 0; k < ZONES; k++) this.unit[g * ZONES + k] = (shapes.ink[g * ZONES + k]! - shapes.mean[g]!) / size;
    }
  }

  /**
   * Fills {@link Matcher.best} for a cell.
   *
   * @param cell wanted ink per zone, 0..1
   * @param mean the average of `cell`
   * @returns the best character's index
   */
  find(cell: Float32Array, mean: number): number {
    const { shapes, unit, zones, best, costs, follow } = this;
    const n = shapes.chars.length;
    let length = 0;
    for (let k = 0; k < ZONES; k++) {
      const d = cell[k]! - mean;
      zones[k] = d;
      length += d * d;
    }
    const pull = follow * 0.55;
    const reach = pull * Math.sqrt(length);
    best.fill(0);
    costs.fill(Infinity);

    // Characters are sorted by ink. Start at the right tone and walk outwards until tone alone rules the rest out.
    let hi = this.start(mean);
    let lo = hi - 1;
    while (lo >= 0 || hi < n) {
      const dLo = lo >= 0 ? mean - shapes.mean[lo]! : Infinity;
      const dHi = hi < n ? shapes.mean[hi]! - mean : Infinity;
      const g = dLo < dHi ? lo-- : hi++;
      const d = Math.min(Math.abs(dLo), Math.abs(dHi));
      const tone = d * d * 4;
      if (tone - reach > costs[ALTS - 1]!) break;
      let cost = tone + this.uneven[g]!;
      if (reach > 0) {
        let dot = 0;
        for (let k = 0; k < ZONES; k++) dot += zones[k]! * unit[g * ZONES + k]!;
        cost -= pull * dot;
      }
      let at = ALTS - 1;
      if (cost >= costs[at]!) continue;
      while (at > 0 && cost < costs[at - 1]!) {
        costs[at] = costs[at - 1]!;
        best[at] = best[at - 1]!;
        at--;
      }
      costs[at] = cost;
      best[at] = g;
    }
    return best[0]!;
  }

  /**
   * Chooses between characters that fit about equally well, after
   * {@link Matcher.find}. Every place has its own favourites, so flat areas get
   * a texture, and a character holds on while the picture moves a little.
   *
   * @param place any whole number that stands for the cell
   * @param slack how much worse than the best a character may fit
   */
  pick(place: number, slack: number): number {
    let choice = this.best[0]!;
    let top = -1;
    for (let k = 0; k < ALTS && this.costs[k]! - this.costs[0]! <= slack; k++) {
      const liking = scramble(place, this.best[k]!);
      if (liking <= top) continue;
      top = liking;
      choice = this.best[k]!;
    }
    return choice;
  }

  /** How much worse character `g` fits than the best one from the last {@link Matcher.find}. */
  regret(g: number, mean: number): number {
    const d = mean - this.shapes.mean[g]!;
    let dot = 0;
    for (let k = 0; k < ZONES; k++) dot += this.zones[k]! * this.unit[g * ZONES + k]!;
    return d * d * 4 + this.uneven[g]! - this.follow * 0.55 * dot - this.costs[0]!;
  }

  /** First character with at least this much ink. */
  private start(mean: number): number {
    const list = this.shapes.mean;
    let lo = 0;
    let hi = list.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (list[mid]! < mean) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }
}
