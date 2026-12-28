import { blankScene, newLayer, parseScene, type SceneFile, type Settings } from '@ascii-scene-studio/elements';
import { decodeSound } from './audio';
import { $, h, hush, say } from './dom';
import { reshape } from './panels';
import { sampleFor, sampleId, sampleUrl, SAMPLES, SCENES, type Sample } from './samples';
import { decodeStill, FrameSource } from './sources';
import { newId, store, type Asset } from './state';

const because = (e: unknown): string => (e instanceof Error ? e.message : String(e));

// ---- Reading files ----

const isVideo = (f: Blob, name: string): boolean => f.type.startsWith('video/') || /\.(mp4|m4v|mov|webm|ogv)$/i.test(name);
const isSound = (f: Blob, name: string): boolean => f.type.startsWith('audio/') || /\.(mp3|m4a|wav|ogg|oga|flac|aac)$/i.test(name);
const bare = (name: string): string => name.replace(/\.[^.]+$/, '').slice(0, 60) || 'Picture';

/** Reads a picture or video, ready to use. */
export async function readAsset(blob: Blob, name: string, id = newId()): Promise<Asset> {
  if (isVideo(blob, name)) {
    const source = await FrameSource.fromFile(blob);
    return { id, name: bare(name), kind: 'video', image: source.image, blob, source, original: source.video };
  }
  try {
    const { image, original } = await decodeStill(blob);
    return { id, name: bare(name), kind: 'image', image, blob, original };
  } catch {
    throw new Error("this browser can't read that file. Try a JPG, PNG or MP4");
  }
}

/** Loads one of the pictures that come with the page. */
export async function loadSample(sample: Sample): Promise<Asset> {
  const id = sampleId(sample);
  const known = store.assets.get(id);
  if (known) return known;
  const response = await fetch(sampleUrl(sample));
  if (!response.ok) throw new Error('the picture could not be loaded');
  const { image, original } = await decodeStill(await response.blob());
  const asset: Asset = { id, name: sample.name, kind: 'image', image, original };
  store.assets.set(id, asset);
  return asset;
}

/** Loads the samples that a scene uses. */
export const loadSamplesOf = (scene: SceneFile): Promise<unknown> =>
  Promise.all(
    scene.layers.map((l) => {
      const sample = l.asset === undefined ? undefined : sampleFor(l.asset);
      return sample ? loadSample(sample) : undefined;
    }),
  );

// ---- Starting a piece ----

/** Puts a new picture on the artboard. It takes over the look in use, and starts out still. */
export function startWith(asset: Asset, more: { settings?: Settings; loop?: number; fresh?: boolean } = {}): void {
  store.assets.set(asset.id, asset);
  const { scene, base } = store;
  const { width, height } = asset.image;
  const aspect = width / height;

  const missing = scene.layers.filter((l) => l.element === 'picture' && !(l.asset !== undefined && store.assets.has(l.asset)));
  if (missing.length > 0) {
    // A shared look, waiting for a picture to fill it.
    store.change((s) => ({
      ...s,
      board: reshape(s.board, aspect),
      layers: s.layers.map((l) => (missing.includes(l) ? { ...l, asset: asset.id } : l)),
    }));
    return;
  }

  const layer = newLayer('picture', newId(), {
    asset: asset.id,
    settings: { ...base?.settings, motion: 'Still', ...more.settings },
  });
  const length = asset.source?.isFile ? Math.min(600, Math.max(1, asset.source.duration)) : undefined;
  const piece: SceneFile = {
    ...blankScene(asset.name),
    board: reshape(scene.board, aspect),
    look: scene.look,
    pulse: scene.pulse,
    loop: length ?? more.loop ?? (scene.loop <= 30 ? scene.loop : 6),
    layers: [layer],
  };
  store.open(piece, { fresh: more.fresh });
}

/** Adds a picture as a layer in front of the selected one. */
function addPicture(asset: Asset): void {
  store.assets.set(asset.id, asset);
  store.add('picture', { asset: asset.id, settings: { ...store.base?.settings, motion: 'Still' } });
}

export interface FileActions {
  openProject: (file: File) => Promise<void>;
  /** Names of the pieces that links have pushed aside, and a way back to each. */
  asideNames: () => Promise<string[]>;
  openAside: (index: number) => Promise<void>;
}

export class Start {
  private readonly dialog = $<HTMLDialogElement>('#start');
  private readonly picker = $<HTMLInputElement>('#file');
  private adding = false;

  constructor(private readonly actions: FileActions) {
    this.picker.addEventListener('change', () => {
      const files = [...(this.picker.files ?? [])];
      this.picker.value = '';
      void this.openFiles(files, this.adding);
    });

    $('#start-file').addEventListener('click', () => this.pick());
    $('#start-camera').addEventListener('click', () => void this.openCamera());
    $('#start-close').addEventListener('click', () => this.dialog.close());
    $('#start-blank').addEventListener('click', () => {
      store.open(blankScene());
      this.dialog.close();
    });
    this.dialog.addEventListener('click', (e) => {
      if (e.target === this.dialog) this.dialog.close();
    });

    $('#samples').replaceChildren(
      ...SAMPLES.map((s) =>
        h(
          'button',
          { type: 'button', class: 'sample', title: `${s.name}, ${s.by}`, onclick: () => void this.openSample(s) },
          h('img', { src: sampleUrl(s), alt: '', loading: 'lazy' }),
          h('span', {}, s.name),
        ),
      ),
    );
    $('#scenes').replaceChildren(
      ...Object.keys(SCENES).map((name) =>
        h(
          'button',
          {
            type: 'button',
            onclick: () => {
              store.open(parseScene(SCENES[name]));
              this.dialog.close();
            },
          },
          name,
        ),
      ),
    );
    this.watchDrops();
  }

  show(): void {
    if (this.dialog.open) return;
    this.dialog.showModal();
    const back = $('#start-aside');
    back.replaceChildren();
    const open = async (index: number): Promise<void> => {
      try {
        await this.actions.openAside(index);
        this.dialog.close();
      } catch (e) {
        say(`Couldn't open it: ${because(e)}.`, 'error');
      }
    };
    void this.actions.asideNames().then((names) => {
      const way = (name: string, i: number): HTMLElement =>
        h('button', { type: 'button', onclick: () => void open(i) }, `Go back to your piece “${name}”`);
      back.replaceChildren(...names.map(way));
    });
  }

  /** Asks for a file. */
  pick(adding = false, accept = 'image/*,video/*,audio/*,.json'): void {
    this.adding = adding;
    this.picker.accept = accept;
    this.picker.click();
  }

  /** Opens a picture that comes with the page. `first` when the page has just loaded. */
  async openSample(sample: Sample, first = false): Promise<void> {
    try {
      startWith(await loadSample(sample), { settings: sample.settings, loop: sample.loop, fresh: first });
      this.dialog.close();
      if (!first) say(`${sample.name}, ${sample.by}`);
    } catch (e) {
      say(`Couldn't open ${sample.name}: ${because(e)}.`, 'error');
    }
  }

  async openCamera(): Promise<void> {
    try {
      const source = await FrameSource.fromCamera();
      startWith({ id: newId(), name: 'Camera', kind: 'camera', image: source.image, source, original: source.video });
      this.dialog.close();
    } catch {
      say("Couldn't use the camera. Allow it for this page in the browser, and check that it isn't in use.", 'error');
    }
  }

  async openFiles(files: File[], adding = false): Promise<void> {
    const file = files[0];
    if (!file) return;
    const wait = setTimeout(() => say(`Opening ${file.name}`), 400);
    try {
      if (/\.json$/i.test(file.name) || file.type === 'application/json') await this.actions.openProject(file);
      else if (isSound(file, file.name)) store.setSound(await decodeSound(file, bare(file.name)));
      else if (adding) addPicture(await readAsset(file, file.name));
      else startWith(await readAsset(file, file.name));
      this.dialog.close();
      hush();
    } catch (e) {
      say(`Couldn't open ${file.name}: ${because(e)}.`, 'error');
    } finally {
      clearTimeout(wait);
    }
  }

  private watchDrops(): void {
    const cover = $('#drop');
    let depth = 0;
    const has = (e: DragEvent): boolean => e.dataTransfer?.types.includes('Files') ?? false;
    window.addEventListener('dragenter', (e) => {
      if (!has(e)) return;
      depth++;
      cover.hidden = false;
    });
    window.addEventListener('dragleave', () => {
      depth = Math.max(0, depth - 1);
      if (depth === 0) cover.hidden = true;
    });
    window.addEventListener('dragover', (e) => {
      if (has(e)) e.preventDefault();
    });
    window.addEventListener('drop', (e) => {
      depth = 0;
      cover.hidden = true;
      if (!has(e)) return;
      e.preventDefault();
      void this.openFiles([...(e.dataTransfer?.files ?? [])]);
    });
    window.addEventListener('paste', (e) => {
      const files = [...(e.clipboardData?.files ?? [])];
      if (files.length === 0) return;
      e.preventDefault();
      void this.openFiles(files);
    });
  }
}

