import { CELL_H, CELL_W, cellHeightFor } from '../grid/cell';
import { CharGrid } from '../grid/CharGrid';
import { Charset } from '../grid/Charset';
import { GlyphAtlas } from '../render/GlyphAtlas';
import { Renderer, type RenderSettings } from '../render/Renderer';
import type { Tick } from '../clock/Clock';

/** A scene drawing function, the same shape as Stage's onDraw. */
export type DrawScene = (grid: CharGrid, tick: Tick) => void;

/** What to render: the same grid, font and settings as the preview, at any pixel size. */
export interface PictureOptions {
  cols: number;
  rows: number;
  /** Output size in pixels. */
  width: number;
  height: number;
  fontFamily?: string;
  weight?: number;
  settings?: Partial<RenderSettings>;
}

/** Largest side of the drawing buffer. Every WebGL2 device in use supports this. */
const MAX_SIDE = 8192;

/**
 * Renders frames at any size, without a visible canvas. The grid is the same
 * one the preview uses, so an export shows the same characters. Cells are
 * drawn at a whole number of pixels, at least as large as needed, and the
 * result is scaled down to the exact output size.
 */
export class OfflineRenderer {
  readonly width: number;
  readonly height: number;
  readonly grid: CharGrid;
  readonly atlas: GlyphAtlas;
  readonly renderer: Renderer;
  private readonly source: OffscreenCanvas;
  private readonly output: OffscreenCanvas;
  private readonly ctx: OffscreenCanvasRenderingContext2D;

  constructor({ cols, rows, width, height, fontFamily, weight, settings }: PictureOptions) {
    this.width = Math.round(width);
    this.height = Math.round(height);
    const limit = Math.min(Math.floor(MAX_SIDE / (cols * CELL_W)), Math.floor(MAX_SIDE / (rows * CELL_H)));
    const cellHeight = Math.min(cellHeightFor(cols, this.width), Math.max(1, limit) * CELL_H);
    this.atlas = new GlyphAtlas({ cellHeight, fontFamily, weight });
    this.grid = new CharGrid(cols, rows, new Charset());
    this.source = new OffscreenCanvas(1, 1);
    this.renderer = new Renderer(this.source, settings);
    this.renderer.resize(cols * this.atlas.cellWidth, rows * this.atlas.cellHeight);

    this.output = new OffscreenCanvas(this.width, this.height);
    const ctx = this.output.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('2D canvas is not available');
    ctx.imageSmoothingQuality = 'high';
    this.ctx = ctx;
  }

  /** Draws one frame and returns the canvas that holds it. The canvas is reused by the next call. */
  render(draw: DrawScene, tick: Tick): OffscreenCanvas {
    this.grid.clear();
    draw(this.grid, tick);
    this.renderer.render(this.grid, this.atlas, tick.level);
    this.ctx.drawImage(this.source, 0, 0, this.width, this.height);
    return this.output;
  }

  /** RGBA pixels of the last rendered frame. */
  pixels(): Uint8ClampedArray {
    return this.ctx.getImageData(0, 0, this.width, this.height).data;
  }

  /** PNG of the last rendered frame. */
  png(): Promise<Blob> {
    return this.output.convertToBlob({ type: 'image/png' });
  }

  dispose(): void {
    this.renderer.dispose();
  }
}
