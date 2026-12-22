import { CELL_ASPECT, CELL_W, ZONES, flatShapes, hex, mix, noise2, type GlyphSource } from '@ascii-scene-studio/engine';
import { Sketch, still } from './light';
import { clamp01, smoothstep, type Element } from './util';

export interface MountainsOptions {
  /** How high the peaks reach, as a share of the board's height. */
  height?: number;
  /** How many ranges stand behind each other. */
  ranges?: number;
  /** How far the snow reaches down, 0..1. */
  snow?: number;
  /** How jagged the ridges are, 0 = rolling hills, 1 = sharp peaks. */
  rough?: number;
  rock?: string;
  snowColor?: string;
  /** Another number gives other mountains. */
  seed?: number;
}

/** Noise folded so that it has sharp crests, 0..1. */
const crests = (x: number, y: number): number => 1 - Math.abs(2 * noise2(x, y) - 1);

/** Ranges of mountains with light from the left. The nearer a range is, the darker its rock. */
export function mountains(
  { height = 0.4, ranges = 3, snow = 0.4, rough = 0.7, rock = '#4a5f8a', snowColor = '#eaf2ff', seed = 1 }: MountainsOptions = {},
  glyphs: GlyphSource = flatShapes,
): Element {
  const stone = hex(rock);
  const white = hex(snowColor);
  const sketch = new Sketch(glyphs);
  const count = Math.max(1, Math.round(ranges));

  /** Top edge of a range at every zone column, 0..1 from the top of the board. */
  function skyline(range: number, width: number, rows: number): Float32Array {
    const line = Float32Array.from({ length: width + 2 }, (_, zx) => {
      const u = (((zx - 0.5) / CELL_W) * CELL_ASPECT) / rows;
      let sum = 0;
      let size = 1;
      let scale = 1.3 + range * 0.35;
      for (let octave = 0; octave < 5; octave++) {
        const at = u * scale + seed * 17.3 + range * 41.7;
        const n = noise2(at, octave * 5.3 + range);
        sum += size * (n + (crests(at, octave * 5.3 + range) - n) * rough);
        size *= 0.42;
        scale *= 2.2;
      }
      return sum;
    });
    // Every range uses its full height, whatever the noise happens to give.
    const lowest = line.reduce((a, b) => Math.min(a, b));
    const highest = line.reduce((a, b) => Math.max(a, b));
    const tall = height * (1 - (range / count) * 0.62); // nearer ranges are lower
    return line.map((v) => 1 - tall * (0.32 + 0.68 * ((v - lowest) / (highest - lowest || 1)) ** 1.25));
  }

  return still((grid) => {
    const { cols, rows } = grid;
    const lines = Array.from({ length: count }, (_, r) => skyline(r, cols * CELL_W, rows));
    const first = Math.floor((1 - height) * rows) - 1;

    for (let y = Math.max(0, first); y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        let inside = 0;
        let sum = 0;
        let frost = 0;
        for (let k = 0; k < ZONES; k++) {
          const [zx, zy] = Sketch.at(x, y, k);
          const u = (zx * CELL_ASPECT) / rows;
          let tone = 0;
          for (let r = count - 1; r >= 0; r--) {
            const below = zy / rows - lines[r]![Math.floor(zx * CELL_W) + 1]!;
            if (below < 0) continue;
            // Spurs run down the face. Their left sides catch the light.
            const face = (at: number): number =>
              crests(at * 5.5 + below * 2 + r * 13, below * 3.2 + seed) * 0.65 + crests(at * 15 + r * 7, below * 9 + seed) * 0.35;
            const lit = clamp01(0.5 + (face(u + 0.012) - face(u - 0.012)) * (1.2 + 2.6 * rough));
            const edge = below / (snow * height * 0.75 + 1e-6) + (face(u) - 0.55) * -1.1;
            const cap = snow > 0 ? 1 - smoothstep(0.62, 0.9, edge) : 0;
            const near = count === 1 ? 0.5 : r / (count - 1);
            // Rock fades into the dark further down, so ranges stand out from each other.
            const stoneTone = (0.62 - 0.3 * near) * (0.25 + 0.75 * lit) * Math.exp((-below / height) * 2.2);
            const snowTone = (0.1 + 0.72 * lit ** 1.4) * (0.6 + 0.4 * near);
            tone = stoneTone + (snowTone - stoneTone) * cap;
            // Snow in the shade takes the colour of the rock, which stands for the night sky.
            frost += cap * (0.25 + 0.75 * lit);
            inside++;
            break;
          }
          sketch.cell[k] = tone;
          sum += tone;
        }
        if (inside === 0) continue;
        const color = mix(stone, white, frost / inside);
        const shade = (sum / inside) * 0.6;
        const back = { r: color.r * shade, g: color.g * shade, b: color.b * shade };
        sketch.put(grid, x, y, color, back, inside / ZONES);
      }
    }
  });
}
