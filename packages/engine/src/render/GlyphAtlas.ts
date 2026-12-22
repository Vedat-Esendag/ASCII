import { cellPixels } from '../grid/cell';
import type { Charset } from '../grid/Charset';
import { DEFAULT_FONT, GlyphPainter, createCanvas } from './glyphs';

export interface AtlasOptions {
  /** Cell height in device pixels. Rounded so the cell keeps its 3 : 5 shape. */
  cellHeight: number;
  /** CSS font-family list. */
  fontFamily?: string;
  /** Font weight for characters without their own. Default 400. */
  weight?: number;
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
  readonly weight: number;
  /** Slots per atlas row. */
  columns = 1;
  /** Charset version the atlas was last drawn for. */
  version = -1;

  private readonly ctx: CanvasRenderingContext2D;

  constructor({ cellHeight, fontFamily = DEFAULT_FONT, weight = 400 }: AtlasOptions) {
    this.canvas = createCanvas(1, 1);
    const ctx = this.canvas.getContext('2d', { willReadFrequently: false }) as CanvasRenderingContext2D | null;
    if (!ctx) throw new Error('2D canvas is not available');
    this.ctx = ctx;
    this.fontFamily = fontFamily;
    this.weight = weight;
    const cell = cellPixels(cellHeight);
    this.cellWidth = cell.width;
    this.cellHeight = cell.height;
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
    this.draw(charset);
    this.version = charset.version;
    return true;
  }

  private draw(charset: Charset): void {
    const chars = charset.toArray();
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
    const painter = new GlyphPainter(ctx, this.cellWidth, this.cellHeight, this.fontFamily, this.weight);
    chars.forEach((ch, i) => {
      if (i === 0) return; // empty glyph
      const x = (i % this.columns) * this.cellWidth;
      const y = Math.floor(i / this.columns) * this.cellHeight;
      painter.draw(ch, x, y, charset.weightAt(i));
    });
  }
}
