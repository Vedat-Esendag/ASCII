import { CharGrid } from '../grid/CharGrid';
import { Charset } from '../grid/Charset';
import { GlyphAtlas } from '../render/GlyphAtlas';
import { Renderer } from '../render/Renderer';
import type { Tick } from '../clock/Clock';
import { drawCodePanel, type CodePanel } from './codePanel';

/** A scene drawing function, the same shape as Stage's onDraw. */
export type DrawScene = (grid: CharGrid, tick: Tick) => void;

/**
 * Renders frames at any size, without a visible canvas. Used by the exporters,
 * so a 1080×1920 export doesn't depend on the window size.
 */
export class OfflineRenderer {
  readonly width: number;
  readonly height: number;
  readonly canvas: OffscreenCanvas;
  readonly grid: CharGrid;
  readonly atlas: GlyphAtlas;
  readonly renderer: Renderer;
  private readonly copy: OffscreenCanvas;
  private readonly copyCtx: OffscreenCanvasRenderingContext2D;

  constructor(width: number, height: number, charset = new Charset()) {
    this.width = width;
    this.height = height;
    // Aim for about 36 columns across a 1080 px wide frame.
    this.atlas = new GlyphAtlas({ cellHeight: Math.round((width / 36) / 0.6) });
    this.canvas = new OffscreenCanvas(width, height);
    this.renderer = new Renderer(this.canvas);
    this.renderer.resize(width, height);
    this.grid = new CharGrid(Math.floor(width / this.atlas.cellWidth), Math.floor(height / this.atlas.cellHeight), charset);

    this.copy = new OffscreenCanvas(width, height);
    const ctx = this.copy.getContext('2d');
    if (!ctx) throw new Error('2D canvas is not available');
    this.copyCtx = ctx;
  }

  /** Draws one frame into the canvas. */
  render(draw: DrawScene, tick: Tick, panel?: CodePanel): void {
    this.grid.clear();
    draw(this.grid, tick);
    if (panel) drawCodePanel(this.grid, panel, tick.time);
    this.renderer.render(this.grid, this.atlas);
  }

  /** RGBA pixels of the last rendered frame. Read right after render(). */
  pixels(): Uint8ClampedArray {
    this.copyCtx.drawImage(this.canvas, 0, 0);
    return this.copyCtx.getImageData(0, 0, this.width, this.height).data;
  }

  /** PNG of the last rendered frame. */
  async png(): Promise<Blob> {
    this.copyCtx.drawImage(this.canvas, 0, 0);
    return this.copy.convertToBlob({ type: 'image/png' });
  }

  dispose(): void {
    this.renderer.dispose();
  }
}
