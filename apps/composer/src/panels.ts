import {
  LOOKS,
  MOTIONS,
  REVEALS,
  applies,
  applyLook,
  boardLook,
  findLook,
  getElementDef,
  type Board,
  type LayerFile,
  type LookPreset,
  type RevealName,
  type SceneFile,
  type SettingSpec,
} from '@ascii-scene-studio/elements';
import { choices, colour, fixed, h, heading, hint, select, slider, textBox, toggle, type Control } from './dom';
import { FONT_NAMES } from './fonts';
import type { Preview } from './preview';
import { layerName, store, type Asset } from './state';
import type { Thumbs } from './thumbs';

const done = (): void => store.settle();

/** A side panel. Its content is rebuilt when another kind of layer is selected, and otherwise only brought up to date. */
abstract class Panel {
  private controls: Control[] = [];
  private built: string | null = null;

  constructor(protected readonly el: HTMLElement) {
    store.onChange(() => this.refresh());
  }

  /** Changes when the panel needs different controls. */
  protected abstract signature(): string;
  protected abstract build(): Control[];

  refresh(): void {
    if (this.el.hidden) return;
    const now = this.signature();
    if (now !== this.built) {
      const had = this.el.contains(document.activeElement) ? document.activeElement?.closest<HTMLElement>('[data-key]')?.dataset.key : null;
      this.controls = this.build();
      this.el.replaceChildren(...this.controls.map((c) => c.el));
      this.built = now;
      if (had) this.el.querySelector<HTMLElement>(`[data-key="${CSS.escape(had)}"] :is(input, select, textarea, button)`)?.focus();
    }
    for (const c of this.controls) c.sync();
  }

  show(on: boolean): void {
    this.el.hidden = !on;
    if (on) this.refresh();
  }
}

/** Shows a control only while a condition holds. */
const only = (when: () => boolean, control: Control): Control => ({
  el: control.el,
  sync: () => {
    control.el.hidden = !when();
    if (!control.el.hidden) control.sync();
  },
});

/** Makes the right control for a setting of a layer. */
function settingControl(id: string, key: string, spec: SettingSpec): Control {
  const layer = (): LayerFile => store.scene.layers.find((l) => l.id === id)!;
  const get = (): never => layer().settings[key] as never;
  const set = (value: number | string): void => store.setOne(id, key, value);
  let control: Control;
  if (spec.kind === 'number') control = slider({ ...spec, reset: spec.default, get, set, done });
  else if (spec.kind === 'color') control = colour({ label: spec.label, get, set, done });
  else if (spec.kind === 'choice') control = select({ label: spec.label, options: spec.options, get, set: (v) => (set(v), done()) });
  else if (spec.kind === 'toggle') control = toggle({ label: spec.label, get: () => get() === 1, set: (v) => (set(v ? 1 : 0), done()) });
  else control = textBox({ label: spec.label, max: spec.maxLength, long: spec.long, get, set, done });
  control.el.dataset.key = key;
  return only(() => applies(spec, layer().settings), control);
}

// ---- Look ----

const SHAPES: Record<string, number | null> = {
  'Same as the picture': null,
  'Wide 16:9': 16 / 9,
  'Classic 4:3': 4 / 3,
  'Square 1:1': 1,
  'Portrait 4:5': 4 / 5,
  'Story 9:16': 9 / 16,
  'Banner 3:1': 3,
};

/** Width / height of the base picture, if there is one. */
export const pictureAspect = (): number | null => {
  const image = store.baseAsset?.image;
  return image && image.width > 0 ? image.width / image.height : null;
};

/** Another shape with about as many characters as before, so they stay the same size on the screen. */
export function reshape(board: Board, aspect: number): Board {
  const shape = Math.min(5, Math.max(0.2, aspect));
  const cols = Math.round(board.cols * Math.sqrt(shape / board.aspect));
  return { cols: Math.min(320, Math.max(24, cols)), aspect: shape };
}

const near = (a: number, b: number): boolean => Math.abs(a / b - 1) < 0.004;

function shapeName(): string {
  const { aspect } = store.scene.board;
  const own = pictureAspect();
  if (own !== null && near(own, aspect)) return 'Same as the picture';
  return Object.keys(SHAPES).find((name) => SHAPES[name] && near(SHAPES[name]!, aspect)) ?? 'Custom';
}

/** The layer that looks and motions change: the selected picture or area, or else the main picture. */
export const target = (): LayerFile | undefined => (store.selected?.element === 'picture' ? store.selected : store.base);

/** The picture alone, for small previews. */
const alone = (layer: LayerFile, more: Partial<SceneFile>, settings: LayerFile['settings']): SceneFile => {
  const { mask: _mask, ...rest } = layer;
  return {
    ...store.scene,
    reveal: { type: 'None', seconds: 1 },
    ...more,
    layers: [{ ...rest, visible: true, opacity: 1, blend: 'normal', settings }],
  };
};

/** Shows the plain picture, dimmed, until the one made of characters is ready. */
function placeholder(canvas: HTMLCanvasElement, asset: Asset): void {
  const [w, h] = [160, 120];
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const { width, height } = asset.image;
  const scale = Math.max(w / width, h / height);
  ctx.globalAlpha = 0.35;
  ctx.drawImage(asset.original, (w - width * scale) / 2, (h - height * scale) / 2, width * scale, height * scale);
}

export class LookPanel extends Panel {
  private cards: { preset: LookPreset; canvas: HTMLCanvasElement; button: HTMLButtonElement }[] = [];
  /** What the small pictures show now. */
  private pictured = '';
  private asset: Asset | undefined;

  constructor(
    el: HTMLElement,
    private readonly thumbs: Thumbs,
  ) {
    super(el);
  }

  protected signature(): string {
    return target() ? 'picture' : 'none';
  }

  private choose(preset: LookPreset): void {
    const layer = target();
    if (!layer) return;
    // The page behind belongs to the whole piece, so an area only takes the style.
    store.set(layer.id, applyLook(preset, layer.settings), null, layer.mask ? {} : boardLook(preset));
  }

  protected build(): Control[] {
    const page = this.pageControls();
    if (!target()) return [hint('Open a picture to see it in every look.'), ...page];
    this.pictured = '';
    this.cards = LOOKS.map((preset) => {
      const canvas = h('canvas', { width: 4, height: 3 });
      const button = h('button', { type: 'button', class: 'card', onclick: () => this.choose(preset) }, canvas, h('span', {}, preset.name));
      return { preset, canvas, button };
    });
    const sheet: Control = {
      el: h('div', { class: 'sheet', role: 'group', 'aria-label': 'Looks' }, ...this.cards.map((c) => c.button)),
      sync: () => this.syncCards(),
    };
    return [this.whose(), sheet, ...page];
  }

  /** Says which part a look will change, when that's not everything. */
  private whose(): Control {
    const el = h('p', { class: 'hint whose' });
    return only(
      () => target()?.mask !== undefined,
      { el, sync: () => (el.textContent = `Looks change only ${layerName(target()!)}.`) },
    );
  }

  private syncCards(): void {
    const layer = target();
    if (!layer) return;
    const now = findLook(layer.settings, layer.mask ? null : store.scene.look);
    for (const { preset, button } of this.cards) button.setAttribute('aria-pressed', String(preset === now));
    const asset = layer.asset === undefined ? undefined : store.assets.get(layer.asset);
    if (!asset) return;
    // New small pictures only when what's in them has changed.
    const key = JSON.stringify([layer.asset, store.scene.frame, layer.settings.words, layer.settings.invert]);
    if (key === this.pictured) return;
    if (asset !== this.asset || this.pictured === '') for (const { canvas } of this.cards) placeholder(canvas, asset);
    this.asset = asset;
    this.pictured = key;
    for (const { preset, canvas } of this.cards) {
      this.thumbs.ask(canvas, () =>
        alone(layer, { look: boardLook(preset) }, { ...applyLook(preset, layer.settings), motion: 'Still' }),
      );
    }
  }

  private pageControls(): Control[] {
    const look = (key: 'glow' | 'vignette' | 'scanlines', label: string, max: number, reset: number): Control =>
      slider({
        label,
        min: 0,
        max,
        step: 0.01,
        reset,
        get: () => store.scene.look[key],
        set: (v) => store.setLook({ [key]: v }, `look.${key}`),
        done,
      });
    return [
      heading('Page'),
      slider({
        label: 'Characters across',
        min: 24,
        max: 320,
        step: 1,
        reset: 160,
        get: () => store.scene.board.cols,
        set: (cols) => store.change((s) => ({ ...s, board: { ...s.board, cols: Math.round(cols) } }), 'board.cols'),
        done,
      }),
      this.shapeControl(),
      colour({
        label: 'Background',
        get: () => store.scene.look.background,
        set: (background) => store.setLook({ background }, 'look.background'),
        done,
      }),
      select({
        label: 'Font',
        options: FONT_NAMES,
        get: () => store.scene.look.font,
        set: (font) => store.setLook({ font }),
      }),
      look('glow', 'Glow', 3, 0.45),
      look('scanlines', 'Screen lines', 1, 0),
      look('vignette', 'Dark corners', 1, 0),
    ];
  }

  private shapeControl(): Control {
    const control = select({
      label: 'Shape',
      options: [...Object.keys(SHAPES), 'Custom'],
      get: shapeName,
      set: (name) => {
        const aspect = SHAPES[name] ?? pictureAspect();
        if (aspect) store.change((s) => ({ ...s, board: reshape(s.board, aspect) }));
      },
    });
    const [first, last] = ['Same as the picture', 'Custom'].map((name) => [...control.el.querySelectorAll('option')].find((o) => o.value === name)!);
    return {
      el: control.el,
      sync: () => {
        first!.hidden = pictureAspect() === null;
        control.sync();
        last!.hidden = shapeName() !== 'Custom';
      },
    };
  }
}

// ---- Adjust ----

export class AdjustPanel extends Panel {
  protected signature(): string {
    const l = store.selected;
    return l ? `${l.id}|${l.mask !== undefined}` : 'none';
  }

  /** Puts the cursor in the layer's text. */
  focusText(): void {
    this.refresh();
    const box = this.el.querySelector<HTMLTextAreaElement>('[data-key="text"] textarea');
    box?.focus();
    box?.select();
  }

  protected build(): Control[] {
    const layer = store.selected;
    if (!layer) return [hint('Select a layer to change its settings.')];
    const { id } = layer;
    const out: Control[] = [];
    const live = (): LayerFile => store.scene.layers.find((l) => l.id === id)!;

    let under: string | undefined;
    for (const [key, spec] of Object.entries(getElementDef(layer.element).settings)) {
      if (spec.group === 'Motion') continue; // these have their own panel
      if (spec.group && spec.group !== under) out.push(heading(spec.group));
      under = spec.group;
      out.push(settingControl(id, key, spec));
    }
    if (layer.element === 'paint') out.push(hint('Pick the pencil on the left, and draw on the picture.'));

    if (layer.mask) {
      out.push(
        heading('Area'),
        slider({
          label: 'Soft edge',
          min: 0,
          max: 1,
          step: 0.01,
          reset: 0.08,
          get: () => live().mask?.feather ?? 0,
          set: (feather) => store.editLayer(id, (l) => ({ ...l, mask: { ...l.mask!, feather } }), `${id}.feather`),
          done,
        }),
        toggle({
          label: 'Everything except this',
          get: () => live().mask?.invert ?? false,
          set: (invert) => store.editLayer(id, (l) => ({ ...l, mask: { ...l.mask!, invert } })),
        }),
        fixed(
          h(
            'button',
            { type: 'button', class: 'plain', onclick: () => store.editLayer(id, ({ mask: _mask, ...l }) => l) },
            'Show the layer everywhere',
          ),
        ),
      );
    }

    out.push(
      heading('Layer'),
      slider({
        label: 'Opacity',
        min: 0,
        max: 1,
        step: 0.01,
        reset: 1,
        get: () => live().opacity,
        set: (opacity) => store.editLayer(id, (l) => ({ ...l, opacity }), `${id}.opacity`),
        done,
      }),
      choices<'normal' | 'add'>({
        label: 'Mixing',
        options: [
          { value: 'normal', label: 'Cover' },
          { value: 'add', label: 'Add light' },
        ],
        get: () => live().blend,
        set: (blend) => store.editLayer(id, (l) => ({ ...l, blend })),
      }),
    );
    return out;
  }
}

// ---- Motion ----

export class MotionPanel extends Panel {
  private cards: { name: string; canvas: HTMLCanvasElement; button: HTMLButtonElement }[] = [];
  private pictured = '';
  private asset: Asset | undefined;
  private playing = 0;

  constructor(
    el: HTMLElement,
    private readonly thumbs: Thumbs,
    private readonly preview: Preview,
    private readonly sound: { add: () => void; useVideo: () => void },
  ) {
    super(el);
  }

  protected signature(): string {
    const video = store.baseAsset?.kind === 'video';
    return `${target()?.id ?? 'none'}|${video}|${store.sound?.name ?? ''}`;
  }

  protected build(): Control[] {
    const layer = target();
    return [...(layer ? this.motionControls(layer.id) : []), ...this.pieceControls(), ...this.soundControls()];
  }

  private motionControls(id: string): Control[] {
    const live = (): LayerFile | undefined => store.scene.layers.find((l) => l.id === id);
    this.pictured = '';
    this.cards = MOTIONS.map((name) => {
      const canvas = h('canvas', { width: 4, height: 3 });
      const button = h(
        'button',
        {
          type: 'button',
          class: 'card',
          onclick: () => store.set(id, { motion: name }),
          onpointerenter: () => this.playCard(name, canvas),
          onpointerleave: () => cancelAnimationFrame(this.playing),
        },
        canvas,
        h('span', {}, name),
      );
      return { name, canvas, button };
    });
    const specs = Object.entries(getElementDef('picture').settings).filter(([key, spec]) => spec.group === 'Motion' && key !== 'motion');
    const whose = h('p', { class: 'hint whose' });
    return [
      only(() => live()?.mask !== undefined, { el: whose, sync: () => (whose.textContent = `Motion changes only ${layerName(live()!)}.`) }),
      {
        el: h('div', { class: 'sheet small', role: 'group', 'aria-label': 'Motions' }, ...this.cards.map((c) => c.button)),
        sync: () => {
          const now = live();
          if (!now) return;
          for (const c of this.cards) c.button.setAttribute('aria-pressed', String(now.settings.motion === c.name));
          const asset = store.assets.get(now.asset ?? '');
          if (!asset) return;
          const key = JSON.stringify([now.asset, store.scene.frame, store.scene.look, { ...now.settings, motion: '' }]);
          if (key === this.pictured) return;
          if (asset !== this.asset || this.pictured === '') for (const c of this.cards) placeholder(c.canvas, asset);
          this.asset = asset;
          this.pictured = key;
          for (const c of this.cards) void this.thumbs.ask(c.canvas, () => this.example(c.name), 1);
        },
      },
      ...specs.map(([key, spec]) => {
        const control = settingControl(id, key, spec);
        return key === 'steady' ? only(() => store.assets.get(live()?.asset ?? '')?.source !== undefined, control) : control;
      }),
    ];
  }

  /** The picture with a motion, in a loop of three seconds. */
  private example(motion: string): SceneFile {
    const layer = target()!;
    return alone(layer, { loop: 3 }, { ...layer.settings, motion, amount: 0.8 });
  }

  private playCard(name: string, canvas: HTMLCanvasElement): void {
    cancelAnimationFrame(this.playing);
    if (name === 'Still' || !target()) return;
    const scene = this.example(name);
    const start = performance.now();
    let last = -1;
    const step = (now: number): void => {
      this.playing = requestAnimationFrame(step);
      const frame = Math.floor(((now - start) / 1000) * 15);
      if (frame === last) return;
      last = frame;
      this.thumbs.draw(canvas, scene, (frame / 15) % 3);
    };
    this.playing = requestAnimationFrame(step);
  }

  private pieceControls(): Control[] {
    const reveal = (): SceneFile['reveal'] => store.scene.reveal;
    return [
      heading('Whole piece'),
      slider({
        label: 'Loop',
        min: 1,
        max: 30,
        step: 0.5,
        reset: 6,
        unit: ' s',
        get: () => store.scene.loop,
        set: (loop) => store.change((s) => ({ ...s, loop }), 'loop'),
        done,
      }),
      select({
        label: 'Comes in',
        options: REVEALS.map((r) => (r === 'None' ? 'Already there' : r)),
        get: () => (reveal().type === 'None' ? 'Already there' : reveal().type),
        set: (v) => {
          const type = (v === 'Already there' ? 'None' : v) as RevealName;
          store.change((s) => ({ ...s, reveal: { ...s.reveal, type } }));
          if (type === 'None') return;
          this.preview.seek(0);
          this.preview.play();
        },
      }),
      only(
        () => reveal().type !== 'None',
        slider({
          label: 'Takes',
          min: 0.2,
          max: 10,
          step: 0.1,
          reset: 2,
          unit: ' s',
          get: () => reveal().seconds,
          set: (seconds) => store.change((s) => ({ ...s, reveal: { ...s.reveal, seconds } }), 'reveal.seconds'),
          done,
        }),
      ),
    ];
  }

  private soundControls(): Control[] {
    const { sound } = store;
    const video = store.baseAsset?.kind === 'video';
    if (!sound) {
      return [
        heading('Sound'),
        fixed(
          h(
            'div',
            { class: 'buttons' },
            h('button', { type: 'button', onclick: this.sound.add }, 'Add a song'),
            video && h('button', { type: 'button', onclick: this.sound.useVideo }, "Use the video's sound"),
          ),
        ),
        hint('The picture glows and swells with the music, and the video you export has the sound in it.'),
      ];
    }
    return [
      heading('Sound'),
      fixed(
        h(
          'div',
          { class: 'field row' },
          h('span', { class: 'name', title: sound.name }, sound.name),
          h('button', { type: 'button', class: 'plain', onclick: () => store.setSound(null) }, 'Remove'),
        ),
      ),
      slider({
        label: 'Moves with it',
        min: 0,
        max: 1,
        step: 0.01,
        reset: 0.6,
        get: () => store.scene.pulse,
        set: (pulse) => store.change((s) => ({ ...s, pulse }), 'pulse'),
        done,
      }),
    ];
  }
}
