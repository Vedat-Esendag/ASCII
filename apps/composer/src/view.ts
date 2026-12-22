import { CELL_H, CELL_W } from '@ascii-scene-studio/engine';
import { MASK_SIZE, contentWindow, maskWeights, type Mask, type Window } from '@ascii-scene-studio/elements';
import type { Preview } from './preview';
import { store } from './state';

/** A place on the artboard. */
export interface Spot {
  /** 0..1 of the artboard. */
  u: number;
  v: number;
  /** Cell. */
  x: number;
  y: number;
  /** 0..1 of the picture. The same as u and v when there is none. */
  pu: number;
  pv: number;
}

/** Room around the artboard, in CSS pixels. */
const MARGIN = 28;
/** Largest drawing buffer: more pixels than this only cost time. */
const MAX_PIXELS = 20_000_000;

/** Where the artboard lies on the desk: zooming, moving around, and what's under the pointer. */
export class View {
  /** 1 = the whole artboard fits. */
  private zoom = 1;
  private panX = 0;
  private panY = 0;
  private settle = 0;
  private readonly tint: CanvasRenderingContext2D;
  private readonly listeners: (() => void)[] = [];
  private tinted = '';

  constructor(
    private readonly desk: HTMLElement,
    readonly board: HTMLElement,
    tint: HTMLCanvasElement,
    private readonly preview: Preview,
  ) {
    this.tint = tint.getContext('2d')!;
    new ResizeObserver(() => this.layout()).observe(desk);
    desk.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        if (e.shiftKey) this.pan(-(e.deltaX || e.deltaY), 0);
        // A pinch on a trackpad arrives as a wheel with ctrl held, in much smaller steps.
        else this.zoomBy(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), e.clientX, e.clientY);
      },
      { passive: false },
    );
  }

  onChange(fn: () => void): void {
    this.listeners.push(fn);
  }

  get percent(): number {
    return Math.round(this.zoom * 100);
  }

  fit(): void {
    this.zoom = 1;
    this.panX = this.panY = 0;
    this.layout();
  }

  pan(dx: number, dy: number): void {
    this.panX += dx;
    this.panY += dy;
    this.layout();
  }

  /** Zooms, keeping the point under (clientX, clientY) where it is. */
  zoomBy(factor: number, clientX?: number, clientY?: number): void {
    const next = Math.min(16, Math.max(0.4, this.zoom * factor));
    const box = this.desk.getBoundingClientRect();
    const x = (clientX ?? box.left + box.width / 2) - box.left - box.width / 2;
    const y = (clientY ?? box.top + box.height / 2) - box.top - box.height / 2;
    const f = next / this.zoom;
    this.panX = x - (x - this.panX) * f;
    this.panY = y - (y - this.panY) * f;
    this.zoom = next;
    this.layout();
  }

  /** Size of the whole artboard when it fits, in CSS pixels. */
  private fitted(): [number, number] {
    const { cols, rows } = this.preview.stage.grid;
    const dpr = window.devicePixelRatio || 1;
    const style = getComputedStyle(this.desk);
    const inset = (side: string): number => parseFloat(style.getPropertyValue(`--inset-${side}`)) || 0;
    const w = Math.max(80, this.desk.clientWidth - inset('left') - inset('right') - MARGIN * 2);
    const h = Math.max(80, this.desk.clientHeight - inset('top') - inset('bottom') - MARGIN * 2);
    const unit = Math.min((w * dpr) / (cols * CELL_W), (h * dpr) / (rows * CELL_H));
    // Whole pixels per part of a character look crispest, unless too much room is lost.
    const whole = Math.floor(unit);
    const used = whole >= 2 && whole / unit > 0.84 ? whole : unit;
    return [(cols * CELL_W * used) / dpr, (rows * CELL_H * used) / dpr];
  }

  layout(): void {
    const [fw, fh] = this.fitted();
    const w = fw * this.zoom;
    const h = fh * this.zoom;
    // Some of the artboard always stays in sight.
    const roomX = Math.max(0, (w + this.desk.clientWidth) / 2 - 80);
    const roomY = Math.max(0, (h + this.desk.clientHeight) / 2 - 80);
    if (this.zoom <= 1) this.panX = this.panY = 0;
    this.panX = Math.min(roomX, Math.max(-roomX, this.panX));
    this.panY = Math.min(roomY, Math.max(-roomY, this.panY));
    const dpr = window.devicePixelRatio || 1;
    const snap = (v: number): number => Math.round(v * dpr) / dpr;
    const style = getComputedStyle(this.desk);
    const inset = (side: string): number => parseFloat(style.getPropertyValue(`--inset-${side}`)) || 0;
    const left = (this.desk.clientWidth + inset('left') - inset('right') - w) / 2 + this.panX;
    const top = (this.desk.clientHeight + inset('top') - inset('bottom') - h) / 2 + this.panY;
    this.board.style.width = `${w}px`;
    this.board.style.height = `${h}px`;
    this.board.style.transform = `translate(${snap(left)}px, ${snap(top)}px)`;
    // Drawing new characters takes a moment, so it waits until zooming stops.
    clearTimeout(this.settle);
    this.settle = window.setTimeout(() => this.sharpen(), this.zoom === 1 ? 0 : 140);
    for (const fn of this.listeners) fn();
  }

  /** Gives the canvas as many pixels as it takes up on the screen. */
  private sharpen(): void {
    const { cols, rows } = this.preview.stage.grid;
    const dpr = window.devicePixelRatio || 1;
    const unit = (this.board.clientWidth * dpr) / (cols * CELL_W);
    const most = Math.sqrt(MAX_PIXELS / (cols * CELL_W * rows * CELL_H));
    const near = Math.round(unit);
    const units = Math.abs(unit - near) < 0.02 ? near : Math.ceil(unit);
    this.preview.stage.setCellHeight(Math.max(2, Math.min(units, Math.floor(most))) * CELL_H);
    this.preview.stage.invalidate();
  }

  // ---- What's under the pointer ----

  /** The part of the picture on the artboard. */
  get window(): Window {
    const { cols, rows } = this.preview.stage.grid;
    return contentWindow(store.scene, store.images, cols, rows);
  }

  spot(e: { clientX: number; clientY: number }): Spot {
    const box = this.board.getBoundingClientRect();
    const u = (e.clientX - box.left) / box.width;
    const v = (e.clientY - box.top) / box.height;
    const { cols, rows } = this.preview.stage.grid;
    const view = this.window;
    return {
      u,
      v,
      x: Math.floor(u * cols),
      y: Math.floor(v * rows),
      pu: view.x + u * view.w,
      pv: view.y + v * view.h,
    };
  }

  /** Width of `share` of the picture's height, in CSS pixels. */
  brushSize(share: number): number {
    return (share / this.window.h) * this.board.clientHeight;
  }

  /** Shows which cells are in a mask, or nothing. */
  showMask(mask: Mask | null): void {
    const { canvas } = this.tint;
    canvas.hidden = mask === null;
    if (!mask) {
      this.tinted = '';
      return;
    }
    const { cols, rows } = this.preview.stage.grid;
    const weights = maskWeights(mask, cols, rows, this.window);
    canvas.width = cols;
    canvas.height = rows;
    const image = this.tint.createImageData(cols, rows);
    for (let i = 0; i < weights.length; i++) {
      // The rest is dimmed, so the chosen part keeps its own colours.
      image.data[i * 4 + 3] = Math.round((1 - weights[i]!) * 175);
    }
    this.tint.putImageData(image, 0, 0);
    this.tinted = String(MASK_SIZE);
  }

  get showingMask(): boolean {
    return this.tinted !== '';
  }
}
