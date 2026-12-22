import { parseScene, sceneToJson, type SceneFile } from '@ascii-scene-studio/elements';
import { decodeSound, type Sound } from './audio';
import { say } from './dom';
import { packScene, unpackScene } from './link';
import { sampleFor } from './samples';
import { loadSamplesOf, readAsset } from './start';
import { store, type Asset } from './state';

// ---- A small key-value store in the browser ----

const open = (): Promise<IDBDatabase> =>
  new Promise((resolve, reject) => {
    const request = indexedDB.open('ascii-studio', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('work');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

let database: Promise<IDBDatabase> | null = null;

/** Runs one transaction. */
async function work<T>(mode: IDBTransactionMode, act: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await (database ??= open());
  return new Promise((resolve, reject) => {
    const tx = db.transaction('work', mode);
    const request = act(tx.objectStore('work'));
    tx.oncomplete = () => resolve(request?.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

interface SavedFile {
  name: string;
  blob: Blob;
  /** Only for sounds. */
  fromVideo?: boolean;
}

/** Files that a scene needs and that don't come with the page. */
async function filesOf(scene: SceneFile): Promise<Map<string, SavedFile>> {
  const out = new Map<string, SavedFile>();
  for (const { asset: id } of scene.layers) {
    const asset = id === undefined ? undefined : store.assets.get(id);
    if (!asset || sampleFor(asset.id) || out.has(asset.id)) continue;
    // A camera can't be saved, but what it saw last can.
    const blob = asset.blob ?? (await asset.source?.still());
    if (blob) out.set(asset.id, { name: `${asset.name}.${asset.kind === 'video' ? 'mp4' : 'png'}`, blob });
  }
  return out;
}

// ---- Autosave ----

const FILE = 'file:';
let timer = 0;
let warned = false;

/** A piece that a link has pushed aside. */
interface Aside {
  /** The scene, as JSON. */
  scene: string;
  sound?: SavedFile;
}

/** Only the newest are kept. */
const MAX_ASIDES = 5;

const asides = async (): Promise<Aside[]> => (await work<Aside[]>('readonly', (s) => s.get('asides'))) ?? [];

const assetIds = (scene: SceneFile): string[] => scene.layers.flatMap((l) => (l.asset === undefined ? [] : [l.asset]));

async function autosave(): Promise<void> {
  const { scene, sound } = store;
  try {
    const files = await filesOf(scene);
    const wanted = new Set([...files.keys(), ...(await asides()).flatMap((a) => assetIds(JSON.parse(a.scene) as SceneFile))]);
    // Asked every time: the studio may be open twice, and each one clears up after itself.
    const keys = new Set(await work<IDBValidKey[]>('readonly', (s) => s.getAllKeys()));
    await work('readwrite', (s) => {
      for (const [id, file] of files) if (!keys.has(FILE + id)) s.put(file, FILE + id);
      for (const key of keys) if (String(key).startsWith(FILE) && !wanted.has(String(key).slice(FILE.length))) s.delete(key);
      if (sound) s.put({ name: sound.name, blob: sound.blob, fromVideo: sound.fromVideo } satisfies SavedFile, 'sound');
      else s.delete('sound');
      s.put(JSON.stringify(sceneToJson(scene)), 'scene');
    });
  } catch (e) {
    console.warn('Autosave failed', e);
    if (!warned) say("This browser can't keep the piece for next time. Save a project file, so it isn't lost.", 'error');
    warned = true;
  }
}

/** Keeps the work in this browser, a moment after each change. */
export function startAutosave(): void {
  let last = { scene: store.scene, sound: store.sound };
  store.onChange(() => {
    if (store.scene === last.scene && store.sound === last.sound) return;
    last = { scene: store.scene, sound: store.sound };
    clearTimeout(timer);
    timer = window.setTimeout(() => void autosave(), 800);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'hidden' || !timer) return;
    clearTimeout(timer);
    void autosave();
  });
}

/** Reads a saved scene, and brings back its files. */
async function load(json: string): Promise<SceneFile> {
  const scene = parseScene(JSON.parse(json));
  for (const id of assetIds(scene)) {
    if (store.assets.has(id)) continue;
    const file = await work<SavedFile>('readonly', (s) => s.get(FILE + id));
    if (file) store.assets.set(id, await readAsset(file.blob, file.name, id));
  }
  await loadSamplesOf(scene);
  return scene;
}

const loadSound = async (file: SavedFile | undefined): Promise<Sound | null> =>
  file ? decodeSound(file.blob, file.name, file.fromVideo).catch(() => null) : null;

/** Brings back the work from last time. False when there is none. */
export async function restore(): Promise<boolean> {
  try {
    const json = await work<string>('readonly', (s) => s.get('scene'));
    const scene = json ? await load(json) : null;
    if (!scene || scene.layers.length === 0) return false;
    store.open(scene, { fresh: true, sound: await loadSound(await work<SavedFile>('readonly', (s) => s.get('sound'))) });
    return true;
  } catch (e) {
    console.warn('Could not restore the last piece', e);
    return false;
  }
}

/** Puts the saved work aside, so that opening a link doesn't overwrite it. */
export async function setAside(): Promise<void> {
  const scene = await work<string>('readonly', (s) => s.get('scene'));
  if (!scene || (JSON.parse(scene) as SceneFile).layers.length === 0) return;
  const sound = await work<SavedFile>('readonly', (s) => s.get('sound'));
  const list: Aside[] = [{ scene, ...(sound ? { sound } : {}) }, ...(await asides())];
  await work('readwrite', (s) => {
    s.put(list.slice(0, MAX_ASIDES), 'asides');
    s.delete('scene');
    s.delete('sound');
  });
}

/** Names of the pieces that were put aside, newest first. */
export const asideNames = async (): Promise<string[]> =>
  (await asides().catch(() => [])).map((a) => (JSON.parse(a.scene) as SceneFile).name);

/** Goes back to a piece that was put aside. */
export async function openAside(index: number): Promise<void> {
  const list = await asides();
  const [aside] = list.splice(index, 1);
  if (!aside) return;
  const scene = await load(aside.scene);
  const sound = await loadSound(aside.sound);
  await work('readwrite', (s) => s.put(list, 'asides'));
  store.open(scene, { sound });
}

// ---- Project files ----

interface ProjectFile {
  format: 'ascii-project';
  version: 1;
  scene: unknown;
  files: Record<string, { name: string; data: string }>;
  sound?: { name: string; data: string; fromVideo: boolean };
}

/** Text can only hold so much. */
const MAX_PROJECT = 180 * 1024 * 1024;

const toDataUrl = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

const fromDataUrl = async (url: unknown): Promise<Blob> => {
  if (typeof url !== 'string' || !url.startsWith('data:')) throw new Error('the project file is damaged');
  return (await fetch(url)).blob();
};

/** Everything in one file: the scene, its pictures and its sound. */
export async function projectFile(): Promise<Blob> {
  const { scene, sound } = store;
  const files = await filesOf(scene);
  const size = [...files.values()].reduce((sum, f) => sum + f.blob.size, sound?.blob.size ?? 0);
  if (size > MAX_PROJECT) throw new Error('its files are larger than 180 MB together');
  const project: ProjectFile = { format: 'ascii-project', version: 1, scene: sceneToJson(scene), files: {} };
  for (const [id, file] of files) project.files[id] = { name: file.name, data: await toDataUrl(file.blob) };
  if (sound) project.sound = { name: sound.name, data: await toDataUrl(sound.blob), fromVideo: sound.fromVideo };
  return new Blob([JSON.stringify(project)], { type: 'application/json' });
}

/** Opens a project file, or a scene file from an earlier version. */
export async function openProject(file: Blob): Promise<void> {
  let json: Partial<ProjectFile> & { format?: string };
  try {
    json = JSON.parse(await file.text());
  } catch {
    throw new Error('it is not a project file');
  }
  if (json?.format !== 'ascii-project') {
    const scene = parseScene(json);
    await loadSamplesOf(scene);
    store.open(scene);
    return;
  }
  if (json.version !== 1) throw new Error('it was made by a newer version of the studio');
  const scene = parseScene(json.scene);
  const assets: Asset[] = [];
  for (const [id, f] of Object.entries(json.files ?? {})) assets.push(await readAsset(await fromDataUrl(f.data), String(f.name), id));
  const sound = json.sound ? await decodeSound(await fromDataUrl(json.sound.data), String(json.sound.name), json.sound.fromVideo) : null;
  for (const asset of assets) store.assets.set(asset.id, asset);
  await loadSamplesOf(scene);
  store.open(scene, { sound });
}

// ---- Links ----

/** Longer addresses get cut off by some chat apps. */
const MAX_LINK = 24_000;

/** A link that holds the whole scene, except pictures from this computer. */
export async function shareLink(): Promise<{ url: string; complete: boolean }> {
  const { scene } = store;
  const complete = scene.layers.every((l) => l.asset === undefined || sampleFor(l.asset));
  const code = await packScene(scene);
  if (code.length > MAX_LINK) throw new Error('it has too many areas or drawn characters for a link. Save a project file instead');
  return { url: `${location.origin}${location.pathname}#${code}`, complete };
}

/** Opens the scene in the page's address, if there is one. */
export async function openLink(): Promise<boolean> {
  try {
    const scene = await unpackScene(location.hash);
    if (!scene) return false;
    await loadSamplesOf(scene);
    await setAside().catch(() => {});
    store.open(scene, { fresh: true });
    // The link has done its work. Without this, a reload would undo every change made since.
    history.replaceState(null, '', location.pathname);
    const empty = scene.layers.some((l) => l.element === 'picture' && !(l.asset !== undefined && store.assets.has(l.asset)));
    if (empty) say('This link holds a look, without its picture. Open a picture of your own to see it.');
    return true;
  } catch (e) {
    console.warn('Could not open the link', e);
    say("This link is damaged, so it can't be opened.", 'error');
    return false;
  }
}
