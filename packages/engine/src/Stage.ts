import { Clock, FpsMeter, type Tick } from './clock/Clock';
import { CharGrid } from './grid/CharGrid';
import { Charset } from './grid/Charset';
import { DEFAULT_FONT, GlyphAtlas } from './render/GlyphAtlas';
import { Renderer, type RenderSettings } from './render/Renderer';

export interface StageOptions {
  /** Cell height in CSS pixels. Default 16. */
  cellSize?: number;
  /** CSS font-family list for glyphs. */
  fontFamily?: string;
  /** Simulation steps per second. Default 60. */
  fps?: number;
  /** Device pixel ratio cap. Default 2. */
  maxPixelRatio?: number;
  /** Starting render settings (glow, background, ...). */
  render?: Partial<RenderSettings>;
  /** Shared charset. One is made if omitted. */
  charset?: Charset;
  /** Characters to put in the atlas up front. */
  preloadChars?: string;
}

/** Called once per simulation step, at a fixed rate. */
export type StepFn = (tick: Tick) => void;
/** Called once per displayed frame, with a cleared grid to draw into. */
export type DrawFn = (grid: CharGrid, tick: Tick) => void;
/** Called when the grid is resized. */
export type ResizeFn = (grid: CharGrid) => void;

/**
 * Wires a canvas to the engine: it sizes the grid to fill the canvas, runs
 * the fixed-step clock on `requestAnimationFrame`, and renders each frame.
 *
 * ```ts
 * const stage = new Stage(canvas, { cellSize: 16 });
 * stage.onDraw((grid, { time }) => grid.text(2, 2, 'hello', hex('#7cf')));
 * stage.start();
 * ```
 */
export class Stage {
  readonly canvas: HTMLCanvasElement;
  readonly renderer: Renderer;
  readonly clock: Clock;
  readonly charset: Charset;
  readonly fpsMeter = new FpsMeter();

  grid: CharGrid;
  atlas: GlyphAtlas;

  private cellSizeCss: number;
  private readonly fontFamily: string;
  private readonly maxPixelRatio: number;
  private readonly stepFns: StepFn[] = [];
  private readonly drawFns: DrawFn[] = [];
  private readonly resizeFns: ResizeFn[] = [];
  private readonly observer: ResizeObserver;
  private rafId = 0;
  private lastTime = -1;
  private needsRender = true;

  constructor(canvas: HTMLCanvasElement, options: StageOptions = {}) {
    this.canvas = canvas;
    this.cellSizeCss = options.cellSize ?? 16;
    this.fontFamily = options.fontFamily ?? DEFAULT_FONT;
    this.maxPixelRatio = options.maxPixelRatio ?? 2;
    this.charset = options.charset ?? new Charset();
    if (options.preloadChars) this.charset.add(options.preloadChars);
    this.clock = new Clock({ fps: options.fps ?? 60 });
    this.renderer = new Renderer(canvas, options.render);
    this.atlas = this.makeAtlas();
    this.grid = new CharGrid(0, 0, this.charset);

    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(canvas);
    this.resize();
  }

  /** Render settings. Change them any time. */
  get settings(): RenderSettings {
    return this.renderer.settings;
  }

  get pixelRatio(): number {
    return Math.min(this.maxPixelRatio, globalThis.devicePixelRatio || 1);
  }

  get cellSize(): number {
    return this.cellSizeCss;
  }

  /** Changes the cell height (CSS px). The grid is resized to match. */
  set cellSize(px: number) {
    const clamped = Math.max(4, Math.min(96, px));
    if (clamped === this.cellSizeCss) return;
    this.cellSizeCss = clamped;
    this.atlas = this.makeAtlas();
    this.resize(true);
  }

  onStep(fn: StepFn): this {
    this.stepFns.push(fn);
    return this;
  }

  onDraw(fn: DrawFn): this {
    this.drawFns.push(fn);
    return this;
  }

  onResize(fn: ResizeFn): this {
    this.resizeFns.push(fn);
    fn(this.grid);
    return this;
  }

  /** Starts the animation loop. */
  start(): void {
    if (this.rafId) return;
    this.lastTime = -1;
    this.rafId = requestAnimationFrame(this.loop);
  }

  /** Stops the animation loop. */
  stop(): void {
    cancelAnimationFrame(this.rafId);
    this.rafId = 0;
  }

  get running(): boolean {
    return this.rafId !== 0;
  }

  /** Draws and renders the current tick right now. */
  renderNow(): void {
    this.grid.clear();
    const tick = this.clock.tick;
    for (const fn of this.drawFns) fn(this.grid, tick);
    this.renderer.render(this.grid, this.atlas);
    this.needsRender = false;
  }

  /** Re-measures the canvas and resizes the grid if needed. */
  resize(force = false): void {
    const dpr = this.pixelRatio;
    const width = Math.max(1, Math.round(this.canvas.clientWidth * dpr));
    const height = Math.max(1, Math.round(this.canvas.clientHeight * dpr));
    this.renderer.resize(width, height);

    const cols = Math.floor(width / this.atlas.cellWidth);
    const rows = Math.floor(height / this.atlas.cellHeight);
    if (force || cols !== this.grid.cols || rows !== this.grid.rows) {
      this.grid = new CharGrid(cols, rows, this.charset);
      for (const fn of this.resizeFns) fn(this.grid);
    }
    this.needsRender = true;
    if (!this.running) this.renderNow();
  }

  /** Stops the loop and frees GPU resources. */
  dispose(): void {
    this.stop();
    this.observer.disconnect();
    this.renderer.dispose();
  }

  private makeAtlas(): GlyphAtlas {
    return new GlyphAtlas({
      cellHeight: Math.round(this.cellSizeCss * this.pixelRatio),
      fontFamily: this.fontFamily,
    });
  }

  private loop = (now: number): void => {
    this.rafId = requestAnimationFrame(this.loop);
    this.fpsMeter.sample(now);
    const elapsed = this.lastTime < 0 ? 0 : (now - this.lastTime) / 1000;
    this.lastTime = now;

    const steps = this.clock.advance(elapsed);
    for (let i = 0; i < steps; i++) {
      const tick = this.clock.step();
      for (const fn of this.stepFns) fn(tick);
    }
    // Only redraw when time moved or something changed. On a 120 Hz screen
    // with a 60 fps clock, every other frame would be identical.
    if (steps > 0 || this.needsRender) this.renderNow();
  };
}
