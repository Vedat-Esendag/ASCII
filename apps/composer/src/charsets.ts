import type { CharGrid } from '@ascii-scene-studio/engine';

/**
 * Character ramps the person can pick. "Scene default" keeps each element's
 * own characters. The others redraw every drawn cell with a character chosen
 * from its brightness, so any scene can be written in any set of characters.
 */
export const CHARSETS: Record<string, string | null> = {
  'Scene default': null,
  Classic: ' .:-=+*#%@',
  Light: ' .·:;+',
  Blocks: ' ░▒▓█',
  Letters: ' .oO0@',
  Dots: ' ·•●',
  Binary: ' 01',
  Custom: '',
};

/** Writes a character from `ramp` into every drawn cell, chosen by its brightness. */
export function remapByBrightness(grid: CharGrid, ramp: string): void {
  if (ramp.length === 0) return;
  const last = ramp.length - 1;
  for (let y = 0; y < grid.rows; y++) {
    for (let x = 0; x < grid.cols; x++) {
      const cell = grid.get(x, y);
      if (!cell || cell.brightness <= 0.01) continue;
      const i = Math.min(last, Math.floor(cell.brightness * ramp.length));
      grid.set(x, y, ramp.charAt(i), cell.color, cell.brightness, cell.depth);
    }
  }
}

/** Parses "#rrggbb" to 0..1 components, for the background colour. */
export function hexToGround(value: string): { r: number; g: number; b: number } {
  const n = parseInt(value.replace('#', ''), 16);
  return { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255 };
}
