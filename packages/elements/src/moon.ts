import { CharGrid, hex, noise2, type RGB, type Tick } from '@ascii-scene-studio/engine';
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
 * A moon: a filled disc with a soft halo. Cells are about twice as tall as they
 * are wide, so horizontal distances are scaled to keep the disc round.
 */
export function moon({
  x = 0.8,
  y = 0.18,
  radius = 0.07,
  color = hex('#fff4d6'),
  depth = 0.7,
}: MoonOptions = {}) {
  const c: RGB = typeof color === 'string' ? hex(color) : color;

  return (grid: CharGrid, _tick: Tick): void => {
    const cx = x * grid.cols;
    const cy = y * grid.rows;
    const r = radius * grid.rows;
    const reach = Math.ceil(r * 1.8);

    for (let py = Math.floor(cy - reach); py <= Math.ceil(cy + reach); py++) {
      for (let px = Math.floor(cx - reach * 2); px <= Math.ceil(cx + reach * 2); px++) {
        const dx = (px + 0.5 - cx) * 0.5;
        const dy = py + 0.5 - cy;
        const d = Math.hypot(dx, dy) / r;
        if (d >= 1.8) continue;

        if (d < 1) {
          const crater = noise2(px * 0.6, py * 0.6) > 0.62;
          grid.set(px, py, crater ? '%' : '@', c, 1, depth);
        } else {
          const glow = (1.8 - d) / 0.8;
          grid.set(px, py, '.', c, 0.35 * glow * glow, depth + 0.05);
        }
      }
    }
  };
}
