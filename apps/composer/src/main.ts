import { RAMPS, Stage } from '@ascii-scene-studio/engine';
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
stage.onDraw(buildScene(parseScene(winterNightJson)));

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
