import {
  CharGrid,
  Charset,
  OfflineRenderer,
  even,
  exportGif,
  exportHtml,
  exportMp4,
  gridToAnsi,
  gridToText,
  rowsFor,
  type DrawScene,
  type PictureOptions,
  type Tick,
} from '@ascii-scene-studio/engine';
import { boardAspect, buildScene, renderSettings } from '@ascii-scene-studio/elements';
import { cutSound, levelAt } from './audio';
import { $, choices, download, say, select, toggle, type Control } from './dom';
import { fontFamily, loadFont } from './fonts';
import { lettersIn, sceneEnv, type Preview } from './preview';
import { seekAll } from './sources';
import { store } from './state';

type Format = 'mp4' | 'png' | 'gif' | 'html' | 'txt' | 'ansi';

const FORMATS: { value: Format; label: string; about: string }[] = [
  { value: 'mp4', label: 'Video', about: 'An MP4 for posts, stories and screens.' },
  { value: 'png', label: 'Picture', about: 'A PNG of the moment on the artboard, sharp enough to print.' },
  { value: 'gif', label: 'GIF', about: 'Plays by itself anywhere, also in a README. Best kept small.' },
  { value: 'html', label: 'Web page', about: 'One file. The characters jump away from the cursor and spring back.' },
  { value: 'txt', label: 'Text', about: 'Plain characters, to paste anywhere with a fixed-width font.' },
  { value: 'ansi', label: 'Terminal', about: 'Text with colour codes. Show it with cat.' },
];

const SIZES: Partial<Record<Format, number[]>> = {
  mp4: [1280, 1920, 2560, 3840],
  png: [1920, 2880, 3840, 5760, 7680],
  gif: [480, 640, 800, 1080],
};

const RATES: Partial<Record<Format, number[]>> = { mp4: [24, 30, 60], gif: [10, 12.5, 20, 25] };

const seconds = (s: number): string => `${Math.round(s * 10) / 10} s`;
const fileSize = (bytes: number): string => (bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1e3))} KB` : `${(bytes / 1e6).toFixed(1)} MB`);

/** A name that every computer accepts. */
const fileName = (name: string): string =>
  name
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
    .slice(0, 60) || 'ascii';

/** Turns the piece into files. */
export class Exporter {
  private readonly dialog = $<HTMLDialogElement>('#export');
  private readonly form = $('#export-options');
  private readonly about = $('#export-about');
  private readonly go = $<HTMLButtonElement>('#export-go');
  private readonly copy = $<HTMLButtonElement>('#export-copy');
  private readonly progress = $<HTMLProgressElement>('#export-progress');
  private readonly status = $('#export-status');
  private format: Format = 'png';
  private readonly size: Record<string, number> = { mp4: 1920, png: 3840, gif: 480 };
  private readonly rate: Record<string, number> = { mp4: 30, gif: 10 };
  private length = 0;
  private withSound = true;
  private running: AbortController | null = null;

  constructor(private readonly preview: Preview) {
    this.go.addEventListener('click', () => void this.run());
    this.copy.addEventListener('click', () => void this.copyOut());
    $('#export-close').addEventListener('click', () => this.dismiss());
    this.dialog.addEventListener('cancel', (e) => {
      if (!this.running) return;
      e.preventDefault();
      this.running.abort();
    });
    this.dialog.addEventListener('click', (e) => {
      if (e.target === this.dialog && !this.running) this.dialog.close();
    });
  }

  show(): void {
    if (store.scene.layers.length === 0) {
      say('There is nothing to export yet. Open a picture first.');
      return;
    }
    this.format = this.preview.moves ? 'mp4' : 'png';
    this.length = 0;
    this.build();
    if (!this.dialog.open) this.dialog.showModal();
  }

  private dismiss(): void {
    if (this.running) this.running.abort();
    else this.dialog.close();
  }

  // ---- The dialog ----

  /** Seconds a clip can last, as choices. */
  private lengths(): { label: string; value: number }[] {
    const { loop } = store.scene;
    const whole = this.preview.length;
    if (whole !== loop) {
      // A song or a video sets the length.
      const cuts = [15, 30, 60, 120].filter((s) => s < whole - 1);
      return [...cuts.map((value) => ({ label: `First ${seconds(value)}`, value })), { label: `All of it, ${seconds(whole)}`, value: whole }];
    }
    return [1, 2, 3, 5, 10]
      .filter((n) => n === 1 || n * loop <= 120)
      .map((n) => ({ label: n === 1 ? `One loop, ${seconds(loop)}` : `${n} loops, ${seconds(n * loop)}`, value: n * loop }));
  }

  private build(): void {
    const { format } = this;
    const controls: Control[] = [
      choices<Format>({
        label: 'Kind',
        class: 'kinds',
        options: FORMATS,
        get: () => this.format,
        set: (v) => {
          this.format = v;
          this.build();
        },
      }),
    ];
    this.about.textContent = FORMATS.find((f) => f.value === format)!.about;

    const sizes = SIZES[format];
    if (sizes) {
      const label = (w: number): string => {
        const o = this.pictureOptions(w);
        return `${o.width} × ${o.height}`;
      };
      controls.push(
        select({
          label: 'Size',
          options: sizes.map(label),
          get: () => label(this.size[format]!),
          set: (v) => (this.size[format] = sizes.find((s) => label(s) === v)!),
        }),
      );
    }
    const rates = RATES[format];
    if (rates) {
      const lengths = this.lengths();
      if (!lengths.some((l) => l.value === this.length)) this.length = lengths[0]!.value;
      controls.push(
        select({
          label: 'Length',
          options: lengths.map((l) => l.label),
          get: () => lengths.find((l) => l.value === this.length)!.label,
          set: (v) => (this.length = lengths.find((l) => l.label === v)!.value),
        }),
        select({
          label: 'Frames a second',
          options: rates.map(String),
          get: () => String(this.rate[format]),
          set: (v) => (this.rate[format] = Number(v)),
        }),
      );
    }
    if (format === 'mp4' && store.sound) {
      controls.push(toggle({ label: `Sound: ${store.sound.name}`, get: () => this.withSound, set: (v) => (this.withSound = v) }));
    }
    this.form.replaceChildren(...controls.map((c) => c.el));
    this.copy.hidden = !['png', 'txt', 'ansi'].includes(format);
    this.setBusy(false);
  }

  private setBusy(on: boolean, text = ''): void {
    this.form.inert = on;
    this.go.disabled = on;
    this.copy.disabled = on;
    this.progress.hidden = !on;
    this.progress.removeAttribute('value');
    this.status.textContent = text;
    $('#export-close').textContent = on ? 'Stop' : 'Close';
    this.go.textContent = `Save ${FORMATS.find((f) => f.value === this.format)!.label.toLowerCase()}`;
  }

  // ---- Making files ----

  /** The same grid, font and look as the artboard. `side` is the longer side in pixels. */
  private pictureOptions(side: number): PictureOptions {
    const { board, look } = store.scene;
    const rows = rowsFor(board.cols, board.aspect);
    const aspect = boardAspect(board.cols, rows);
    return {
      cols: board.cols,
      rows,
      width: even(aspect >= 1 ? side : side * aspect),
      height: even(aspect >= 1 ? side / aspect : side),
      fontFamily: fontFamily(look.font),
      weight: look.weight,
      settings: renderSettings(look),
    };
  }

  /** The moment on the artboard. */
  private get tick(): Tick {
    return this.preview.stage.tick;
  }

  /** A drawing of its own, so the preview's memory of past video frames stays out of the file. */
  private drawing(): DrawScene {
    return buildScene(store.scene, sceneEnv(store.scene));
  }

  private grid(): CharGrid {
    const { cols, rows } = this.pictureOptions(100);
    const grid = new CharGrid(cols, rows, new Charset());
    this.drawing()(grid, this.tick);
    return grid;
  }

  private async picture(): Promise<Blob> {
    const renderer = new OfflineRenderer(this.pictureOptions(this.size.png!));
    try {
      renderer.render(this.drawing(), this.tick);
      return await renderer.png();
    } finally {
      renderer.dispose();
    }
  }

  private page(): Promise<Blob> {
    const { look, name } = store.scene;
    const { cols, rows } = this.pictureOptions(100);
    return exportHtml({
      cols,
      rows,
      fontFamily: fontFamily(look.font),
      weight: look.weight,
      draw: this.drawing(),
      tick: this.tick,
      title: name,
      background: look.background,
      glow: look.glow,
    });
  }

  private async clip(format: 'mp4' | 'gif', signal: AbortSignal): Promise<Blob> {
    const { scene, sound } = store;
    const { main, length } = this.preview;
    const used = new Set(scene.layers.filter((l) => l.visible).map((l) => l.asset));
    const sources = [...store.assets.values()].filter((a) => used.has(a.id) && a.source).map((a) => a.source!);
    const options = {
      ...this.pictureOptions(this.size[format]!),
      draw: this.drawing(),
      fps: this.rate[format]!,
      duration: this.length,
      loop: scene.loop,
      realtime: sources.some((s) => !s.isFile),
      beforeFrame: sources.length ? (time: number) => seekAll(sources, main, length, time) : undefined,
      level: sound ? (time: number) => levelAt(sound, time % length) : undefined,
      onProgress: (done: number, total: number) => {
        this.progress.max = total;
        this.progress.value = done;
        this.status.textContent = `Frame ${done} of ${total}`;
      },
      signal,
    };
    if (format === 'gif') return exportGif(options);
    return exportMp4({ ...options, ...(sound && this.withSound ? { sound: cutSound(sound, this.length, length) } : {}) });
  }

  private async run(): Promise<void> {
    const { format } = this;
    const name = `${fileName(store.scene.name)}.${format === 'ansi' ? 'ans' : format}`;
    const wasPlaying = this.preview.playing;
    this.running = new AbortController();
    this.setBusy(true, 'Getting ready');
    // Drawing twice at once is slow, and a video can only be in one place.
    this.preview.stage.stop();
    this.preview.pause();
    try {
      await loadFont(store.scene.look.font, lettersIn(store.scene));
      let blob: Blob;
      if (format === 'png') blob = await this.picture();
      else if (format === 'html') blob = await this.page();
      else if (format === 'txt') blob = new Blob([gridToText(this.grid())], { type: 'text/plain' });
      else if (format === 'ansi') blob = new Blob([gridToAnsi(this.grid())], { type: 'text/plain' });
      else blob = await this.clip(format, this.running.signal);
      download(blob, name);
      this.setBusy(false, `Saved ${name}, ${fileSize(blob.size)}.`);
    } catch (e) {
      const stopped = this.running.signal.aborted;
      this.setBusy(false, stopped ? 'Stopped. Nothing was saved.' : `Couldn't save it. ${e instanceof Error ? e.message : String(e)}`);
      if (!stopped) console.error(e);
    } finally {
      this.running = null;
      this.preview.stage.start();
      if (wasPlaying) this.preview.play();
      else this.preview.stage.invalidate();
    }
  }

  private async copyOut(): Promise<void> {
    try {
      if (this.format === 'png') {
        // The promise goes in directly: some browsers only allow copying right after a click.
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': this.picture() })]);
      } else {
        const grid = this.grid();
        await navigator.clipboard.writeText(this.format === 'txt' ? gridToText(grid) : gridToAnsi(grid));
      }
      this.status.textContent = 'Copied.';
    } catch {
      this.status.textContent = "Couldn't copy. Save it as a file instead.";
    }
  }
}

