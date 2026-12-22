import { Clock, FpsMeter, type Tick } from './clock/Clock';
import { CharGrid } from './grid/CharGrid';
import { Charset } from './grid/Charset';
import { DEFAULT_FONT } from './render/glyphs';
import { GlyphAtlas } from './render/GlyphAtlas';
import { Renderer, type RenderSettings } from './render/Renderer';

export interface StageOptions {
  /** Grid size in characters. Default 80 × 45. */
  cols?: number;
  rows?: number;
  /** Cell height in device pixels. Rounded to keep the cell's 3 : 5 shape. Default 20. */
  cellHeight?: number;
  /** CSS font-family list for glyphs. */
  fontFamily?: string;
  /** Font weight. Default 400. */
  weight?: number;
  /** Simulation steps per second. Default 60. */
  fps?: number;
  /** Starting render settings (glow, background, ...). */
  render?: Partial<RenderSettings>;
  /** Shared charset. One is made if omitted. */
  charset?: Charset;
}

/** Called once per simulation step, at a fixed rate. */
export type StepFn = (tick: Tick) => void;
/** Called once per displayed frame, with a cleared grid to draw into. */
export type DrawFn = (grid: CharGrid, tick: Tick) => void;

/**
 * Wires a canvas to the engine: it holds a grid of a fixed size, runs the
 * fixed-step clock on `requestAnimationFrame`, and renders each frame. The
 * canvas gets exactly as many pixels as the grid needs. Its size on the page
 * is up to CSS.
 *
 * ```ts
 * const stage = new Stage(canvas, { cols: 120, rows: 40 });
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

  /** Length of one loop in seconds. Time runs from 0 to this, then starts again. 0 = no loop. */
  loop = 0;
  /**
   * When false, frames are only drawn after {@link Stage.invalidate}. Set it
   * for a still picture, so an idle page uses no power.
   */
  animated = true;
  /** Draws on every n-th step only. Raise it when a scene is too heavy to draw each time. */
  interval = 1;

  /** Where time comes from, when something else sets the pace, such as a playing video. */
  timeSource: (() => number) | null = null;
  /** Loudness of a soundtrack right now, 0..1. */
  level: (() => number) | null = null;

  private font: { fontFamily: string; weight: number };
  private readonly stepFns: StepFn[] = [];
  private readonly drawFns: DrawFn[] = [];
  private rafId = 0;
  private lastTime = -1;
  private stepsSinceDraw = 0;
  private dirty = true;

  constructor(canvas: HTMLCanvasElement, options: StageOptions = {}) {
    this.canvas = canvas;
    this.font = { fontFamily: options.fontFamily ?? DEFAULT_FONT, weight: options.weight ?? 400 };
    this.charset = options.charset ?? new Charset();
    this.clock = new Clock({ fps: options.fps ?? 60 });
    this.renderer = new Renderer(canvas, options.render);
    this.atlas = new GlyphAtlas({ cellHeight: options.cellHeight ?? 20, ...this.font });
    this.grid = new CharGrid(options.cols ?? 80, options.rows ?? 45, this.charset);
    this.fit();
  }

  /** Render settings. Call {@link Stage.invalidate} after changing them on a still picture. */
  get settings(): RenderSettings {
    return this.renderer.settings;
  }

  /** The moment being shown. Loops are already wrapped. */
  get tick(): Tick {
    const { dt, frame } = this.clock.tick;
    const time = this.timeSource?.() ?? this.clock.time;
    const tick: Tick = { time: this.loop > 0 ? time % this.loop : time, dt, frame };
    if (this.loop > 0) tick.loop = this.loop;
    if (this.level) tick.level = this.level();
    return tick;
  }

  /** Changes how many characters the grid holds. */
  setGrid(cols: number, rows: number): void {
    if (cols === this.grid.cols && rows === this.grid.rows) return;
    this.grid = new CharGrid(cols, rows, this.charset);
    this.fit();
  }

  /** Changes how many pixels each cell gets. The grid stays the same. */
  setCellHeight(px: number): void {
    const atlas = new GlyphAtlas({ cellHeight: px, ...this.font });
    if (atlas.cellHeight === this.atlas.cellHeight) return;
    this.atlas = atlas;
    this.fit();
  }

  /** Changes the font. Also call it again once a web font has finished loading. */
  setFont(fontFamily: string, weight = 400): void {
    this.font = { fontFamily, weight };
    this.atlas = new GlyphAtlas({ cellHeight: this.atlas.cellHeight, ...this.font });
    this.dirty = true;
  }

  onStep(fn: StepFn): this {
    this.stepFns.push(fn);
    return this;
  }

  onDraw(fn: DrawFn): this {
    this.drawFns.push(fn);
    return this;
  }

  /** Asks for a redraw on the next frame. */
  invalidate(): void {
    this.dirty = true;
  }

  /** Jumps to a moment, in seconds. */
  seek(time: number): void {
    this.clock.seek(time);
    this.dirty = true;
  }

  /** Starts the animation loop. */
  start(): void {
    if (this.rafId) return;
    this.lastTime = -1;
    this.rafId = requestAnimationFrame(this.frame);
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
    const tick = this.tick;
    for (const fn of this.drawFns) fn(this.grid, tick);
    this.renderer.render(this.grid, this.atlas, tick.level);
    this.dirty = false;
    this.stepsSinceDraw = 0;
  }

  /** Stops the loop and frees GPU resources. */
  dispose(): void {
    this.stop();
    this.renderer.dispose();
  }

  private fit(): void {
    this.renderer.resize(this.grid.cols * this.atlas.cellWidth, this.grid.rows * this.atlas.cellHeight);
    this.dirty = true;
    if (!this.running) this.renderNow();
  }

  private frame = (now: number): void => {
    this.rafId = requestAnimationFrame(this.frame);
    this.fpsMeter.sample(now);
    const elapsed = this.lastTime < 0 ? 0 : (now - this.lastTime) / 1000;
    this.lastTime = now;

    const steps = this.clock.advance(elapsed);
    for (let i = 0; i < steps; i++) {
      this.clock.step();
      for (const fn of this.stepFns) fn(this.tick);
    }
    this.stepsSinceDraw += steps;
    // On a 120 Hz screen with a 60 fps clock, every other frame would be identical.
    if (this.dirty || (this.animated && steps > 0 && this.stepsSinceDraw >= this.interval)) this.renderNow();
  };
}
