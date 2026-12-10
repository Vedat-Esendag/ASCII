import type { Charset } from '../grid/Charset';

/** A monospace font stack that looks right on every platform. */
export const DEFAULT_FONT =
  '"JetBrains Mono", "Fira Code", "SF Mono", Menlo, Consolas, "DejaVu Sans Mono", "Liberation Mono", monospace';

export interface AtlasOptions {
  /** Cell height in device pixels. */
  cellHeight: number;
  /** CSS font-family list. */
  fontFamily?: string;
  /** Font size as a share of the cell height. Default 0.82. */
  fontScale?: number;
}

// Block elements are drawn as shapes so they tile with no gaps.
const BLOCKS: Record<string, (ctx: CanvasRenderingContext2D, w: number, h: number) => void> = {
  '█': (c, w, h) => c.fillRect(0, 0, w, h),
  '▀': (c, w, h) => c.fillRect(0, 0, w, Math.round(h / 2)),
  '▄': (c, w, h) => c.fillRect(0, Math.round(h / 2), w, h - Math.round(h / 2)),
  '▌': (c, w, h) => c.fillRect(0, 0, Math.round(w / 2), h),
  '▐': (c, w, h) => c.fillRect(Math.round(w / 2), 0, w - Math.round(w / 2), h),
  '░': (c, w, h) => shade(c, w, h, 0.25),
  '▒': (c, w, h) => shade(c, w, h, 0.5),
  '▓': (c, w, h) => shade(c, w, h, 0.75),
};

function shade(ctx: CanvasRenderingContext2D, w: number, h: number, alpha: number) {
  ctx.globalAlpha = alpha;
  ctx.fillRect(0, 0, w, h);
  ctx.globalAlpha = 1;
}

/**
 * Draws every character of a charset once into a canvas, laid out in a grid of
 * equal slots. The renderer uploads it as a texture and stamps one slot per
 * grid cell. Glyphs are white on transparent; color is applied in the shader.
 */
export class GlyphAtlas {
  readonly canvas: HTMLCanvasElement | OffscreenCanvas;
  readonly cellWidth: number;
  readonly cellHeight: number;
  readonly fontFamily: string;
  readonly fontPx: number;
  /** Slots per atlas row. */
  columns = 1;
  /** Charset version the atlas was last drawn for. */
  version = -1;

  private readonly ctx: CanvasRenderingContext2D;

  constructor({ cellHeight, fontFamily = DEFAULT_FONT, fontScale = 0.82 }: AtlasOptions) {
    this.canvas = createCanvas(1, 1);
    const ctx = this.canvas.getContext('2d', { willReadFrequently: false }) as CanvasRenderingContext2D | null;
    if (!ctx) throw new Error('2D canvas is not available');
    this.ctx = ctx;
    this.fontFamily = fontFamily;
    this.cellHeight = Math.max(4, Math.round(cellHeight));
    this.fontPx = Math.max(4, Math.round(this.cellHeight * fontScale));
    ctx.font = this.font;
    this.cellWidth = Math.max(2, Math.round(ctx.measureText('M').width));
  }

  get font(): string {
    return `${this.fontPx}px ${this.fontFamily}`;
  }

  get width(): number {
    return this.canvas.width;
  }

  get height(): number {
    return this.canvas.height;
  }

  /** Redraws the atlas when the charset has changed. Returns true if it did. */
  update(charset: Charset): boolean {
    if (charset.version === this.version) return false;
    this.draw(charset.toArray());
    this.version = charset.version;
    return true;
  }

  private draw(chars: readonly string[]): void {
    // Leave room to grow so adding a few glyphs doesn't resize the texture.
    const capacity = Math.max(64, 2 ** Math.ceil(Math.log2(chars.length)));
    this.columns = Math.ceil(Math.sqrt(capacity));
    const rows = Math.ceil(capacity / this.columns);
    const w = this.columns * this.cellWidth;
    const h = rows * this.cellHeight;
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }

    const ctx = this.ctx;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#fff';
    ctx.font = this.font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    chars.forEach((ch, i) => {
      if (i === 0) return; // empty glyph
      const x = (i % this.columns) * this.cellWidth;
      const y = Math.floor(i / this.columns) * this.cellHeight;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, this.cellWidth, this.cellHeight);
      ctx.clip();
      const block = BLOCKS[ch];
      if (block) {
        ctx.translate(x, y);
        block(ctx, this.cellWidth, this.cellHeight);
      } else {
        ctx.fillText(ch, x + this.cellWidth / 2, y + this.cellHeight / 2 + this.fontPx * 0.04);
      }
      ctx.restore();
    });
  }
}

function createCanvas(w: number, h: number): HTMLCanvasElement | OffscreenCanvas {
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }
  return new OffscreenCanvas(w, h);
}
