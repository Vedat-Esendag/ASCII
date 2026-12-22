import { CELL_ASPECT, ZONES, flatShapes, hex, noise2, type GlyphSource } from '@ascii-scene-studio/engine';
import { Sketch, still } from './light';
import { clamp01, smoothstep, type Element } from './util';

export interface MoonOptions {
  /** Centre, 0..1 of the board. */
  x?: number;
  y?: number;
  /** Radius as a share of the board's height. */
  radius?: number;
  color?: string;
}

/** A round moon with darker seas, dimmer towards its edge, in a soft halo. */
export function moon({ x = 0.8, y = 0.18, radius = 0.07, color = '#f3ead0' }: MoonOptions = {}, glyphs: GlyphSource = flatShapes): Element {
  const c = hex(color);
  const sketch = new Sketch(glyphs);

  return still((grid) => {
    const cx = x * grid.cols;
    const cy = y * grid.rows;
    const r = Math.max(0.5, radius * grid.rows);
    const reach = r * 2.6;
    const wide = reach / CELL_ASPECT;
    for (let py = Math.floor(cy - reach); py <= cy + reach; py++) {
      for (let px = Math.floor(cx - wide); px <= cx + wide; px++) {
        let inside = 0;
        let sum = 0;
        for (let k = 0; k < ZONES; k++) {
          const [zx, zy] = Sketch.at(px, py, k);
          const dx = ((zx - cx) * CELL_ASPECT) / r;
          const dy = (zy - cy) / r;
          const d = dx * dx + dy * dy;
          let v = 0;
          if (d < 1) {
            const seas = noise2(dx * 1.9 + 4.2, dy * 1.9 + 7.1) * 0.7 + noise2(dx * 5 + 1, dy * 5) * 0.3;
            v = (0.5 + 0.5 * Math.sqrt(1 - d)) * (1 - 0.5 * smoothstep(0.42, 0.66, seas));
            inside++;
          }
          sketch.cell[k] = v;
          sum += v;
        }
        const far = (Math.hypot((px + 0.5 - cx) * CELL_ASPECT, py + 0.5 - cy) - r) / (reach - r);
        const halo = 0.22 * (1 - clamp01(far)) ** 2;
        if (inside === 0) {
          if (halo > 0.004) grid.fill(px, py, c, halo);
          continue;
        }
        // Cells on the rim are part disc, part halo.
        const disc = inside / ZONES;
        const cover = disc + (1 - disc) * halo;
        const shade = ((sum / inside) * 0.8 * disc + (1 - disc) * halo) / cover;
        sketch.put(grid, px, py, c, { r: c.r * shade, g: c.g * shade, b: c.b * shade }, cover);
      }
    }
  });
}
