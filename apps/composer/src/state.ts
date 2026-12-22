import {
  blankScene,
  getElementDef,
  newLayer,
  type ImageLike,
  type LayerFile,
  type Look,
  type Mask,
  type SceneFile,
  type SettingValue,
  type Settings,
} from '@ascii-scene-studio/elements';
import { History } from './history';
import type { Sound } from './audio';
import type { FrameSource } from './sources';

/** A picture, video or camera in use. Layers point at it by id. */
export interface Asset {
  id: string;
  name: string;
  kind: 'image' | 'video' | 'camera';
  image: ImageLike;
  /** The original file, for saving. Cameras and samples have none. */
  blob?: Blob;
  /** For video and camera: where frames come from. */
  source?: FrameSource;
  /** Something the browser can draw at full quality, for comparing. */
  original: CanvasImageSource;
}

/** Everything that undo brings back. */
interface Work {
  scene: SceneFile;
  selected: string | null;
}

export const newId = (): string => Math.random().toString(36).slice(2, 9);

/** Motion is set for each part on its own, so a face can hold still while the sky moves. */
const OWN_KEYS = new Set(['motion', 'amount', 'cycles', 'angle', 'lines']);

/** The document being edited. Every change goes through here. */
export class Store {
  private readonly history = new History<Work>({ scene: blankScene(), selected: null });
  private readonly listeners: (() => void)[] = [];

  /** Loaded pictures by id. They stay for the session, so undo can bring any of them back. */
  readonly assets = new Map<string, Asset>();
  /** A song, or the video's own sound. Undo leaves it alone. */
  sound: Sound | null = null;

  get scene(): SceneFile {
    return this.history.present.scene;
  }

  get selected(): LayerFile | undefined {
    const { scene, selected } = this.history.present;
    return scene.layers.find((l) => l.id === selected);
  }

  get canUndo(): boolean {
    return this.history.canUndo;
  }

  get canRedo(): boolean {
    return this.history.canRedo;
  }

  get images(): Record<string, ImageLike> {
    return Object.fromEntries([...this.assets].map(([id, a]) => [id, a.image]));
  }

  /** The picture behind everything, if there is one: the backmost layer that shows all of its picture. */
  get base(): LayerFile | undefined {
    const pictures = this.scene.layers.filter((l) => l.element === 'picture');
    return pictures.find((l) => !l.mask) ?? pictures[0];
  }

  /** The file behind the base picture. */
  get baseAsset(): Asset | undefined {
    const id = this.base?.asset;
    return id === undefined ? undefined : this.assets.get(id);
  }

  onChange(fn: () => void): void {
    this.listeners.push(fn);
  }

  notify(): void {
    for (const fn of this.listeners) fn();
  }

  /** Makes a change that can be undone. Changes in a row with the same `key` become one step. */
  change(edit: (scene: SceneFile) => SceneFile, key: string | null = null, select?: string | null): void {
    const { scene, selected } = this.history.present;
    this.history.push({ scene: edit(scene), selected: select === undefined ? selected : select }, key);
    this.notify();
  }

  /** Ends a run of merged changes. */
  settle(): void {
    this.history.settle();
  }

  select(id: string | null): void {
    if (this.history.present.selected === id) return;
    this.history.replace({ ...this.history.present, selected: id });
    this.history.settle();
    this.notify();
  }

  undo(): void {
    if (this.history.undo()) this.notify();
  }

  redo(): void {
    if (this.history.redo()) this.notify();
  }

  /** Takes back a change that wasn't meant. Redo doesn't bring it back. */
  drop(): void {
    this.history.drop();
    this.notify();
  }

  /**
   * Opens another scene. Undo brings the old one back, unless it's a fresh
   * start. A song plays on, unless the scene comes with its own sound.
   */
  open(scene: SceneFile, options: { fresh?: boolean; sound?: Sound | null } = {}): void {
    const front = scene.layers.find((l) => l.element === 'picture' && !l.mask) ?? scene.layers[scene.layers.length - 1];
    const work = { scene, selected: front?.id ?? null };
    if (options.fresh) this.history.reset(work);
    else this.history.push(work);
    if (options.sound !== undefined) this.sound = options.sound;
    else if (this.sound?.fromVideo) this.sound = null; // it belongs to the video that was there
    this.notify();
  }

  setSound(sound: Sound | null): void {
    this.sound = sound;
    this.notify();
  }

  // ---- Common edits ----

  editLayer(id: string, edit: (layer: LayerFile) => LayerFile, key: string | null = null): void {
    this.change((s) => ({ ...s, layers: s.layers.map((l) => (l.id === id ? edit(l) : l)) }), key);
  }

  /**
   * Changes settings of a layer. Areas cut from a picture follow it, setting
   * by setting, until they are given a value of their own.
   */
  set(id: string, settings: Settings, key: string | null = null, look: Partial<Look> = {}): void {
    this.change((s) => {
      const from = s.layers.find((l) => l.id === id);
      if (!from) return s;
      const layers = s.layers.map((l) => {
        if (l.id === id) return { ...l, settings: { ...l.settings, ...settings } };
        if (from.mask || !isAreaOf(l, from)) return l;
        const shared = Object.entries(settings).filter(([k]) => !OWN_KEYS.has(k) && l.settings[k] === from.settings[k]);
        return shared.length ? { ...l, settings: { ...l.settings, ...Object.fromEntries(shared) } } : l;
      });
      return { ...s, layers, look: { ...s.look, ...look } };
    }, key);
  }

  setOne(id: string, name: string, value: SettingValue): void {
    this.set(id, { [name]: value }, `${id}.${name}`);
  }

  setLook(look: Partial<Look>, key: string | null = null): void {
    this.change((s) => ({ ...s, look: { ...s.look, ...look } }), key);
  }

  /** Adds a layer in front of the selected one, or in front of everything. */
  add(element: string, more: Partial<LayerFile> = {}, key: string | null = null): LayerFile {
    const layer = newLayer(element, newId(), more);
    this.change(
      (s) => {
        const at = s.layers.findIndex((l) => l.id === this.history.present.selected);
        const layers = [...s.layers];
        layers.splice(at < 0 ? layers.length : at + 1, 0, layer);
        return { ...s, layers };
      },
      key,
      layer.id,
    );
    return layer;
  }

  /** Cuts a part of a picture into a layer of its own. It starts out looking the same. */
  addArea(from: LayerFile, mask: Mask, key: string | null = null): LayerFile {
    const taken = this.scene.layers.filter((l) => isAreaOf(l, from));
    let n = taken.length + 1;
    while (this.scene.layers.some((l) => l.name === `Area ${n}`)) n++;
    const { name: _name, mask: _mask, ...copy } = from;
    const area: LayerFile = { ...copy, id: newId(), name: `Area ${n}`, mask };
    this.change(
      (s) => {
        const layers = [...s.layers];
        const last = Math.max(...layers.map((l, i) => (l.id === from.id || isAreaOf(l, from) ? i : -1)));
        layers.splice(last + 1, 0, area);
        return { ...s, layers };
      },
      key,
      area.id,
    );
    return area;
  }

  remove(id: string): void {
    const at = this.scene.layers.findIndex((l) => l.id === id);
    if (at < 0) return;
    const left = this.scene.layers.filter((l) => l.id !== id);
    const next = this.history.present.selected === id ? (left[Math.max(0, at - 1)]?.id ?? null) : undefined;
    this.change((s) => ({ ...s, layers: left }), null, next);
  }

  duplicate(id: string): void {
    const from = this.scene.layers.find((l) => l.id === id);
    if (!from) return;
    const copy = { ...from, id: newId(), name: `${layerName(from)} copy`.slice(0, 60) };
    this.change(
      (s) => {
        const layers = [...s.layers];
        layers.splice(layers.findIndex((l) => l.id === id) + 1, 0, copy);
        return { ...s, layers };
      },
      null,
      copy.id,
    );
  }

  /** Moves a layer to a place in the list, counted from the back. */
  move(id: string, to: number): void {
    this.change((s) => {
      const layer = s.layers.find((l) => l.id === id);
      if (!layer) return s;
      const layers = s.layers.filter((l) => l.id !== id);
      layers.splice(Math.max(0, Math.min(layers.length, to)), 0, layer);
      return { ...s, layers };
    });
  }
}

const isAreaOf = (l: LayerFile, from: LayerFile): boolean =>
  l.id !== from.id && l.element === 'picture' && l.mask !== undefined && l.asset === from.asset;

export const store = new Store();

export function layerName(layer: LayerFile): string {
  if (layer.name) return layer.name;
  if (layer.element === 'text') return String(layer.settings.text).split('\n')[0]!.slice(0, 24) || 'Text';
  if (layer.element === 'picture') {
    if (layer.mask) return 'Area';
    return (layer.asset !== undefined && store.assets.get(layer.asset)?.name) || 'Picture';
  }
  return getElementDef(layer.element).name;
}
