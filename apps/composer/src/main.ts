import {
  RAMPS,
  Stage,
  exportGif,
  exportMp4,
  OfflineRenderer,
  type DrawScene,
} from '@ascii-scene-studio/engine';
import { FrameSource } from './sources';
import { THEMES, applyTheme } from './themes';
import { CHARSETS, hexToGround, remapByBrightness } from './charsets';
import {
  buildScene,
  getElementDef,
  listElementDefs,
  parseScene,
  resolveSettings,
  suggestLayers,
  type ImageLike,
  type LayerFile,
  type SceneFile,
  type SettingSpec,
} from '@ascii-scene-studio/elements';
import winterNightJson from '../../../scenes/winter-night.json';
import starryNightJson from '../../../scenes/starry-night.json';
import auroraJson from '../../../scenes/aurora.json';
import rainJson from '../../../scenes/rain.json';
import firefliesJson from '../../../scenes/fireflies.json';
import plasmaJson from '../../../scenes/plasma.json';
import tunnelJson from '../../../scenes/tunnel.json';
import matrixJson from '../../../scenes/matrix.json';
import embersJson from '../../../scenes/embers.json';
import oceanJson from '../../../scenes/ocean.json';

const PRESETS: Record<string, unknown> = {
  'Winter night': winterNightJson,
  'Starry night': starryNightJson,
  Aurora: auroraJson,
  Rain: rainJson,
  Fireflies: firefliesJson,
  Plasma: plasmaJson,
  Tunnel: tunnelJson,
  Matrix: matrixJson,
  Embers: embersJson,
  Ocean: oceanJson,
};

const $ = <T extends HTMLElement>(sel: string): T => {
  const el = document.querySelector<T>(sel);
  if (!el) throw new Error(`Page is missing ${sel}`);
  return el;
};

const canvas = $<HTMLCanvasElement>('#stage');
const hud = $<HTMLElement>('#hud');
const helpBox = $<HTMLElement>('#help');
const errorBox = $<HTMLElement>('#error');
const status = $<HTMLElement>('#export-status');

const stage = new Stage(canvas, {
  cellSize: 12, // finer than v1: less chunky
  fps: 60,
  preloadChars: RAMPS.standard + RAMPS.detailed + '@%•·',
  render: { glow: 1.6, glowTightness: 0.5, vignette: 0.35, background: { r: 0.008, g: 0.014, b: 0.01 } },
});

// Share links: the scene is JSON, encoded as URL-safe base64 in the hash.
const toB64 = (text: string): string =>
  btoa(String.fromCharCode(...new TextEncoder().encode(text)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

const fromB64 = (b64: string): string => {
  const bin = atob(b64.replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
};

function sceneFromHash(): SceneFile | null {
  const match = /scene=([^&]+)/.exec(location.hash);
  if (!match?.[1]) return null;
  try {
    return parseScene(JSON.parse(fromB64(match[1])));
  } catch (error) {
    status.textContent = `Could not read the share link: ${(error as Error).message}`;
    return null;
  }
}

// The scene is the only state. Everything else is rebuilt from it.
// ?preset=Rain opens a preset directly (used by the gallery).
const presetParam = new URLSearchParams(location.search).get('preset');
// Matching ignores case, so ?preset=rain and ?preset=Rain both work.
const startPreset =
  Object.keys(PRESETS).find((name) => name.toLowerCase() === presetParam?.toLowerCase()) ?? 'Winter night';
let scene: SceneFile = sceneFromHash() ?? parseScene(PRESETS[startPreset]);
// Pictures the person loads. They live only in this browser, never in the scene or the share link.
const assets: Record<string, ImageLike> = {};
let draw: DrawScene = buildScene(scene, assets);
let selected = 0;

// ---- Song ---------------------------------------------------------------

const songInput = $<HTMLInputElement>('#song');
const player = $<HTMLAudioElement>('#player');
let audioCtx: AudioContext | null = null;
let analyser: AnalyserNode | null = null;
let smoothLevel = 0;
const samples = new Float32Array(1024);

function connectSong(): void {
  if (audioCtx) return;
  audioCtx = new AudioContext();
  const source = audioCtx.createMediaElementSource(player);
  analyser = audioCtx.createAnalyser();
  analyser.fftSize = 1024;
  source.connect(analyser);
  analyser.connect(audioCtx.destination);
}

songInput.addEventListener('change', () => {
  const file = songInput.files?.[0];
  if (!file) return;
  player.src = URL.createObjectURL(file);
  status.textContent = `Song: ${file.name}. Press play.`;
});

player.addEventListener('play', () => {
  connectSong();
  void audioCtx?.resume();
});

/** Loudness of the song right now, 0..1, smoothed so it doesn't flicker. */
function songLevel(): number {
  if (!analyser || player.paused) {
    smoothLevel *= 0.9;
    return smoothLevel;
  }
  analyser.getFloatTimeDomainData(samples);
  let sum = 0;
  for (const v of samples) sum += v * v;
  const rms = Math.sqrt(sum / samples.length);
  const target = Math.min(1, rms * 4);
  smoothLevel = Math.max(target, smoothLevel * 0.88);
  return smoothLevel;
}

/** The character ramp in use, or null for the scene's own characters. */
let ramp: string | null = null;

/** Draws the scene, then applies the chosen character set. Used for the preview and every export. */
const drawFrame: DrawScene = (grid, tick) => {
  draw(grid, tick);
  if (ramp) remapByBrightness(grid, ramp);
};

stage.onDraw((grid, tick) => {
  const level = songLevel();
  // Glow swells with the song, and returns to the set value when it's quiet.
  stage.settings.glow = glowBase * (1 + 0.8 * level);
  drawFrame(grid, { ...tick, level });
});

// ---- Characters and background -------------------------------------------

const charsetSel = $<HTMLSelectElement>('#charset');
const customRow = $<HTMLElement>('#custom-row');
const customInput = $<HTMLInputElement>('#charset-custom');
const groundInput = $<HTMLInputElement>('#ground');
const groundReset = $<HTMLButtonElement>('#ground-reset');
let themeGround: { r: number; g: number; b: number } = stage.settings.background;

for (const name of Object.keys(CHARSETS)) charsetSel.add(new Option(name, name));
charsetSel.value = 'Scene default';

function updateRamp(): void {
  const choice = charsetSel.value;
  customRow.hidden = choice !== 'Custom';
  if (choice === 'Custom') ramp = customInput.value.length > 1 ? customInput.value : null;
  else ramp = CHARSETS[choice] ?? null;
}

charsetSel.addEventListener('change', updateRamp);
customInput.addEventListener('input', () => {
  if (charsetSel.value === 'Custom') updateRamp();
});
groundInput.addEventListener('input', () => {
  stage.settings.background = hexToGround(groundInput.value);
});
groundReset.addEventListener('click', () => {
  stage.settings.background = themeGround;
  groundInput.value = '#000000';
});

// ---- Stage --------------------------------------------------------------

let glowBase = 1.6;

function commit(change: (s: SceneFile) => void, rerender = true): void {
  change(scene);
  scene = parseScene(JSON.parse(JSON.stringify(scene))); // re-check and fill in defaults
  draw = buildScene(scene, assets);
  history.replaceState(null, '', `#scene=${toB64(JSON.stringify(scene))}`);
  if (rerender) renderEditor();
}

// ---- Editor -------------------------------------------------------------

const presetSel = $<HTMLSelectElement>('#preset');
const layersEl = $<HTMLOListElement>('#layers');
const settingsEl = $<HTMLElement>('#settings');
const addSel = $<HTMLSelectElement>('#add-element');

for (const name of Object.keys(PRESETS)) presetSel.add(new Option(name, name));
presetSel.value = startPreset;

// The theme is data (apps/composer/src/themes.ts). It changes the page and the ground the scene sits on.
const themeSel = $<HTMLSelectElement>('#theme');
for (const name of Object.keys(THEMES)) themeSel.add(new Option(name, name));
themeSel.addEventListener('change', () => {
  applyTheme(THEMES[themeSel.value]!, stage.settings);
  themeGround = stage.settings.background;
});
applyTheme(THEMES.Phosphor!, stage.settings);
themeGround = stage.settings.background;
themeSel.value = 'Phosphor';
for (const def of listElementDefs()) addSel.add(new Option(def.name, def.id));

presetSel.addEventListener('change', () => {
  scene = parseScene(PRESETS[presetSel.value]);
  draw = buildScene(scene, assets);
  selected = 0;
  history.replaceState(null, '', `#scene=${toB64(JSON.stringify(scene))}`);
  renderEditor();
});

$<HTMLButtonElement>('#add-layer').addEventListener('click', () => {
  commit((s) => {
    const asset = addSel.value === 'photo' && assets.picture ? 'picture' : undefined;
    s.layers.push({
      element: addSel.value,
      ...(asset ? { asset } : {}),
      settings: {},
      opacity: 1,
      blend: 'normal',
      visible: true,
    } as LayerFile);
  });
  selected = scene.layers.length - 1;
  renderEditor();
});

// ---- Picture ------------------------------------------------------------

const pictureInput = $<HTMLInputElement>('#picture');
const suggestionsEl = $<HTMLElement>('#suggestions');

/** Decodes a picture and shrinks it, so sampling stays fast. */
async function decode(file: File): Promise<ImageLike> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 360 / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas2d = new OffscreenCanvas(w, h);
  const ctx = canvas2d.getContext('2d');
  if (!ctx) throw new Error('2D canvas is not available');
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  return ctx.getImageData(0, 0, w, h);
}

pictureInput.addEventListener('change', async () => {
  const file = pictureInput.files?.[0];
  if (!file) return;
  try {
    status.textContent = 'Loading picture...';
    assets.picture = await decode(file);
    draw = buildScene(scene, assets);
    status.textContent = `Loaded ${file.name}.`;
    renderSuggestions();
  } catch (error) {
    status.textContent = `Could not load that picture: ${(error as Error).message}`;
  }
});

function renderSuggestions(): void {
  suggestionsEl.replaceChildren();
  const picture = assets.picture;
  if (!picture) return;

  const addPhoto = document.createElement('button');
  addPhoto.type = 'button';
  addPhoto.textContent = 'Add as photo layer';
  addPhoto.addEventListener('click', () => {
    commit((s) => {
      s.layers.push({ element: 'photo', asset: 'picture', settings: {}, opacity: 1, blend: 'normal', visible: true });
    });
    selected = scene.layers.length - 1;
    renderEditor();
  });
  suggestionsEl.append(addPhoto);

  const convert = document.createElement('button');
  convert.type = 'button';
  convert.textContent = 'Convert to ASCII';
  convert.addEventListener('click', () => {
    // The picture is the starting point: a fresh stack with just the converter on it.
    commit((s) => {
      s.layers = [{ element: 'ascii-image', asset: 'picture', settings: {}, opacity: 1, blend: 'normal', visible: true }];
    });
    selected = scene.layers.length - 1;
    renderEditor();
  });
  suggestionsEl.append(convert);

  for (const hint of suggestLayers(picture)) {
    const row = document.createElement('div');
    row.className = 'suggestion';
    const text = document.createElement('p');
    text.textContent = `${getElementDef(hint.element).name}: ${hint.reason}`;
    const add = document.createElement('button');
    add.type = 'button';
    add.textContent = `Add ${getElementDef(hint.element).name}`;
    add.addEventListener('click', () => {
      commit((s) => {
        s.layers.push({ element: hint.element, settings: {}, opacity: 1, blend: 'normal', visible: true });
      });
      selected = scene.layers.length - 1;
      renderEditor();
    });
    row.append(text, add);
    suggestionsEl.append(row);
  }
}

$<HTMLButtonElement>('#share').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(location.href);
    status.textContent = 'Share link copied.';
  } catch {
    status.textContent = 'Copy failed. The link is in the address bar.';
  }
});

function button(label: string, title: string, onClick: () => void, className = 'icon'): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  b.title = title;
  b.className = className;
  b.addEventListener('click', onClick);
  return b;
}

function renderLayers(): void {
  layersEl.replaceChildren();
  scene.layers.forEach((layer, i) => {
    const li = document.createElement('li');
    if (i === selected) li.className = 'selected';

    const visible = document.createElement('input');
    visible.type = 'checkbox';
    visible.checked = layer.visible;
    visible.title = 'Show layer';
    visible.addEventListener('change', () => commit((s) => (s.layers[i]!.visible = visible.checked)));

    const name = button(getElementDef(layer.element).name, 'Edit this layer', () => {
      selected = i;
      renderEditor();
    }, 'name');

    li.append(
      visible,
      name,
      button('↑', 'Move up', () => {
        if (i === 0) return;
        commit((s) => [s.layers[i - 1], s.layers[i]] = [s.layers[i]!, s.layers[i - 1]!]);
        selected = i - 1;
        renderEditor();
      }),
      button('↓', 'Move down', () => {
        if (i === scene.layers.length - 1) return;
        commit((s) => [s.layers[i], s.layers[i + 1]] = [s.layers[i + 1]!, s.layers[i]!]);
        selected = i + 1;
        renderEditor();
      }),
      button('✕', 'Remove layer', () => {
        commit((s) => s.layers.splice(i, 1));
        selected = Math.max(0, Math.min(selected, scene.layers.length - 1));
        renderEditor();
      }),
    );
    layersEl.append(li);
  });
}

function field(label: string, control: HTMLElement, readout?: HTMLElement): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'field';
  const l = document.createElement('label');
  l.textContent = label;
  wrap.append(l);
  if (readout) wrap.append(readout);
  wrap.append(control);
  return wrap;
}

function numberControl(
  spec: Extract<SettingSpec, { kind: 'number' }>,
  value: number,
  onInput: (v: number) => void,
): HTMLElement {
  const readout = document.createElement('output');
  readout.textContent = String(value);
  const range = document.createElement('input');
  range.type = 'range';
  range.min = String(spec.min);
  range.max = String(spec.max);
  range.step = String(spec.step);
  range.value = String(value);
  range.addEventListener('input', () => {
    readout.textContent = range.value;
    onInput(Number(range.value));
  });
  return field(spec.label, range, readout);
}

function renderSettings(): void {
  settingsEl.replaceChildren();
  const layer = scene.layers[selected];
  if (!layer) {
    settingsEl.textContent = 'Add a layer to edit it.';
    return;
  }
  const def = getElementDef(layer.element);
  const values = resolveSettings(def, layer.settings);
  const update = (key: string, value: number | string) =>
    commit((s) => {
      s.layers[selected]!.settings[key] = value;
    }, false);

  for (const [key, spec] of Object.entries(def.settings)) {
    if (spec.kind === 'number') {
      settingsEl.append(numberControl(spec, values[key] as number, (v) => update(key, v)));
    } else if (spec.kind === 'choice') {
      const sel = document.createElement('select');
      for (const option of spec.options) sel.add(new Option(option, option));
      sel.value = String(values[key]);
      sel.addEventListener('change', () => update(key, sel.value));
      settingsEl.append(field(spec.label, sel));
    } else if (spec.kind === 'toggle') {
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.checked = values[key] === 1;
      box.addEventListener('change', () => update(key, box.checked ? 1 : 0));
      settingsEl.append(field(spec.label, box));
    } else if (spec.kind === 'text') {
      const box = document.createElement('input');
      box.type = 'text';
      box.maxLength = spec.maxLength;
      box.value = String(values[key]);
      box.addEventListener('input', () => update(key, box.value));
      settingsEl.append(field(spec.label, box));
    } else {
      const input = document.createElement('input');
      input.type = 'color';
      input.value = values[key] as string;
      input.addEventListener('input', () => update(key, input.value));
      settingsEl.append(field(spec.label, input));
    }
  }

  // Layer-wide controls.
  const opacity = scene.layers[selected]!.opacity;
  settingsEl.append(
    numberControl({ kind: 'number', label: 'Layer opacity', default: 1, min: 0, max: 1, step: 0.01 }, opacity, (v) =>
      commit((s) => (s.layers[selected]!.opacity = v), false),
    ),
  );
  const blend = document.createElement('select');
  blend.add(new Option('Normal', 'normal'));
  blend.add(new Option('Add (stack light)', 'add'));
  blend.value = scene.layers[selected]!.blend;
  blend.addEventListener('change', () => commit((s) => (s.layers[selected]!.blend = blend.value as 'normal' | 'add')));
  settingsEl.append(field('Blend', blend));
}

function renderEditor(): void {
  renderLayers();
  renderSettings();
}

renderEditor();

// ---- Stage and HUD ------------------------------------------------------

const el = {
  fps: document.querySelector<HTMLElement>('#hud-fps'),
  grid: document.querySelector<HTMLElement>('#hud-grid'),
  glyphs: document.querySelector<HTMLElement>('#hud-glyphs'),
  glow: document.querySelector<HTMLElement>('#hud-glow'),
};

const renderHud = (): void => {
  if (el.fps) el.fps.textContent = stage.fpsMeter.value.toFixed(0);
  if (el.grid) el.grid.textContent = `${stage.grid.cols} × ${stage.grid.rows} @ ${stage.cellSize}px`;
  if (el.glyphs) el.glyphs.textContent = `${stage.charset.size}`;
  if (el.glow) el.glow.textContent = stage.settings.glow > 0 ? stage.settings.glow.toFixed(1) : 'off';
};
setInterval(renderHud, 250);
renderHud();

window.addEventListener('keydown', (event) => {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  if (
    event.target instanceof HTMLInputElement ||
    event.target instanceof HTMLSelectElement ||
    event.target instanceof HTMLButtonElement
  ) {
    return;
  }
  switch (event.key.toLowerCase()) {
    case 'g':
      glowBase = glowBase > 0 ? 0 : 1.6;
      break;
    case 'arrowup':
      glowBase = Math.min(4, glowBase + 0.2);
      break;
    case 'arrowdown':
      glowBase = Math.max(0, glowBase - 0.2);
      break;
    case '[':
      stage.cellSize -= 2;
      break;
    case ']':
      stage.cellSize += 2;
      break;
    case ' ':
      stage.clock.paused = !stage.clock.paused;
      break;
    case 'f':
      if (document.fullscreenElement) void document.exitFullscreen();
      else void document.documentElement.requestFullscreen();
      break;
    case 'h':
      hud.classList.toggle('hidden');
      return;
    case '?':
      helpBox.hidden = !helpBox.hidden;
      return;
    case 'escape':
      helpBox.hidden = true;
      return;
    default:
      return;
  }
  event.preventDefault();
});

stage.start();

// ---- Live source (video file or webcam) -------------------------------

const liveVideo = $<HTMLVideoElement>('#live');
const videoInput = $<HTMLInputElement>('#video');
const livePlay = $<HTMLButtonElement>('#live-play');
const liveLoop = $<HTMLInputElement>('#live-loop');
const mirrorBox = $<HTMLInputElement>('#mirror');
const webcamBtn = $<HTMLButtonElement>('#webcam');
const webcamStop = $<HTMLButtonElement>('#webcam-stop');
const liveStatus = $<HTMLElement>('#live-status');

let live: FrameSource | null = null;
let liveStream: MediaStream | null = null;
let liveUrl: string | null = null;

/** Makes the live picture the scene's picture, and captures frames as they play. */
function useLive(): void {
  live ??= new FrameSource(liveVideo, () => mirrorBox.checked);
  if (assets.picture !== live.image) {
    assets.picture = live.image;
    draw = buildScene(scene, assets);
    renderSuggestions();
    // Show the live picture straight away, unless a photo layer already does.
    if (!scene.layers.some((layer) => layer.element === 'photo' && layer.asset === 'picture')) {
      commit((sc) => {
        sc.layers.push({ element: 'photo', asset: 'picture', settings: {}, opacity: 1, blend: 'normal', visible: true });
      });
      selected = scene.layers.length - 1;
      renderEditor();
    }
  }
}

stage.onStep(() => {
  live?.capture();
});

videoInput.addEventListener('change', () => {
  const file = videoInput.files?.[0];
  if (!file) return;
  stopWebcam();
  if (liveUrl) URL.revokeObjectURL(liveUrl);
  liveUrl = URL.createObjectURL(file);
  liveVideo.srcObject = null;
  liveVideo.src = liveUrl;
  liveVideo.loop = liveLoop.checked;
  liveVideo.muted = true; // the song player has the sound
  livePlay.disabled = false;
  livePlay.textContent = 'Play';
  useLive();
  liveStatus.textContent = 'Video: ' + file.name + '. Press play.';
});

livePlay.addEventListener('click', () => {
  if (liveVideo.paused) {
    void liveVideo.play();
    livePlay.textContent = 'Pause';
  } else {
    liveVideo.pause();
    livePlay.textContent = 'Play';
  }
});

liveLoop.addEventListener('change', () => {
  liveVideo.loop = liveLoop.checked;
});

function stopWebcam(): void {
  liveStream?.getTracks().forEach((track) => track.stop());
  liveStream = null;
  liveVideo.srcObject = null;
  webcamStop.hidden = true;
  webcamBtn.disabled = false;
}

webcamBtn.addEventListener('click', async () => {
  try {
    liveStatus.textContent = 'Asking for the camera...';
    liveStream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 640 }, height: { ideal: 480 } },
      audio: false,
    });
    liveUrl = null;
    liveVideo.removeAttribute('src');
    liveVideo.srcObject = liveStream;
    liveVideo.muted = true;
    await liveVideo.play();
    useLive();
    webcamBtn.disabled = true;
    webcamStop.hidden = false;
    livePlay.disabled = true;
    liveStatus.textContent = 'Camera on. Nothing is recorded or sent.';
  } catch (error) {
    stopWebcam();
    liveStatus.textContent = 'Could not start the camera: ' + (error as Error).message;
  }
});

webcamStop.addEventListener('click', () => {
  stopWebcam();
  livePlay.disabled = liveUrl === null;
  liveStatus.textContent = 'Camera off.';
});

/** For exports from a video file: each frame is taken at its own time in the video. */
function exportBeforeFrame(): ((time: number) => Promise<void>) | undefined {
  const source = live;
  return source?.isFile ? (time) => source.seek(time) : undefined;
}

// ---- Export -------------------------------------------------------------

function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const exportButtons = ['#export-png', '#export-gif', '#export-mp4'].map((sel) =>
  document.querySelector<HTMLButtonElement>(sel),
);

async function runExport(label: string, job: (set: (text: string) => void) => Promise<void>): Promise<void> {
  // Pause the live preview while exporting, so it doesn't compete for the GPU.
  exportButtons.forEach((b) => b && (b.disabled = true));
  stage.stop();
  try {
    await job((text) => {
      status.textContent = text;
    });
  } catch (error) {
    status.textContent = `${label} failed: ${(error as Error).message}`;
  } finally {
    stage.start();
    exportButtons.forEach((b) => b && (b.disabled = false));
  }
}

$<HTMLButtonElement>('#export-png').addEventListener('click', () =>
  runExport('PNG', async (set) => {
    set('Rendering PNG...');
    const r = new OfflineRenderer(1080, 1920);
    r.render((g, t) => drawFrame(g, t), { time: stage.clock.time, dt: stage.clock.dt, frame: stage.clock.frame });
    download(await r.png(), 'ascii-scene.png');
    r.dispose();
    set('PNG saved.');
  }),
);

const mp4Length = $<HTMLSelectElement>('#mp4-length');

$<HTMLButtonElement>('#export-mp4').addEventListener('click', () =>
  runExport('MP4', async (set) => {
    const blob = await exportMp4({
      draw: (g, t) => drawFrame(g, t),
      beforeFrame: exportBeforeFrame(),
      duration: Number(mp4Length.value),
      onProgress: (done, total) => set(`Encoding MP4: ${Math.round((done / total) * 100)}%`),
    });
    download(blob, 'ascii-scene-short.mp4');
    set(`MP4 saved (1080×1920, ${mp4Length.value} s, 30 fps).`);
  }),
);

$<HTMLButtonElement>('#export-gif').addEventListener('click', () =>
  runExport('GIF', async (set) => {
    const blob = await exportGif({
      draw: (g, t) => drawFrame(g, t),
      beforeFrame: exportBeforeFrame(),
      onProgress: (done, total) => set(`Encoding GIF: ${Math.round((done / total) * 100)}%`),
    });
    download(blob, 'ascii-scene.gif');
    set('GIF saved.');
  }),
);

window.addEventListener('error', (event) => {
  errorBox.hidden = false;
  errorBox.textContent = `Something went wrong: ${event.message}`;
});
