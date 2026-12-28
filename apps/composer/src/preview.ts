import { Stage, rowsFor, type CharGrid, type Tick } from '@ascii-scene-studio/engine';
import {
  buildScene,
  renderSettings,
  type Element,
  type LayerCache,
  type SceneEnv,
  type SceneFile,
} from '@ascii-scene-studio/elements';
import { levelAt, type Sound } from './audio';
import { fontFamily, glyphsFor, lettererFor, loadFont } from './fonts';
import type { FrameSource } from './sources';
import { store } from './state';

/** Every character a scene uses that its font has to supply. */
export const lettersIn = (scene: SceneFile): string =>
  scene.layers
    .map((l) => `${l.settings.words ?? ''}${l.settings.custom ?? ''}${l.settings.text ?? ''}${[...(l.paint?.marks.values() ?? [])].map((m) => m.ch).join('')}`)
    .join('');

/** What a scene needs from this page. The preview, the thumbnails and every export share it. */
export function sceneEnv(scene: SceneFile, cache?: LayerCache): SceneEnv {
  return {
    assets: store.images,
    glyphs: glyphsFor(scene.look.font, scene.look.weight),
    letterer: lettererFor(scene.look.font),
    ...(cache ? { cache } : {}),
  };
}

/** Shows the scene on the artboard and keeps the time. */
export class Preview {
  readonly stage: Stage;
  private scene: Element = Object.assign(() => {}, { still: true });
  private readonly cache: LayerCache = new Map();
  private shown: SceneFile | null = null;
  private sources: FrameSource[] = [];
  /** The video that sets the pace. Without one, a song does, and otherwise the clock. */
  main: FrameSource | null = null;
  private sound: Sound | null = null;
  private readonly song = new Audio();
  private wanted = true;
  /** Milliseconds one drawing takes, smoothed. */
  private cost = 0;
  private readonly listeners: (() => void)[] = [];

  constructor(canvas: HTMLCanvasElement) {
    const { board, look } = store.scene;
    this.stage = new Stage(canvas, {
      cols: board.cols,
      rows: rowsFor(board.cols, board.aspect),
      fontFamily: fontFamily(look.font),
      weight: look.weight,
    });
    this.song.loop = true;
    this.stage.onDraw((grid, tick) => this.draw(grid, tick));
    this.stage.onStep(() => this.keepPace());
    store.onChange(() => this.update());
  }

  /** Runs when playing starts or stops, or the length changes. */
  onChange(fn: () => void): void {
    this.listeners.push(fn);
  }

  // ---- Time ----

  get playing(): boolean {
    return this.wanted;
  }

  /** True when time makes a difference to the picture. */
  get moves(): boolean {
    return this.scene.still !== true || this.sources.length > 0 || this.sound !== null;
  }

  /** Seconds the timeline covers. Then the picture, its video and the sound start again together. */
  get length(): number {
    const { loop } = store.scene;
    if (this.main) return Math.min(loop, this.main.duration);
    if (this.sound && !this.sound.fromVideo) return this.sound.duration;
    return loop;
  }

  get time(): number {
    if (this.main) return Math.min(this.length, this.main.video.currentTime);
    if (this.sound && !this.sound.fromVideo) return this.song.currentTime;
    return this.stage.clock.time % this.length;
  }

  play(): void {
    this.wanted = true;
    this.sync();
  }

  pause(): void {
    this.wanted = false;
    this.sync();
  }

  toggle(): void {
    if (this.wanted) this.pause();
    else this.play();
  }

  seek(time: number): void {
    const t = Math.min(Math.max(0, time), Math.max(0, this.length - 0.02));
    this.stage.seek(t);
    if (this.sound && !this.sound.fromVideo) this.song.currentTime = Math.min(t, this.sound.duration - 0.05);
    if (this.main) void this.main.seek(t).then(() => this.stage.invalidate());
  }

  private keepPace(): void {
    // A video may be longer than the piece.
    if (this.main && this.main.video.currentTime >= this.length - 0.01 && this.length < this.main.duration - 0.05) {
      this.main.video.currentTime = 0;
    }
    if (this.main && this.sound && !this.sound.fromVideo && !this.song.paused) {
      const at = this.main.video.currentTime % this.sound.duration;
      if (Math.abs(this.song.currentTime - at) > 0.3) this.song.currentTime = at;
    }
  }

  /** Makes every player follow what was asked for. */
  private sync(): void {
    this.stage.clock.paused = !this.wanted;
    this.stage.animated = this.moves;
    const start = (media: HTMLMediaElement): void => {
      if (media.paused) media.play().catch(() => {}); // refused without a click: it starts with the next one
    };
    for (const s of this.sources) {
      if (!s.isFile) continue;
      s.video.muted = !(s === this.main && this.sound?.fromVideo);
      if (this.wanted) start(s.video);
      else s.video.pause();
    }
    const song = this.sound && !this.sound.fromVideo;
    if (song && this.wanted) start(this.song);
    else this.song.pause();
    this.stage.timeSource = this.main || song ? () => this.time : null;
    this.stage.level = this.sound ? () => (this.wanted ? levelAt(this.sound!, this.time) : 0) : null;
    this.stage.invalidate();
    for (const fn of this.listeners) fn();
  }

  // ---- Drawing ----

  private draw(grid: CharGrid, tick: Tick): void {
    const from = performance.now();
    for (const s of this.sources) s.capture();
    this.scene(grid, tick);
    // Leave time for the rest of the page. Heavy scenes are drawn 30, 20 or 15 times a second.
    this.cost += (performance.now() - from - this.cost) * 0.1;
    this.stage.interval = Math.min(4, Math.max(1, Math.ceil(this.cost / 12)));
  }

  /** Brings the artboard up to date with the document. */
  update(force = false): void {
    const { scene, sound } = store;
    if (scene === this.shown && sound === this.sound && !force) return;
    const before = this.shown;
    this.shown = scene;

    const { board, look } = scene;
    if (force || before?.look.font !== look.font || before.look.weight !== look.weight) {
      this.stage.setFont(fontFamily(look.font), look.weight);
    }
    void loadFont(look.font, lettersIn(scene)).then((fresh) => {
      if (fresh) this.update(true);
    });

    Object.assign(this.stage.settings, renderSettings(look));
    this.stage.loop = scene.loop;
    this.scene = buildScene(scene, sceneEnv(scene, this.cache));
    for (const id of this.cache.keys()) if (!scene.layers.some((l) => l.id === id)) this.cache.delete(id);
    this.stage.setGrid(board.cols, rowsFor(board.cols, board.aspect));
    this.usePlayers();
    this.useSound(sound);
    this.sync();
  }

  private usePlayers(): void {
    const used = new Set(store.scene.layers.filter((l) => l.visible).map((l) => l.asset));
    const sources: FrameSource[] = [];
    for (const [id, asset] of store.assets) {
      if (!asset.source) continue;
      if (used.has(id)) {
        sources.push(asset.source);
        void asset.source.wake();
      } else asset.source.rest();
    }
    this.sources = sources;
    const base = store.baseAsset?.source;
    this.main = base?.isFile && sources.includes(base) ? base : null;
  }

  private useSound(sound: Sound | null): void {
    if (sound === this.sound) return;
    this.sound = sound;
    if (this.song.src) URL.revokeObjectURL(this.song.src);
    this.song.removeAttribute('src');
    if (sound && !sound.fromVideo) this.song.src = URL.createObjectURL(sound.blob);
  }
}
