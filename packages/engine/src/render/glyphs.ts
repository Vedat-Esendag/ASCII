import { CELL_H, CELL_W } from '../grid/cell';

/** A monospace font stack that looks right on every platform. */
export const DEFAULT_FONT =
  '"JetBrains Mono Variable", "JetBrains Mono", "Fira Code", "SF Mono", Menlo, Consolas, "DejaVu Sans Mono", "Liberation Mono", monospace';

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** Quadrant blocks as bits: 1 top left, 2 top right, 4 bottom left, 8 bottom right. */
export const QUADRANTS = [' ', '▘', '▝', '▀', '▖', '▌', '▞', '▛', '▗', '▚', '▐', '▜', '▄', '▙', '▟', '█'] as const;

/** First braille character. Adding dot bits 0..255 gives every pattern. */
export const BRAILLE = 0x2800;

/** Bit for each braille dot, by row (4) and column (2). */
export const BRAILLE_BITS = [0x01, 0x08, 0x02, 0x10, 0x04, 0x20, 0x40, 0x80] as const;

const SHADES: Record<string, number> = { '░': 0.25, '▒': 0.5, '▓': 0.75 };
const DOTS: Record<string, number> = { '·': 0.16, '•': 0.3, '●': 0.5 };

/**
 * Blocks, braille and dots are drawn as shapes, not letters. They tile without
 * gaps and look the same whatever fonts a computer has.
 */
function drawShape(ctx: Ctx, ch: string, w: number, h: number): boolean {
  const quad = (QUADRANTS as readonly string[]).indexOf(ch);
  if (quad > 0) {
    const mx = Math.round(w / 2);
    const my = Math.round(h / 2);
    if (quad & 1) ctx.fillRect(0, 0, mx, my);
    if (quad & 2) ctx.fillRect(mx, 0, w - mx, my);
    if (quad & 4) ctx.fillRect(0, my, mx, h - my);
    if (quad & 8) ctx.fillRect(mx, my, w - mx, h - my);
    return true;
  }
  const shade = SHADES[ch];
  if (shade !== undefined) {
    ctx.globalAlpha = shade;
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 1;
    return true;
  }
  const dot = DOTS[ch];
  if (dot !== undefined) {
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w * dot, 0, Math.PI * 2);
    ctx.fill();
    return true;
  }
  const code = ch.codePointAt(0)!;
  if (code >= BRAILLE && code < BRAILLE + 256) {
    const r = Math.min(w / 4, h / 8) * 0.98;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      if (!((code - BRAILLE) & BRAILLE_BITS[i]!)) continue;
      const cx = ((i % 2) + 0.5) * (w / 2);
      const cy = (Math.floor(i / 2) + 0.5) * (h / 4);
      ctx.moveTo(cx + r, cy);
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
    }
    ctx.fill();
    return true;
  }
  return false;
}

/**
 * Draws single characters into cells. The font is sized so a character fills
 * the width of its cell, and placed so capitals and descenders are centred.
 */
export class GlyphPainter {
  private readonly fontPx: number;
  private readonly baseline: number;

  constructor(
    private readonly ctx: Ctx,
    readonly width: number,
    readonly height: number,
    readonly fontFamily: string = DEFAULT_FONT,
    readonly weight: number = 400,
  ) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    // Measured at a large size, because small sizes round.
    ctx.font = `${weight} 200px ${fontFamily}`;
    const advance = ctx.measureText('0').width / 200 || 0.6;
    const cap = ctx.measureText('H').actualBoundingBoxAscent / 200 || 0.72;
    const drop = ctx.measureText('g').actualBoundingBoxDescent / 200 || 0.2;
    // Narrow fonts may not grow so tall that capitals leave the cell.
    this.fontPx = Math.min(width / advance, (height * 1.02) / (cap + drop * 0.6));
    this.baseline = (height + (cap - drop) * this.fontPx) / 2;
  }

  /** Draws `ch` with its cell's top-left corner at (x, y), in the current fill colour. */
  draw(ch: string, x: number, y: number, weight = 0): void {
    const { ctx, width, height } = this;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, width, height);
    ctx.clip();
    ctx.translate(x, y);
    if (!drawShape(ctx, ch, width, height)) {
      ctx.font = `${weight || this.weight} ${this.fontPx}px ${this.fontFamily}`;
      ctx.fillText(ch, width / 2, this.baseline);
    }
    ctx.restore();
  }
}

/** The ink of a set of characters: what the picture converter matches against. */
export interface GlyphShapes {
  /** Characters, from least to most ink. The first is always a space. */
  chars: string[];
  /** Font weight per character, 0 for the default. */
  weights: number[];
  /**
   * Ink per character in 3 × 5 zones, row by row, scaled so that the
   * heaviest character averages 1.
   */
  ink: Float32Array;
  /** Average of the zones per character, 0..1, rising. */
  mean: Float32Array;
}

/** Zones per cell. They're square, because a cell is 3 wide and 5 tall. */
export const ZONES = CELL_W * CELL_H;

/** Finds the ink of characters. Supplied by the host, because it needs a canvas. */
export type GlyphSource = (chars: string, weights?: readonly number[]) => GlyphShapes;

/** Orders characters by ink, scales them, and makes sure there's a space. */
export function toShapes(entries: { ch: string; weight: number; ink: ArrayLike<number> }[]): GlyphShapes {
  const seen = new Set<string>();
  const list = [{ ch: ' ', weight: 0, ink: new Float32Array(ZONES) as ArrayLike<number> }, ...entries]
    .filter((e) => {
      const key = e.ch === ' ' ? ' ' : `${e.weight}:${e.ch}`;
      return seen.has(key) ? false : (seen.add(key), true);
    })
    .map((e) => ({ ...e, mean: Array.from(e.ink).reduce((a, b) => a + b, 0) / ZONES }))
    .sort((a, b) => a.mean - b.mean);
  const top = list[list.length - 1]!.mean || 1;
  const shapes: GlyphShapes = {
    chars: list.map((e) => e.ch),
    weights: list.map((e) => e.weight),
    ink: new Float32Array(list.length * ZONES),
    mean: new Float32Array(list.length),
  };
  list.forEach((e, i) => {
    shapes.mean[i] = e.mean / top;
    for (let z = 0; z < ZONES; z++) shapes.ink[i * ZONES + z] = e.ink[z]! / top;
  });
  return shapes;
}

/**
 * Stand-in for when there's no canvas (tests, servers): characters are taken
 * to be in order from light to heavy, with their ink spread evenly.
 */
export const flatShapes: GlyphSource = (chars) => {
  const list = [...chars];
  const steps = Math.max(1, list.length - 1);
  return toShapes(list.map((ch, i) => ({ ch, weight: 0, ink: new Float32Array(ZONES).fill(list.length === 1 ? 1 : i / steps) })));
};

/** Measures characters by drawing them. Results are kept, so repeated calls are free. */
export function measureGlyphs(fontFamily: string = DEFAULT_FONT, weight = 400): GlyphSource {
  const cache = new Map<string, GlyphShapes>();
  const zone = 8;
  const w = CELL_W * zone;
  const h = CELL_H * zone;
  return (chars, weights = [0]) => {
    const key = `${weights.join()}|${chars}`;
    const known = cache.get(key);
    if (known) return known;
    const list = [...new Set(chars)].flatMap((ch) => (ch === ' ' ? [] : weights.map((wt) => ({ ch, weight: wt }))));
    const canvas = createCanvas(w, Math.max(1, list.length) * h);
    const ctx = canvas.getContext('2d', { willReadFrequently: true }) as Ctx | null;
    if (!ctx) throw new Error('2D canvas is not available');
    ctx.fillStyle = '#fff';
    const painter = new GlyphPainter(ctx, w, h, fontFamily, weight);
    list.forEach((g, i) => painter.draw(g.ch, 0, i * h, g.weight));
    const px = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const shapes = toShapes(
      list.map((g, i) => {
        const ink = new Float32Array(ZONES);
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const z = Math.floor(y / zone) * CELL_W + Math.floor(x / zone);
            ink[z] = ink[z]! + px[((i * h + y) * w + x) * 4 + 3]! / (255 * zone * zone);
          }
        }
        return { ...g, ink };
      }),
    );
    cache.set(key, shapes);
    return shapes;
  };
}

export function createCanvas(w: number, h: number): HTMLCanvasElement | OffscreenCanvas {
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }
  return new OffscreenCanvas(w, h);
}
