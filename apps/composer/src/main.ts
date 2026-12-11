import { CharGrid, RAMPS, Stage, hex, hsl, noise3, type RGB } from '@ascii-scene-studio/engine';

/**
 * Phase 1 test pattern: a slowly moving noise field plus twinkling stars.
 * It exercises the grid, the clock, the glyph atlas and the glow pass. It is
 * not a scene; scenes come in phase 2.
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

// Deterministic pseudo-random in 0..1, so stars sit in the same place every run.
const rnd = (n: number): number => {
  const s = Math.sin(n * 12.9898) * 43758.5453;
  return s - Math.floor(s);
};

const STAR_COUNT = 260;
const STAR_COLOR: RGB = hex('#e8f4ff');
const RAMP = RAMPS.detailed;

const stage = new Stage(canvas, {
  cellSize: 16,
  fps: 60,
  preloadChars: RAMP + RAMPS.blocks,
  render: { glow: 1.6, glowTightness: 0.5, vignette: 0.35 },
});

function drawField(grid: CharGrid, time: number): void {
  const { cols, rows } = grid;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const v = noise3(x * 0.06, y * 0.09, time * 0.25);
      const index = Math.min(RAMP.length - 1, Math.floor(v * RAMP.length));
      const color = hsl(0.55 + 0.15 * v + 0.05 * Math.sin(time * 0.2), 0.8, 0.25 + 0.35 * v);
      grid.set(x, y, RAMP.charAt(index), color, 0.25 + 0.5 * v, 0.6 + 0.3 * (1 - v));
    }
  }
}

function drawStars(grid: CharGrid, time: number): void {
  for (let i = 0; i < STAR_COUNT; i++) {
    const x = Math.floor(rnd(i) * grid.cols);
    const y = Math.floor(rnd(i + 1000) * grid.rows);
    const speed = 0.5 + rnd(i + 2000) * 2.5;
    const twinkle = 0.5 + 0.5 * Math.sin(time * speed + i);
    grid.set(x, y, twinkle > 0.5 ? '*' : '+', STAR_COLOR, 0.35 + 0.65 * twinkle, 0);
  }
}

stage.onDraw((grid, tick) => {
  drawField(grid, tick.time);
  drawStars(grid, tick.time);
});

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
