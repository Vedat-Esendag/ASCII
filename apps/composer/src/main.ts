import { RAMPS, Stage, exportGif, exportMp4, OfflineRenderer, type CodePanel, type DrawScene } from '@ascii-scene-studio/engine';
import { buildScene, parseScene } from '@ascii-scene-studio/elements';
import winterNightJson from '../../../scenes/winter-night.json';

/**
 * Shows the "winter night" preset scene from the elements package.
 */

const canvas = document.querySelector<HTMLCanvasElement>('#stage');
const hud = document.querySelector<HTMLElement>('#hud');
const errorBox = document.querySelector<HTMLElement>('#error');
if (!canvas || !hud || !errorBox) throw new Error('Page is missing #stage, #hud or #error');

const el = {
  fps: document.querySelector<HTMLElement>('#hud-fps'),
  grid: document.querySelector<HTMLElement>('#hud-grid'),
  glyphs: document.querySelector<HTMLElement>('#hud-glyphs'),
  glow: document.querySelector<HTMLElement>('#hud-glow'),
};

const stage = new Stage(canvas, {
  cellSize: 16,
  fps: 60,
  preloadChars: RAMPS.standard + RAMPS.detailed + '@%',
  render: { glow: 1.6, glowTightness: 0.5, vignette: 0.35 },
});

// The first preset scene, loaded from its JSON file.
const scene = parseScene(winterNightJson);
const sceneDraw: DrawScene = buildScene(scene);
// The panel shows the scene's real JSON unless the file gives its own code.
const codePanel: CodePanel = scene.codePanel ?? {
  text: JSON.stringify(winterNightJson, null, 2),
  speed: 3,
  height: 0.25,
};
stage.onDraw(sceneDraw);

const status = document.querySelector<HTMLElement>('#export-status');
const exportButtons = ['#export-png', '#export-gif', '#export-mp4']
  .map((sel) => document.querySelector<HTMLButtonElement>(sel));

function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function runExport(label: string, job: (set: (text: string) => void) => Promise<void>): Promise<void> {
  // Stop the live preview while exporting, so it doesn't compete for the GPU.
  exportButtons.forEach((b) => b && (b.disabled = true));
  stage.stop();
  try {
    await job((text) => {
      if (status) status.textContent = text;
    });
  } catch (error) {
    if (status) status.textContent = `${label} failed: ${(error as Error).message}`;
  } finally {
    stage.start();
    exportButtons.forEach((b) => b && (b.disabled = false));
  }
}

document.querySelector<HTMLButtonElement>('#export-png')?.addEventListener('click', () =>
  runExport('PNG', async (set) => {
    set('Rendering PNG...');
    const r = new OfflineRenderer(1080, 1920);
    r.render(sceneDraw, { time: stage.clock.time, dt: stage.clock.dt, frame: stage.clock.frame }, codePanel);
    download(await r.png(), 'ascii-scene.png');
    r.dispose();
    set('PNG saved.');
  }),
);

document.querySelector<HTMLButtonElement>('#export-mp4')?.addEventListener('click', () =>
  runExport('MP4', async (set) => {
    const blob = await exportMp4({
      draw: sceneDraw,
      codePanel,
      duration: 10,
      onProgress: (done, total) => set(`Encoding MP4: ${Math.round((done / total) * 100)}%`),
    });
    download(blob, 'ascii-scene-short.mp4');
    set('MP4 saved (1080×1920, 10 s, 30 fps).');
  }),
);

document.querySelector<HTMLButtonElement>('#export-gif')?.addEventListener('click', () =>
  runExport('GIF', async (set) => {
    const blob = await exportGif({
      draw: sceneDraw,
      codePanel,
      onProgress: (done, total) => set(`Encoding GIF: ${Math.round((done / total) * 100)}%`),
    });
    download(blob, 'ascii-scene.gif');
    set('GIF saved.');
  }),
);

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
  switch (event.key.toLowerCase()) {
    case 'g':
      stage.settings.glow = stage.settings.glow > 0 ? 0 : 1.6;
      break;
    case 'arrowup':
      stage.settings.glow = Math.min(4, stage.settings.glow + 0.2);
      break;
    case 'arrowdown':
      stage.settings.glow = Math.max(0, stage.settings.glow - 0.2);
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
    default:
      return;
  }
  event.preventDefault();
});

stage.start();

// Surface WebGL failures on the page instead of a blank screen.
window.addEventListener('error', (event) => {
  errorBox.hidden = false;
  errorBox.textContent = `Something went wrong: ${event.message}`;
});
