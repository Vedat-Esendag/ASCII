import { CELL_ASPECT, CharGrid, hex, noise2, type RGB, type Tick } from '@ascii-scene-studio/engine';
import type { ColorInput } from './util';

export interface MoonOptions {
  /** Horizontal center, 0 (left) .. 1 (right). Default 0.8. */
  x?: number;
  /** Vertical center, 0 (top) .. 1 (bottom). Default 0.18. */
  y?: number;
  /** Radius as a share of the grid height. Default 0.07. */
  radius?: number;
  /** Moon color. Default a pale cream. */
  color?: ColorInput;
  /** Depth, 0..1. Default 0.7. */
  depth?: number;
}

/**
 * A moon built from shade blocks: a solid disc, a softer rim, then a halo that
 * fades out. Block characters tile without gaps, so the edge looks round. Cells
 * are about twice as tall as wide, so horizontal distances are scaled.
 */
export function moon({
  x = 0.8,
  y = 0.18,
  radius = 0.07,
  color = hex('#d8cfb4'),
  depth = 0.7,
}: MoonOptions = {}) {
  const c: RGB = typeof color === 'string' ? hex(color) : color;

  return (grid: CharGrid, _tick: Tick): void => {
    const cx = x * grid.cols;
    const cy = y * grid.rows;
    const r = radius * grid.rows;
    const reach = Math.ceil(r * 1.35);

    for (let py = Math.floor(cy - reach); py <= Math.ceil(cy + reach); py++) {
      for (let px = Math.floor(cx - reach / CELL_ASPECT); px <= Math.ceil(cx + reach / CELL_ASPECT); px++) {
        const dx = (px + 0.5 - cx) * CELL_ASPECT;
        const dy = py + 0.5 - cy;
        const d = Math.hypot(dx, dy) / r;
        if (d >= 1.35) continue;

        if (d < 0.9) {
          // Faint maria: a few darker patches on the disc.
          const patch = noise2(px * 0.5, py * 0.5) > 0.72;
          grid.set(px, py, patch ? '▓' : '█', c, patch ? 0.45 : 0.6, depth);
        } else if (d < 1) {
          grid.set(px, py, '▓', c, 0.5, depth);
        } else if (d < 1.35) {
          // A thin, faint ring. The render's glow pass supplies the rest of the halo.
          grid.set(px, py, '▒', c, 0.22 * (1.35 - d) / 0.35, depth + 0.05);
        }
      }
    }
  };
}
