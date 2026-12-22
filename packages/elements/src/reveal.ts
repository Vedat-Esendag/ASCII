import { noise2, type CharGrid, type RGB, type Tick } from '@ascii-scene-studio/engine';
import { clamp01, rnd } from './util';

/** Ways for the finished picture to arrive and leave. */
export const REVEALS = ['None', 'Type', 'Assemble', 'Rain', 'Dissolve'] as const;
export type RevealName = (typeof REVEALS)[number];

export interface Reveal {
  type: RevealName;
  /** Seconds the picture takes to arrive. It leaves in half that. */
  seconds: number;
}

const SCRAMBLE = '01<>/\\|=+*#%&$?!;:';

/** How much of the picture is there, 0..1, and whether it's leaving. */
export function revealAt(time: number, loop: number, seconds: number): { shown: number; leaving: boolean } {
  const arrive = Math.min(seconds, loop * 0.6);
  const leave = Math.min(seconds * 0.5, loop * 0.3);
  if (time < arrive) return { shown: clamp01(time / arrive), leaving: false };
  if (time > loop - leave) return { shown: clamp01((loop - time) / leave), leaving: true };
  return { shown: 1, leaving: false };
}

/**
 * Applies a reveal to a finished grid. `scratch` must be the same size. At
 * the start and at the end nothing is there, so the loop has no visible cut.
 */
export function applyReveal(grid: CharGrid, scratch: CharGrid, reveal: Reveal, ground: RGB, tick: Tick): void {
  if (reveal.type === 'None') return;
  const { shown, leaving } = revealAt(tick.time, tick.loop ?? 6, reveal.seconds);
  if (shown >= 1) return;
  scratch.copyFrom(grid);
  grid.clear();
  const { cols, rows } = grid;
  const clock = Math.floor(tick.time * 20);
  const back = [ground.r * 255, ground.g * 255, ground.b * 255];
  const fresh = ground.g > 0.5 ? 0 : 255;

  if (reveal.type === 'Assemble') {
    assemble(grid, scratch, shown, back);
    return;
  }

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      /** Below 0: hidden. 0..1: changing. Above 1: settled. */
      let front: number;
      if (reveal.type === 'Type') {
        // Row by row, with a ragged edge. It leaves the same way: the top goes first.
        const at = (y + noise2(x * 0.15, y * 0.4 + 9) * 4 - 2) / rows;
        front = leaving ? (at - (1 - shown) * 1.15 + 0.08) * (rows / 3) : (shown * 1.15 - at - 0.05) * (rows / 4);
      } else if (reveal.type === 'Rain') {
        // Every column falls at its own speed, and leaves the picture behind it.
        const speed = 0.7 + rnd(x * 7 + 3) * 0.8;
        const late = rnd(x * 13 + 5) * 0.35;
        const head = ((leaving ? 1 - shown : shown) * 1.5 - late) * speed * 1.4;
        front = leaving ? (y / rows - head) * 8 : (head - y / rows) * (rows / 9);
      } else {
        const at = noise2(x * 0.06, y * 0.1) * 0.5 + noise2(x * 0.17 + 9, y * 0.28 + 4) * 0.28 + rnd(i + 77) * 0.22;
        front = (shown * 1.25 - at) * 6;
      }
      if (front <= 0) continue;
      copyCell(grid, scratch, i, i);
      if (front >= 1) continue;
      // The changing edge: bright characters that haven't decided yet.
      const c = i * 4;
      if (reveal.type === 'Dissolve') {
        fade(grid, c, front, back);
        grid.fills[c + 3] = Math.round(grid.fills[c + 3]! * front);
        continue;
      }
      const glyph = grid.charset.ensure(SCRAMBLE.charAt(Math.floor(rnd(i * 3 + clock * 101) * SCRAMBLE.length)));
      grid.cells[c] = glyph & 255;
      grid.cells[c + 1] = glyph >> 8;
      grid.cells[c + 2] = 255;
      for (let k = 0; k < 3; k++) {
        grid.colors[c + k] = Math.round(fresh + (grid.colors[c + k]! - fresh) * front * 0.8);
        grid.fills[c + k] = Math.round(back[k]! + (grid.fills[c + k]! - back[k]!) * front);
      }
    }
  }
}

/** Fades a character towards the colour behind it. */
function fade(grid: CharGrid, c: number, amount: number, back: number[]): void {
  const b = grid.cells[c + 2]! / 255;
  for (let k = 0; k < 3; k++) grid.colors[c + k] = Math.round(back[k]! + (grid.colors[c + k]! * b - back[k]!) * amount);
  grid.cells[c + 2] = 255;
}

function copyCell(to: CharGrid, from: CharGrid, i: number, j: number): void {
  for (let k = 0; k < 4; k++) {
    to.cells[i * 4 + k] = from.cells[j * 4 + k]!;
    to.colors[i * 4 + k] = from.colors[j * 4 + k]!;
    to.fills[i * 4 + k] = from.fills[j * 4 + k]!;
  }
}

/** Characters swirl in from all around and lock into place. Played backwards, they blow away. */
function assemble(grid: CharGrid, from: CharGrid, shown: number, back: number[]): void {
  const { cols, rows } = grid;
  const reach = rows * 0.9;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      const c = i * 4;
      if ((from.cells[c]! | from.cells[c + 1]!) === 0) continue;
      const late = 0.35 * rnd(i + 31) + 0.25 * noise2(x * 0.05, y * 0.08);
      const p = clamp01(shown * 1.6 - late);
      // Fast at first, gentle at the end.
      const e = 1 - (1 - p) ** 3;
      if (e <= 0) continue;
      const away = (1 - e) * reach * (0.3 + rnd(i + 5));
      const angle = rnd(i + 9) * Math.PI * 2 + (1 - e) * 2.2;
      const px = Math.round(x + (Math.cos(angle) * away) / 0.6);
      const py = Math.round(y + Math.sin(angle) * away);
      if (px < 0 || py < 0 || px >= cols || py >= rows) continue;
      const j = py * cols + px;
      const home = j === i;
      // Characters that have arrived stay on top of the ones still flying.
      if (!home && grid.cells[j * 4 + 3] === 1) continue;
      for (let k = 0; k < 3; k++) {
        grid.cells[j * 4 + k] = from.cells[c + k]!;
        grid.colors[j * 4 + k] = from.colors[c + k]!;
      }
      fade(grid, j * 4, Math.min(1, p * 5), back);
      grid.cells[j * 4 + 3] = home ? 1 : 255;
      if (home) {
        for (let k = 0; k < 3; k++) grid.fills[c + k] = from.fills[c + k]!;
        grid.fills[c + 3] = Math.round(from.fills[c + 3]! * smooth(p));
      }
    }
  }
}

const smooth = (t: number): number => t * t * (3 - 2 * t);
