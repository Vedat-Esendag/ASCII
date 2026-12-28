import { CELL_ASPECT } from '@ascii-scene-studio/engine';
import {
  drawShape,
  emptyMask,
  emptyPaint,
  resizePaint,
  selectSimilar,
  type LayerFile,
  type Mark,
  type Mask,
  type SceneFile,
  type Shape,
} from '@ascii-scene-studio/elements';
import { choices, colour, h, hint, hush, icon, say, slider, type Control, type IconName } from './dom';
import type { Preview } from './preview';
import { newId, store } from './state';
import type { Spot, View } from './view';

type ToolId = 'move' | 'hand' | 'wand' | 'brush' | 'rectangle' | 'ellipse' | 'draw' | 'text';

export const TOOLS: { id: ToolId; name: string; key: string; icon: IconName; group: number }[] = [
  { id: 'move', name: 'Move', key: 'V', icon: 'move', group: 0 },
  { id: 'hand', name: 'Look around', key: 'H', icon: 'hand', group: 0 },
  { id: 'wand', name: 'Pick an area', key: 'W', icon: 'wand', group: 1 },
  { id: 'brush', name: 'Paint an area', key: 'B', icon: 'brush', group: 1 },
  { id: 'rectangle', name: 'Rectangle area', key: 'R', icon: 'rectangle', group: 1 },
  { id: 'ellipse', name: 'Ellipse area', key: 'O', icon: 'ellipse', group: 1 },
  { id: 'draw', name: 'Draw characters', key: 'D', icon: 'pencil', group: 2 },
  { id: 'text', name: 'Text', key: 'T', icon: 'type', group: 2 },
];

const AREA_TOOLS: ToolId[] = ['wand', 'brush', 'rectangle', 'ellipse'];

/** One press of the pointer, from down to up. */
interface Stroke {
  /** Every change of one stroke is a single step for undo. */
  key: string;
  /** What it started from. */
  scene: SceneFile;
  start: Spot;
  last: Spot;
  startX: number;
  /** Mask data before the stroke. */
  before: Uint8Array | null;
  layerId: string | null;
  adding: boolean;
  /** For moving: the values at the start. */
  from: { x: number; y: number };
  /** For picking areas: how far the selection reached at the start. */
  reach: number;
}

/** The tools beside the artboard, and what the pointer does with them. */
export class Tools {
  current: ToolId = 'move';
  private stroke: Stroke | null = null;
  private handHeld = false;
  private readonly fingers = new Map<number, { x: number; y: number }>();
  private pinch: { gap: number; x: number; y: number } | null = null;
  private readonly cursor: HTMLElement;
  private readonly buttons = new Map<ToolId, HTMLButtonElement>();
  private bar: Control[] = [];
  private fade = 0;

  // ---- Choices that stay while a tool is in use ----
  private taking = false;
  private tolerance = 0.3;
  private size = 0.08;
  private penSize = 1;
  private pen: Mark = { ch: '#', color: '#ffffff' };
  private rubbing = false;

  constructor(
    private readonly desk: HTMLElement,
    rail: HTMLElement,
    private readonly options: HTMLElement,
    private readonly view: View,
    private readonly preview: Preview,
    /** Brings a layer's text box into view, ready to type. */
    private readonly editText: () => void,
  ) {
    for (const tool of TOOLS) {
      const b = h(
        'button',
        {
          type: 'button',
          class: 'tool',
          title: `${tool.name} (${tool.key})`,
          'aria-label': tool.name,
          'data-group': tool.group,
          onclick: () => this.use(tool.id),
        },
        icon(tool.icon),
      );
      this.buttons.set(tool.id, b);
      rail.append(b);
    }
    this.cursor = h('div', { class: 'brush-cursor', hidden: true });
    view.board.append(this.cursor);

    desk.addEventListener('pointerdown', (e) => this.down(e));
    desk.addEventListener('pointermove', (e) => this.move(e));
    desk.addEventListener('pointerup', (e) => this.up(e));
    desk.addEventListener('pointercancel', (e) => this.up(e));
    desk.addEventListener('pointerleave', () => {
      this.cursor.hidden = true;
      if (!this.stroke) this.view.showMask(null);
    });
    desk.addEventListener('contextmenu', (e) => e.preventDefault());
    view.onChange(() => {
      if (view.showingMask) this.showArea();
    });
    store.onChange(() => {
      if (view.showingMask) this.showArea();
      this.syncBar();
    });
    this.use('move');
  }

  get usesAreas(): boolean {
    return AREA_TOOLS.includes(this.current);
  }

  use(id: ToolId): void {
    this.current = id;
    this.taking = false;
    this.rubbing = false;
    for (const [key, b] of this.buttons) b.setAttribute('aria-pressed', String(key === id));
    this.desk.dataset.tool = id;
    this.cursor.hidden = true;
    if (!this.usesAreas) this.view.showMask(null);
    this.buildBar();
  }

  /** Space held down: any tool becomes the hand for a moment. */
  hold(on: boolean): void {
    this.handHeld = on;
    this.desk.dataset.tool = on ? 'hand' : this.current;
  }

  /** Makes the brush bigger or smaller. */
  resize(step: number): void {
    if (this.current === 'draw') this.penSize = Math.min(12, Math.max(1, this.penSize + step));
    else this.size = Math.min(0.5, Math.max(0.01, this.size * (step > 0 ? 1.2 : 1 / 1.2)));
    this.syncBar();
  }

  toggleRubber(): void {
    if (this.current === 'draw') this.rubbing = !this.rubbing;
    else if (this.usesAreas) this.taking = !this.taking;
    else return;
    this.syncBar();
  }

  // ---- The strip with options ----

  private syncBar(): void {
    for (const c of this.bar) c.sync();
  }

  private buildBar(): void {
    const mode = choices<'add' | 'take'>({
      label: 'What the tool does',
      options: [
        { value: 'add', label: 'Add' },
        { value: 'take', label: 'Take away' },
      ],
      get: () => (this.taking ? 'take' : 'add'),
      set: (v) => {
        this.taking = v === 'take';
        this.syncBar();
      },
    });
    const another: Control = {
      el: h('button', { type: 'button', class: 'plain', onclick: () => store.select(store.base?.id ?? null) }, 'Start another area'),
      sync: () => (another.el.hidden = !store.selected?.mask || store.selected.element !== 'picture'),
    };
    another.sync();
    const bars: Record<ToolId, () => Control[]> = {
      move: () => [
        slider({
          label: 'Crop closer',
          min: 1,
          max: 8,
          step: 0.05,
          reset: 1,
          unit: '%',
          get: () => store.scene.frame.zoom,
          set: (zoom) => store.change((s) => ({ ...s, frame: { ...s.frame, zoom } }), 'frame.zoom'),
          done: () => store.settle(),
        }),
        choices<'cover' | 'contain'>({
          label: 'Fit',
          options: [
            { value: 'cover', label: 'Fill' },
            { value: 'contain', label: 'Show all' },
          ],
          get: () => store.scene.frame.fit,
          set: (fit) => store.change((s) => ({ ...s, frame: { ...s.frame, fit } })),
        }),
        hint('Drag to move the picture in its frame, or the text you selected.'),
      ],
      hand: () => [hint('Drag to look around. Scroll or pinch to zoom.')],
      wand: () => [
        mode,
        slider({
          label: 'Reach',
          min: 0,
          max: 1,
          step: 0.01,
          get: () => this.tolerance,
          set: (v) => (this.tolerance = v),
        }),
        another,
        hint('Click the water, the sky or a face. It becomes a layer of its own. Drag sideways for more or less.'),
      ],
      brush: () => [
        mode,
        slider({ label: 'Size', min: 0.01, max: 0.5, step: 0.005, get: () => this.size, set: (v) => (this.size = v) }),
        another,
        hint('Paint over the part you want to change.'),
      ],
      rectangle: () => [mode, another, hint('Drag across the part you want to change.')],
      ellipse: () => [mode, another, hint('Drag across the part you want to change.')],
      draw: () => [
        choices<'draw' | 'rub'>({
          label: 'What the pen does',
          options: [
            { value: 'draw', label: 'Draw' },
            { value: 'rub', label: 'Rub out' },
          ],
          get: () => (this.rubbing ? 'rub' : 'draw'),
          set: (v) => {
            this.rubbing = v === 'rub';
            this.syncBar();
          },
        }),
        this.characterBox(),
        colour({ label: 'Colour', get: () => this.pen.color, set: (color) => (this.pen = { ...this.pen, color }) }),
        slider({ label: 'Size', min: 1, max: 12, step: 1, get: () => this.penSize, set: (v) => (this.penSize = v) }),
        hint('Alt-click picks up a character and its colour.'),
      ],
      text: () => [hint('Click where the text should go.')],
    };
    this.bar = bars[this.current]();
    this.options.replaceChildren(...this.bar.map((c) => c.el));
  }

  private characterBox(): Control {
    const box = h('input', { type: 'text', class: 'character', 'aria-label': 'Character to draw with', maxLength: 4 });
    box.addEventListener('focus', () => box.select());
    box.addEventListener('input', () => {
      const ch = [...box.value].pop();
      if (ch) this.pen = { ...this.pen, ch };
      box.value = this.pen.ch;
      box.select();
    });
    const sync = (): void => {
      box.value = this.pen.ch;
    };
    sync();
    return { el: h('label', { class: 'field row' }, 'Character', box), sync };
  }

  // ---- Pointer ----

  private down(e: PointerEvent): void {
    if ((e.target as HTMLElement).closest('button, input, select, label, .floating')) return;
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    e.preventDefault();
    this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try {
      this.desk.setPointerCapture(e.pointerId);
    } catch {
      // The pointer is already gone.
    }
    if (this.fingers.size === 2) {
      // Two fingers move and zoom the view, whatever the tool.
      if (this.stroke) this.drop();
      this.pinch = this.gap();
      return;
    }
    if (this.fingers.size > 2) return;
    const spot = this.view.spot(e);
    this.stroke = {
      key: `stroke-${newId()}`,
      scene: store.scene,
      start: spot,
      last: spot,
      startX: e.clientX,
      before: null,
      layerId: null,
      adding: this.taking === e.altKey,
      from: { x: 0, y: 0 },
      reach: this.tolerance,
    };
    if (this.panning(e)) return;
    this.begin(e, this.stroke);
  }

  private move(e: PointerEvent): void {
    const finger = this.fingers.get(e.pointerId);
    if (this.pinch && finger) {
      this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const now = this.gap();
      this.view.pan(now.x - this.pinch.x, now.y - this.pinch.y);
      if (this.pinch.gap > 0) this.view.zoomBy(now.gap / this.pinch.gap, now.x, now.y);
      this.pinch = now;
      return;
    }
    const spot = this.view.spot(e);
    this.showCursor(spot, e);
    const stroke = this.stroke;
    if (!stroke || !finger) {
      // Resting over the artboard shows which area is selected.
      if (this.usesAreas && e.pointerType === 'mouse' && !this.view.showingMask) this.showArea();
      return;
    }
    if (this.panning(e)) {
      this.view.pan(e.clientX - finger.x, e.clientY - finger.y);
      this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      return;
    }
    this.carryOn(e, stroke, spot);
    stroke.last = spot;
  }

  private up(e: PointerEvent): void {
    this.fingers.delete(e.pointerId);
    if (this.pinch) {
      if (this.fingers.size === 0) this.pinch = null;
      return;
    }
    if (!this.stroke) return;
    this.stroke = null;
    store.settle();
    if (this.usesAreas && e.pointerType !== 'mouse') {
      clearTimeout(this.fade);
      this.fade = window.setTimeout(() => this.view.showMask(null), 900);
    }
  }

  /** Gives up on a stroke that turned out to be the start of a pinch. */
  private drop(): void {
    const changed = this.stroke !== null && this.stroke.scene !== store.scene;
    this.stroke = null;
    store.settle();
    if (!changed) return;
    store.drop();
    hush();
  }

  private panning(e: PointerEvent): boolean {
    return this.handHeld || this.current === 'hand' || (e.buttons & 4) !== 0;
  }

  private gap(): { gap: number; x: number; y: number } {
    const [a, b] = [...this.fingers.values()];
    if (!a || !b) return { gap: 0, x: a?.x ?? 0, y: a?.y ?? 0 };
    return { gap: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }

  private showCursor(spot: Spot, e: PointerEvent): void {
    const { cols } = this.preview.stage.grid;
    let size = 0;
    if (this.current === 'brush') size = this.view.brushSize(this.size * 2);
    else if (this.current === 'draw') size = (this.view.board.clientWidth / cols) * Math.max(1.6, this.penSize);
    this.cursor.hidden = size === 0 || e.pointerType === 'touch' || this.handHeld;
    if (this.cursor.hidden) return;
    this.cursor.style.width = this.cursor.style.height = `${size}px`;
    this.cursor.style.left = `${spot.u * 100}%`;
    this.cursor.style.top = `${spot.v * 100}%`;
  }

  // ---- What each tool does ----

  private begin(e: PointerEvent, stroke: Stroke): void {
    const { start } = stroke;
    if (this.current === 'move') this.beginMove(stroke);
    else if (this.current === 'text') this.placeText(start);
    else if (this.current === 'draw') {
      if (e.altKey) this.pickUp(start);
      else this.drawMarks(stroke, start);
    } else if (this.usesAreas) {
      if (!this.beginArea(stroke)) {
        this.stroke = null;
        return;
      }
      this.paintArea(e, stroke, start);
    }
  }

  private carryOn(e: PointerEvent, stroke: Stroke, spot: Spot): void {
    if (this.current === 'move') this.carryOnMove(stroke, spot);
    else if (this.current === 'draw' && !e.altKey) this.drawMarks(stroke, spot);
    else if (this.usesAreas) this.paintArea(e, stroke, spot);
  }

  // Move

  private beginMove(stroke: Stroke): void {
    const layer = store.selected;
    if (layer && typeof layer.settings.x === 'number' && typeof layer.settings.y === 'number') {
      stroke.layerId = layer.id;
      stroke.from = { x: layer.settings.x, y: layer.settings.y };
      return;
    }
    // Start from the shift that's really in use: a wide one is held back by the picture's edge.
    const view = this.view.window;
    stroke.from = { x: view.x + view.w / 2 - 0.5, y: view.y + view.h / 2 - 0.5 };
  }

  private carryOnMove(stroke: Stroke, spot: Spot): void {
    const du = spot.u - stroke.start.u;
    const dv = spot.v - stroke.start.v;
    if (stroke.layerId) {
      const at = (v: number): number => Math.min(1, Math.max(0, v));
      store.set(stroke.layerId, { x: at(stroke.from.x + du), y: at(stroke.from.y + dv) }, stroke.key);
      return;
    }
    if (!store.baseAsset) return;
    const view = this.view.window;
    const roomX = Math.abs(1 - view.w) / 2;
    const roomY = Math.abs(1 - view.h) / 2;
    const inside = (v: number, room: number): number => Math.min(room, Math.max(-room, v));
    const x = inside(stroke.from.x - du * view.w, roomX);
    const y = inside(stroke.from.y - dv * view.h, roomY);
    const { frame } = store.scene;
    if (Math.abs(frame.x - x) < 1e-6 && Math.abs(frame.y - y) < 1e-6) return;
    if (roomX < 1e-6 && roomY < 1e-6) return;
    store.change((s) => ({ ...s, frame: { ...s.frame, x, y } }), stroke.key);
  }

  // Text

  private placeText(spot: Spot): void {
    const inside = (v: number): number => Math.min(1, Math.max(0, v));
    const rows = this.preview.stage.grid.rows;
    store.add('text', { settings: { x: inside(spot.u), y: inside(spot.v), text: 'TEXT', size: Math.max(3, Math.round(rows / 6)) } });
    this.use('move');
    this.editText();
  }

  // Drawing

  private drawMarks(stroke: Stroke, to: Spot): void {
    const { cols, rows } = this.preview.stage.grid;
    if (!stroke.layerId) {
      let layer: LayerFile | undefined = store.selected?.element === 'paint' ? store.selected : undefined;
      layer ??= [...store.scene.layers].reverse().find((l) => l.element === 'paint' && l.visible);
      if (!layer) {
        if (this.rubbing) return;
        store.select(store.scene.layers[store.scene.layers.length - 1]?.id ?? null);
        layer = store.add('paint', { paint: emptyPaint(cols, rows) }, stroke.key);
      } else store.select(layer.id);
      stroke.layerId = layer.id;
    }
    const cells = this.cellsBetween(stroke.last, to);
    const { rubbing, pen } = this;
    store.editLayer(
      stroke.layerId,
      (l) => {
        const paint = resizePaint(l.paint ?? emptyPaint(cols, rows), cols, rows);
        const marks = new Map(paint.marks);
        for (const i of cells) {
          if (rubbing) marks.delete(i);
          else marks.set(i, pen);
        }
        return { ...l, paint: { cols, rows, marks } };
      },
      stroke.key,
    );
  }

  /** Every cell the round pen touches on its way between two places. */
  private cellsBetween(a: Spot, b: Spot): Set<number> {
    const { cols, rows } = this.preview.stage.grid;
    const out = new Set<number>();
    const steps = Math.max(1, Math.abs(b.x - a.x), Math.abs(b.y - a.y));
    // Cells are taller than wide, so the pen covers fewer rows than columns.
    const rx = this.penSize / 2;
    const ry = Math.max(0.5, rx * CELL_ASPECT);
    for (let s = 0; s <= steps; s++) {
      const cx = a.x + ((b.x - a.x) * s) / steps + 0.5;
      const cy = a.y + ((b.y - a.y) * s) / steps + 0.5;
      for (let y = Math.floor(cy - ry); y <= cy + ry; y++) {
        for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
          if (x < 0 || y < 0 || x >= cols || y >= rows) continue;
          if (this.penSize > 1 && Math.hypot((x + 0.5 - cx) / rx, (y + 0.5 - cy) / ry) > 1.05) continue;
          if (this.penSize === 1 && (x !== Math.floor(cx) || y !== Math.floor(cy))) continue;
          out.add(y * cols + x);
        }
      }
    }
    return out;
  }

  private pickUp(spot: Spot): void {
    const { grid } = this.preview.stage;
    const cell = grid.get(spot.x, spot.y);
    if (!cell || cell.char === ' ') return;
    const byte = (v: number): string => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0');
    this.pen = { ch: cell.char, color: `#${byte(cell.color.r)}${byte(cell.color.g)}${byte(cell.color.b)}` };
    this.rubbing = false;
    this.syncBar();
  }

  // Areas

  /** Finds the layer whose mask the stroke changes, or cuts a new area. False when there's nothing to cut from. */
  private beginArea(stroke: Stroke): boolean {
    let layer = store.selected;
    const canHaveArea = layer && (layer.mask || (layer.element !== 'picture' && layer.element !== 'paint' && layer.element !== 'text'));
    if (!canHaveArea) layer = layer?.element === 'picture' ? layer : store.base;
    if (!layer) {
      say('Open a picture first. Then you can pick parts of it.');
      return false;
    }
    if (!canHaveArea) {
      if (!stroke.adding) {
        say('Select an area in the layer list to take something away from it.');
        return false;
      }
      const first = !store.scene.layers.some((l) => l.mask);
      layer = store.addArea(layer, emptyMask(), stroke.key);
      if (first) say('This area is its own layer now. Look, Adjust and Motion change only this part.');
    } else if (!layer.mask) {
      store.editLayer(layer.id, (l) => ({ ...l, mask: emptyMask() }), stroke.key);
    }
    stroke.layerId = layer.id;
    stroke.before = store.scene.layers.find((l) => l.id === stroke.layerId)!.mask!.data;
    return true;
  }

  private paintArea(e: PointerEvent, stroke: Stroke, to: Spot): void {
    const { start, last, adding } = stroke;
    const layer = store.scene.layers.find((l) => l.id === stroke.layerId);
    if (!layer?.mask || !stroke.before) return;
    // Inverted masks store what's hidden, so adding means taking away there.
    const on = adding !== layer.mask.invert;
    let data: Uint8Array;
    if (this.current === 'brush') {
      const image = store.baseAsset?.image;
      const aspect = image?.width ? image.width / image.height : store.scene.board.aspect;
      const shape: Shape = { kind: 'stroke', x0: last.pu, y0: last.pv, x1: to.pu, y1: to.pv, radius: this.size, aspect };
      data = layer.mask.data.slice();
      drawShape(data, shape, on);
    } else if (this.current === 'wand') {
      const image = store.baseAsset?.image;
      if (!image) return;
      // Dragging sideways changes how far the selection reaches.
      this.tolerance = Math.min(1, Math.max(0, stroke.reach + (e.clientX - stroke.startX) / 400));
      const found = selectSimilar(image, start.pu, start.pv, this.tolerance);
      data = stroke.before.slice();
      for (let i = 0; i < data.length; i++) if (found[i]) data[i] = on ? 255 : 0;
    } else {
      let { pu, pv } = to;
      if (e.shiftKey) {
        // Shift keeps the sides equal, as seen on the screen.
        const box = this.view.board;
        const side = Math.max(Math.abs(to.u - start.u) * box.clientWidth, Math.abs(to.v - start.v) * box.clientHeight);
        const view = this.view.window;
        pu = start.pu + (Math.sign(to.u - start.u) * side * view.w) / box.clientWidth;
        pv = start.pv + (Math.sign(to.v - start.v) * side * view.h) / box.clientHeight;
      }
      data = stroke.before.slice();
      const kind = this.current === 'ellipse' ? 'ellipse' : 'rectangle';
      drawShape(data, { kind, x0: start.pu, y0: start.pv, x1: pu, y1: pv }, on);
    }
    store.editLayer(layer.id, (l) => ({ ...l, mask: { ...l.mask!, data } }), stroke.key);
    this.showArea();
  }

  /** Dims everything outside the selected area. */
  showArea(): void {
    const mask: Mask | undefined = store.selected?.mask;
    this.view.showMask(mask && this.usesAreas ? mask : null);
  }
}
