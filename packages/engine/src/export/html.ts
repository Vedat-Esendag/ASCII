import type { Tick } from '../clock/Clock';
import { CharGrid } from '../grid/CharGrid';
import { Charset } from '../grid/Charset';
import { GlyphAtlas } from '../render/GlyphAtlas';
import { inkAt } from './text';
import type { DrawScene } from './offline';

export interface PageOptions {
  cols: number;
  rows: number;
  fontFamily?: string;
  weight?: number;
  draw: DrawScene;
  /** The moment to show. */
  tick: Tick;
  /** Title of the page, also read out by screen readers. */
  title: string;
  /** Colour behind everything, such as `#050506`. */
  background: string;
  /** Strength of the glow. */
  glow: number;
}

/** Everything the page needs to draw itself. */
export interface PageData {
  cols: number;
  rows: number;
  /** The characters in use as one picture, and its layout. */
  sheet: { image: string; columns: number; width: number; height: number };
  /** Character per cell, colour per cell, and colour behind it: base64. */
  cells: string;
  inks: string;
  fills: string;
  background: string;
  glow: number;
}

const base64 = (bytes: Uint8Array): string => {
  let text = '';
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(text);
};

/** Puts the grid's cells into the form the page reads. */
export function packGrid(grid: CharGrid): Pick<PageData, 'cols' | 'rows' | 'cells' | 'inks' | 'fills'> {
  const n = grid.cols * grid.rows;
  const cells = new Uint8Array(n * 2);
  const inks = new Uint8Array(n * 3);
  const fills = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    cells[i * 2] = grid.cells[i * 4]!;
    cells[i * 2 + 1] = grid.cells[i * 4 + 1]!;
    inks.set(inkAt(grid, i), i * 3);
  }
  fills.set(grid.fills);
  return { cols: grid.cols, rows: grid.rows, cells: base64(cells), inks: base64(inks), fills: base64(fills) };
}

/**
 * Makes a web page of one frame, with nothing to load from anywhere. The
 * characters scatter from the pointer and spring back into place.
 */
export async function exportHtml(o: PageOptions): Promise<Blob> {
  const grid = new CharGrid(o.cols, o.rows, new Charset());
  o.draw(grid, o.tick);
  const atlas = new GlyphAtlas({ cellHeight: 40, fontFamily: o.fontFamily, weight: o.weight });
  atlas.update(grid.charset);
  const canvas = new OffscreenCanvas(atlas.width, atlas.height);
  canvas.getContext('2d')!.drawImage(atlas.canvas, 0, 0);
  const png = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer());
  const page = pageFor(o.title, {
    ...packGrid(grid),
    sheet: {
      image: `data:image/png;base64,${base64(png)}`,
      columns: atlas.columns,
      width: atlas.cellWidth,
      height: atlas.cellHeight,
    },
    background: o.background,
    glow: o.glow,
  });
  return new Blob([page], { type: 'text/html' });
}

const escape = (text: string): string =>
  text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** The page as text. */
export const pageFor = (title: string, data: PageData): string => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
<style>
html, body { height: 100%; margin: 0; background: ${escape(data.background)}; }
body { display: grid; place-items: center; overflow: hidden; }
canvas { display: block; touch-action: none; }
</style>
</head>
<body>
<canvas role="img" aria-label="${escape(title)}"></canvas>
<script type="application/json" id="art">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>
<script>
${RUNTIME}
</script>
</body>
</html>
`;

/** Runs in the exported page. It draws everything once, and then only the characters that are out of place. */
const RUNTIME = `(() => {
  const art = JSON.parse(document.getElementById('art').textContent);
  const { cols, rows, sheet } = art;
  const n = cols * rows;
  const bytes = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
  const cells = bytes(art.cells);
  const inks = bytes(art.inks);
  const fills = bytes(art.fills);
  const view = document.querySelector('canvas');
  const ctx = view.getContext('2d', { alpha: false });
  const letters = new Image();
  const make = (width, height) => Object.assign(document.createElement('canvas'), { width, height });
  const glyph = (i) => cells[i * 2] | (cells[i * 2 + 1] << 8);

  /** A tiny picture with one pixel per cell. */
  const dots = (data, step) => {
    const canvas = make(cols, rows);
    const c = canvas.getContext('2d');
    const image = c.createImageData(cols, rows);
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 3; k++) image.data[i * 4 + k] = data[i * step + k];
      image.data[i * 4 + 3] = step === 4 ? data[i * 4 + 3] : 255;
    }
    c.putImageData(image, 0, 0);
    return canvas;
  };

  let w = 0;
  let h = 0;
  let glyphs;
  let still;

  function draw() {
    const dpr = window.devicePixelRatio || 1;
    const unit = Math.min(innerWidth / (cols * 3), innerHeight / (rows * 5)) * dpr;
    // Whole pixels look crispest, unless too much room is lost.
    const whole = Math.floor(unit);
    const size = whole >= 2 && whole / unit > 0.84 ? whole : Math.max(1, Math.ceil(unit));
    w = size * 3;
    h = size * 5;
    const width = (view.width = cols * w);
    const height = (view.height = rows * h);
    const shrink = Math.min(1, unit / size);
    view.style.width = (width / dpr) * shrink + 'px';
    view.style.height = (height / dpr) * shrink + 'px';

    glyphs = make(width, height);
    const g = glyphs.getContext('2d');
    for (let i = 0; i < n; i++) {
      const id = glyph(i);
      if (id === 0) continue;
      const sx = (id % sheet.columns) * sheet.width;
      const sy = Math.floor(id / sheet.columns) * sheet.height;
      g.drawImage(letters, sx, sy, sheet.width, sheet.height, (i % cols) * w, Math.floor(i / cols) * h, w, h);
    }
    g.globalCompositeOperation = 'source-in';
    g.imageSmoothingEnabled = false;
    g.drawImage(dots(inks, 3), 0, 0, width, height);

    still = make(width, height);
    const s = still.getContext('2d');
    s.fillStyle = art.background;
    s.fillRect(0, 0, width, height);
    s.imageSmoothingEnabled = false;
    s.drawImage(dots(fills, 4), 0, 0, width, height);
    s.drawImage(glyphs, 0, 0);
    if (art.glow > 0 && 'filter' in s) {
      s.globalCompositeOperation = 'screen';
      s.globalAlpha = Math.min(1, art.glow * 0.5);
      s.filter = 'blur(' + h * 0.45 + 'px)';
      s.drawImage(glyphs, 0, 0);
    }
    ctx.drawImage(still, 0, 0);
  }

  // How far each character is from home, and how fast it moves. In pixels.
  const x = new Float32Array(n);
  const y = new Float32Array(n);
  // Every character has its own weight and its own way out.
  const ease = Float32Array.from({ length: n }, () => 0.35 + Math.random() * 1.1);
  const turn = Float32Array.from({ length: n }, () => (Math.random() - 0.5) * 1.6);
  const vx = new Float32Array(n);
  const vy = new Float32Array(n);
  const away = new Set();
  const hand = { x: 0, y: 0, on: false };
  let running = false;

  function push() {
    const reach = Math.min(view.width, view.height) * 0.16;
    const left = Math.max(0, Math.floor((hand.x - reach) / w));
    const right = Math.min(cols - 1, Math.ceil((hand.x + reach) / w));
    const top = Math.max(0, Math.floor((hand.y - reach) / h));
    const bottom = Math.min(rows - 1, Math.ceil((hand.y + reach) / h));
    for (let r = top; r <= bottom; r++) {
      for (let c = left; c <= right; c++) {
        const i = r * cols + c;
        if (glyph(i) === 0) continue;
        const dx = (c + 0.5) * w + x[i] - hand.x;
        const dy = (r + 0.5) * h + y[i] - hand.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d >= reach) continue;
        const force = (1 - d / reach) ** 2 * h * 0.6 * ease[i];
        vx[i] += (dx / d - (dy / d) * turn[i]) * force;
        vy[i] += (dy / d + (dx / d) * turn[i]) * force;
        away.add(i);
      }
    }
  }

  function frame() {
    if (hand.on) push();
    ctx.drawImage(still, 0, 0);
    for (const i of away) {
      vx[i] = (vx[i] - x[i] * 0.045) * 0.86;
      vy[i] = (vy[i] - y[i] * 0.045) * 0.86;
      x[i] += vx[i];
      y[i] += vy[i];
      if (Math.abs(x[i]) + Math.abs(y[i]) + Math.abs(vx[i]) + Math.abs(vy[i]) < 0.35) {
        x[i] = y[i] = vx[i] = vy[i] = 0;
        away.delete(i);
        continue;
      }
      const a = fills[i * 4 + 3] / 255;
      ctx.fillStyle = art.background;
      ctx.fillRect((i % cols) * w, Math.floor(i / cols) * h, w, h);
      if (a > 0) {
        ctx.fillStyle = 'rgba(' + fills[i * 4] + ',' + fills[i * 4 + 1] + ',' + fills[i * 4 + 2] + ',' + a + ')';
        ctx.fillRect((i % cols) * w, Math.floor(i / cols) * h, w, h);
      }
    }
    for (const i of away) {
      const hx = (i % cols) * w;
      const hy = Math.floor(i / cols) * h;
      ctx.drawImage(glyphs, hx, hy, w, h, hx + x[i], hy + y[i], w, h);
    }
    running = hand.on || away.size > 0;
    if (running) requestAnimationFrame(frame);
  }

  const wake = () => {
    if (running || !still) return;
    running = true;
    requestAnimationFrame(frame);
  };
  addEventListener('pointermove', (e) => {
    const box = view.getBoundingClientRect();
    hand.x = ((e.clientX - box.left) / box.width) * view.width;
    hand.y = ((e.clientY - box.top) / box.height) * view.height;
    hand.on = true;
    wake();
  });
  const rest = () => (hand.on = false);
  addEventListener('pointerup', (e) => e.pointerType !== 'mouse' && rest());
  addEventListener('pointercancel', rest);
  document.documentElement.addEventListener('pointerleave', rest);
  addEventListener('resize', () => {
    away.clear();
    x.fill(0), y.fill(0), vx.fill(0), vy.fill(0);
    draw();
  });
  letters.onload = draw;
  letters.src = sheet.image;
})();`;
