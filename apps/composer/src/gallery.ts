import './gallery.css';
import { parseScene, type SceneFile } from '@ascii-scene-studio/elements';
import { $, h } from './dom';
import { PIECES, SCENES } from './samples';
import { loadSamplesOf } from './start';
import { Thumbs } from './thumbs';

const FRAMES_PER_SECOND = 20;

interface Piece {
  scene: SceneFile;
  canvas: HTMLCanvasElement;
  link: HTMLAnchorElement;
  thumbs: Thumbs;
  /** Moment in the loop, in seconds. */
  time: number;
}

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const small = new Thumbs(96, 15);
// The first piece is shown twice as large.
const large = new Thumbs(150, 20);

const FIRST = 'The Starry Night in motion';
const { [FIRST]: first, ...others } = PIECES;

const pieces = [first, ...Object.values(others), ...Object.values(SCENES)].map((json, i): Piece => {
  const scene = parseScene(json);
  const canvas = h('canvas', { width: 4, height: 3 });
  const link = h('a', { class: 'piece', href: `./?preset=${encodeURIComponent(scene.name)}` }, canvas, h('span', {}, scene.name));
  // Pieces that arrive over time are complete by the middle of the loop.
  return { scene, canvas, link, thumbs: i === 0 ? large : small, time: scene.loop / 2 };
});
$('#pieces').replaceChildren(...pieces.map((p) => p.link));

// ---- One piece moves at a time: the one in use, or else the one in the middle of the screen ----

let pointed: Piece | null = null;
for (const piece of pieces) {
  const point = (on: boolean) => (): void => {
    pointed = on ? piece : pointed === piece ? null : pointed;
  };
  piece.link.addEventListener('pointerenter', point(true));
  piece.link.addEventListener('pointerleave', point(false));
  piece.link.addEventListener('focus', point(true));
  piece.link.addEventListener('blur', point(false));
}

function central(): Piece | null {
  let best: Piece | null = null;
  let least = Infinity;
  for (const piece of pieces) {
    const box = piece.canvas.getBoundingClientRect();
    if (box.bottom < 60 || box.top > innerHeight) continue;
    // Bigger pieces win, and then the one nearest to the middle.
    const away = Math.hypot(box.left + box.width / 2 - innerWidth / 2, box.top + box.height / 2 - innerHeight / 2) - box.width;
    if (away < least) [best, least] = [piece, away];
  }
  return best;
}

const ready = new Set<Piece>();
let last = 0;
function tick(now: number): void {
  requestAnimationFrame(tick);
  if (now - last < 1000 / FRAMES_PER_SECOND - 2) return;
  const step = Math.min(0.1, (now - last) / 1000);
  last = now;
  const piece = pointed ?? (calm ? null : central());
  if (!piece || !ready.has(piece)) return;
  piece.time = (piece.time + step) % piece.scene.loop;
  piece.thumbs.draw(piece.canvas, piece.scene, piece.time);
}

async function run(): Promise<void> {
  await Promise.all(
    pieces.map(async (piece) => {
      await loadSamplesOf(piece.scene);
      await piece.thumbs.ask(piece.canvas, () => piece.scene, piece.time);
      ready.add(piece);
    }),
  );
  document.documentElement.dataset.ready = 'true';
}

requestAnimationFrame(tick);
run().catch((e: unknown) => {
  console.error(e);
  $('.intro p').textContent = "The pieces can't be drawn here. This page needs WebGL 2, which recent versions of Chrome, Edge, Firefox and Safari have.";
});
