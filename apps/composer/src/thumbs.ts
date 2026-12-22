import { CharGrid, Charset, DEFAULT_RENDER_SETTINGS, GlyphAtlas, Renderer, rowsFor } from '@ascii-scene-studio/engine';
import { buildScene, renderSettings, type SceneFile } from '@ascii-scene-studio/elements';
import { fontFamily, loadFont } from './fonts';
import { lettersIn, sceneEnv } from './preview';

/** Characters across a small picture. Enough to recognise it, few enough to see that it's text. */
const COLS = 46;
const ASPECT = 4 / 3;
const CELL_HEIGHT = 10;

const idle: (fn: () => void) => void =
  'requestIdleCallback' in window ? (fn) => requestIdleCallback(fn, { timeout: 400 }) : (fn) => setTimeout(fn, 30);

/** Draws small versions of the picture, one at a time, while the page has nothing better to do. */
export class Thumbs {
  private readonly canvas = new OffscreenCanvas(1, 1);
  private readonly renderer = new Renderer(this.canvas);
  private readonly atlases = new Map<string, GlyphAtlas>();
  private readonly grid = new CharGrid(COLS, rowsFor(COLS, ASPECT), new Charset());
  private readonly waiting = new Map<HTMLCanvasElement, { scene: () => SceneFile; time: number }>();
  private busy = false;

  /** Asks for a picture of a scene in `target`. A newer request for the same place replaces an older one. */
  ask(target: HTMLCanvasElement, scene: () => SceneFile, time = 0): void {
    this.waiting.set(target, { scene, time });
    if (this.busy) return;
    this.busy = true;
    idle(() => void this.work());
  }

  private async work(): Promise<void> {
    const next = this.waiting.entries().next().value;
    if (!next) {
      this.busy = false;
      return;
    }
    const [target, job] = next;
    this.waiting.delete(target);
    try {
      const scene = job.scene();
      await loadFont(scene.look.font, lettersIn(scene));
      this.draw(target, scene, job.time);
    } catch (e) {
      console.error(e);
    }
    idle(() => void this.work());
  }

  /** Draws right away. The shape is always the same, and pictures are cropped to fill it. */
  draw(target: HTMLCanvasElement, scene: SceneFile, time = 0): void {
    const { look } = scene;
    const small = { ...scene, board: { cols: COLS, aspect: ASPECT } };
    const key = `${look.font}|${look.weight}`;
    let atlas = this.atlases.get(key);
    if (!atlas) {
      atlas = new GlyphAtlas({ cellHeight: CELL_HEIGHT, fontFamily: fontFamily(look.font), weight: look.weight });
      this.atlases.set(key, atlas);
    }
    Object.assign(this.renderer.settings, DEFAULT_RENDER_SETTINGS, renderSettings(look));
    this.renderer.resize(this.grid.cols * atlas.cellWidth, this.grid.rows * atlas.cellHeight);
    this.grid.clear();
    buildScene(small, sceneEnv(small))(this.grid, { time, dt: 1 / 30, frame: Math.round(time * 30), loop: small.loop });
    this.renderer.render(this.grid, atlas);
    target.width = this.canvas.width;
    target.height = this.canvas.height;
    target.getContext('2d')?.drawImage(this.canvas, 0, 0);
  }

  /** Forgets drawn characters, for when more of a font has arrived. */
  refreshFonts(): void {
    this.atlases.clear();
  }
}
