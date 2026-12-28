import './camera.css';
import {
  CELL_ASPECT,
  CharGrid,
  Charset,
  FEELS,
  GlyphAtlas,
  Loose,
  Renderer,
  cellHeightFor,
  type Feel,
  type Touch,
} from '@ascii-scene-studio/engine';
import { DEFAULT_FRAME, LOOKS, buildScene, renderSettings, windowFor, type Element, type ImageLike, type LayerCache, type LookPreset } from '@ascii-scene-studio/elements';
import { currentColours, wearColours } from '../colours';
import { $, download, fillIcons, h, hush, say } from '../dom';
import { fontFamily, loadFont } from '../fonts';
import { lettersIn, sceneEnv } from '../preview';
import { SAMPLES } from '../samples';
import { loadSample } from '../start';
import { store } from '../state';
import { Thumbs } from '../thumbs';
import { Hands } from './hands';
import { Lens } from './lens';
import { Recorder, canRecord } from './recorder';
import { Tracker } from './tracker';
import { DETAILS, EMPTY, PLACES, ROOM, SHAPES, YOU, gridFor, worldScene } from './world';

/** The canvas never gets wider or taller than this, so drawing stays quick on large screens. */
const MOST_PIXELS = 1920;
/** Controls go away after this many milliseconds without the mouse, once the camera is on. */
const HIDE_AFTER = 3500;

const because = (e: unknown): string => (e instanceof Error ? e.message : String(e));

async function run(): Promise<void> {
  wearColours(currentColours());
  fillIcons(document);

  const main = $('#stage');
  const canvas = $<HTMLCanvasElement>('#art');
  const renderer = new Renderer(canvas);
  const thumbs = new Thumbs();
  const cache: LayerCache = new Map();
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  let preset: LookPreset = LOOKS[0]!;
  let place = ROOM;
  let detail = 'Medium';
  let shape = 'Window';
  let feel: Feel = 'Spring';

  let grid = new CharGrid(8, 8, new Charset());
  let loose = new Loose(8, 8);
  let atlas = new GlyphAtlas({ cellHeight: 20, fontFamily: fontFamily('JetBrains Mono') });
  let scene: Element = () => {};
  let lens: Lens | null = null;
  let tracker: Promise<Tracker> | null = null;
  let recorder: Recorder | null = null;

  // ---- What's on show ----

  /** The picture that's drawn: a painting at first, and then the camera. */
  const show = (image: ImageLike): void => {
    store.assets.set(YOU, { id: YOU, name: 'Camera', kind: 'camera', image, original: canvas });
    build();
  };

  /** Without a camera, or before it can find you in the picture, there's nothing to cut out. */
  const placeNow = (): string => (lens && lens.tracker ? place : ROOM);

  function build(): void {
    const file = worldScene(preset, placeNow(), grid.cols, (grid.cols * CELL_ASPECT) / grid.rows);
    const { look } = file;
    if (lens) lens.alone = placeNow() !== ROOM;
    Object.assign(renderer.settings, renderSettings(look));
    atlas = new GlyphAtlas({ cellHeight: atlas.cellHeight, fontFamily: fontFamily(look.font), weight: look.weight });
    scene = buildScene(file, sceneEnv(file, cache));
    for (const id of cache.keys()) if (!file.layers.some((l) => l.id === id)) cache.delete(id);
    document.body.style.background = look.background;
    stale = true;
    void loadFont(look.font, lettersIn(file)).then((fresh) => {
      if (fresh) build();
    });
  }

  function layout(): void {
    const box = main.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) return;
    const aspect = SHAPES[shape] || box.width / box.height;
    const { cols, rows } = gridFor(DETAILS[detail]!, aspect);
    const wide = Math.min(box.width, box.height * aspect);
    const pixels = Math.min(wide * (window.devicePixelRatio || 1), MOST_PIXELS * Math.min(1, aspect));
    const cellHeight = cellHeightFor(cols, pixels);
    if (cols !== grid.cols || rows !== grid.rows) {
      grid = new CharGrid(cols, rows, grid.charset);
      loose = new Loose(cols, rows);
      loose.setFeel(feel);
      hands.clear();
    }
    atlas = new GlyphAtlas({ cellHeight, fontFamily: atlas.fontFamily, weight: atlas.weight });
    renderer.resize(cols * atlas.cellWidth, rows * atlas.cellHeight);
    // Whole characters rarely fit a window exactly. The rest hangs over the edge, or stays free in a fixed shape.
    const across = canvas.width / canvas.height;
    const fill = SHAPES[shape] ? Math.min : Math.max;
    const width = fill(box.width, box.height * across);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${width / across}px`;
    build();
  }

  // ---- Touching ----

  const hands = new Hands((x, y, radius, power) => loose.burst(x, y, radius, power));

  /** From a place in the camera picture, 0..1, to a place among the characters. */
  const toBoard = (image: ImageLike): ((p: { x: number; y: number }) => { x: number; y: number }) => {
    const win = windowFor(DEFAULT_FRAME, image.width / image.height, (grid.cols * CELL_ASPECT) / grid.rows);
    return (p) => ({ x: ((p.x - win.x) / win.w) * grid.cols, y: ((p.y - win.y) / win.h) * loose.height });
  };

  /** The mouse, or a finger on the screen. */
  const pointer = { x: 0, y: 0, toX: 0, toY: 0, here: false, down: false, held: 0 };
  /** Timer and place of a finger that may stay where it is. */
  let pressing = 0;
  let pressedAt = { x: 0, y: 0 };
  const pointerRadius = (): number => Math.sqrt(grid.cols * loose.height) * 0.045;

  const point = (e: PointerEvent): void => {
    const box = canvas.getBoundingClientRect();
    pointer.toX = ((e.clientX - box.left) / box.width) * grid.cols;
    pointer.toY = ((e.clientY - box.top) / box.height) * loose.height;
    if (!pointer.here) [pointer.x, pointer.y] = [pointer.toX, pointer.toY];
    pointer.here = true;
    demo = false;
    if (Math.hypot(e.clientX - pressedAt.x, e.clientY - pressedAt.y) > 12) clearTimeout(pressing);
  };
  const letGo = (): void => {
    if (pointer.down) loose.burst(pointer.x, pointer.y, pointerRadius() * 5, 45 + 60 * Math.min(1, pointer.held / 1.2));
    clearTimeout(pressing);
    pointer.down = false;
    pointer.held = 0;
  };
  main.addEventListener('pointermove', point);
  main.addEventListener('pointerdown', (e) => {
    point(e);
    // A mouse button gathers at once. A finger on glass pushes, and gathers when it stays where it is.
    pointer.down = e.pointerType === 'mouse';
    clearTimeout(pressing);
    pressedAt = { x: e.clientX, y: e.clientY };
    if (!pointer.down) pressing = window.setTimeout(() => (pointer.down = pointer.here), 350);
    main.setPointerCapture(e.pointerId);
  });
  main.addEventListener('pointerup', (e) => {
    letGo();
    if (e.pointerType !== 'mouse') pointer.here = false;
  });
  main.addEventListener('pointercancel', () => {
    letGo();
    pointer.here = false;
  });
  main.addEventListener('pointerleave', () => {
    if (!pointer.down) pointer.here = false;
  });

  function pointerTouch(dt: number): Touch[] {
    if (!pointer.here || dt <= 0) return [];
    const k = 1 - Math.exp(-30 * dt);
    const dx = (pointer.toX - pointer.x) * k;
    const dy = (pointer.toY - pointer.y) * k;
    pointer.x += dx;
    pointer.y += dy;
    if (pointer.down) pointer.held += dt;
    const kind = pointer.down ? 'gather' : 'push';
    return [{ x: pointer.x, y: pointer.y, vx: dx / dt, vy: dy / dt, radius: pointerRadius() * (pointer.down ? 4.5 : 1), kind }];
  }

  /** Until someone does it themselves, an unseen finger shows that the picture can be touched. */
  let demo = !calm;
  function demoTouch(time: number): Touch[] {
    if (!demo || lens) return [];
    const at = (t: number): [number, number] => [
      grid.cols * (0.55 + 0.36 * Math.sin(t * 0.9)),
      loose.height * (0.45 + 0.3 * Math.sin(t * 1.43 + 1)),
    ];
    const [x, y] = at(time);
    const [px, py] = at(time - 0.01);
    return [{ x, y, vx: (x - px) * 100, vy: (y - py) * 100, radius: pointerRadius() * 1.2, kind: 'push' }];
  }

  // ---- Every frame ----

  let stale = true;
  let version: number | undefined;
  let drawnAt = -Infinity;
  /** Milliseconds one picture takes, smoothed. */
  let cost = 0;
  let last = 0;
  let clock = 0;

  /** Chooses the characters. The camera sets the pace, or the place around you if it moves. */
  function draw(now: number): void {
    const image = store.assets.get(YOU)?.image;
    const moves = scene.still !== true && !calm;
    const due = stale || image?.version !== version || (moves && now - drawnAt > 32);
    // On a slow computer the picture may lag, but the characters still move smoothly.
    if (!due || (!stale && now - drawnAt < cost * 1.6)) return;
    const from = performance.now();
    grid.clear();
    scene(grid, { time: clock, dt: 1 / 60, frame: Math.round(clock * 60) });
    cost += (performance.now() - from - cost) * 0.15;
    version = image?.version;
    drawnAt = now;
    stale = false;
  }

  function frame(now: number): void {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    clock += dt;
    lens?.capture();
    draw(now);
    loose.step(dt, [...hands.step(dt), ...pointerTouch(dt), ...demoTouch(clock)]);
    renderer.render(grid, atlas, 0, loose.pose);
    if (recorder) $('#record-text').textContent = `Stop ${Math.floor((now - recorder.startedAt) / 1000)} s`;
  }

  // ---- Camera ----

  const intro = $('#intro');
  const on = $<HTMLButtonElement>('#camera-on');
  const off = $<HTMLButtonElement>('#camera-off');
  const placeSelect = $<HTMLSelectElement>('#place');
  let hint = 0;

  const showCamera = (is: boolean): void => {
    document.body.classList.toggle('live', is);
    intro.hidden = is;
    off.hidden = !is;
    on.disabled = false;
    if (is) return;
    placeSelect.disabled = true;
    document.body.classList.remove('quiet');
  };

  function trackingFailed(e: unknown): void {
    console.error(e);
    if (lens) lens.tracker = null;
    void tracker?.then((t) => t.stop()).catch(() => {});
    tracker = null;
    hands.clear();
    placeSelect.disabled = true;
    placeSelect.value = ROOM;
    place = ROOM;
    build();
    say("Couldn't start hand tracking here. The mouse and touch still work.", 'error');
  }

  async function turnOn(): Promise<void> {
    on.disabled = true;
    let opened: Lens;
    try {
      opened = await Lens.open();
    } catch {
      on.disabled = false;
      say("Couldn't use the camera. Allow it for this page in the browser, and check that it isn't in use.", 'error');
      return;
    }
    lens = opened;
    opened.onHands = (seen) => {
      const place = toBoard(opened.image);
      hands.see(seen.map((points) => points.map(place)));
      if (seen.length > 0 && hint) {
        clearTimeout(hint);
        hint = 0;
        hush();
      }
    };
    opened.onTrouble = trackingFailed;
    opened.onEnd(() => {
      turnOff();
      say('The camera was turned off.');
    });
    placeSelect.disabled = true;
    show(opened.image);
    showCamera(true);
    wake();
    askThumbs();
    say('Getting ready to see your hands');
    try {
      const ready = await (tracker ??= Tracker.start().catch((e: unknown) => {
        // Next time it gets a new chance, also when this camera is already off.
        tracker = null;
        throw e;
      }));
      if (lens !== opened) return;
      opened.tracker = ready;
      placeSelect.disabled = false;
      build();
      say('Hold up a hand.');
      hint = window.setTimeout(() => say('Hold up a hand where the camera can see it. More light helps.'), 9000);
    } catch (e) {
      if (lens === opened) trackingFailed(e);
    }
  }

  function turnOff(): void {
    clearTimeout(hint);
    hint = 0;
    lens?.stop();
    lens = null;
    hands.clear();
    showCamera(false);
    show(painting.image);
    askThumbs();
  }

  on.addEventListener('click', () => void turnOn());
  off.addEventListener('click', turnOff);

  // ---- Controls ----

  const looks = $('#looks');
  const buttons = LOOKS.map((look) => {
    const small = h('canvas', { width: 4, height: 3 });
    const button = h('button', { type: 'button', role: 'radio', class: 'look', onclick: () => choose(look) }, small, h('span', {}, look.name));
    return { look, small, button };
  });
  looks.append(...buttons.map((b) => b.button));
  const showLook = (): void => {
    for (const { look, button } of buttons) {
      button.setAttribute('aria-checked', String(look === preset));
      button.tabIndex = look === preset ? 0 : -1;
    }
  };
  function choose(look: LookPreset): void {
    preset = look;
    showLook();
    build();
  }
  const askThumbs = (): void => {
    for (const { look, small } of buttons) void thumbs.ask(small, () => worldScene(look, ROOM));
  };
  looks.addEventListener('keydown', (e) => {
    const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!by) return;
    e.preventDefault();
    const at = buttons.findIndex((b) => b.look === preset);
    const next = buttons[(at + by + buttons.length) % buttons.length]!;
    choose(next.look);
    next.button.focus();
  });

  const pick = (id: string, options: readonly string[], value: string, use: (value: string) => void): void => {
    const select = $<HTMLSelectElement>(id);
    select.append(...options.map((name) => h('option', { value: name }, name)));
    select.value = value;
    select.addEventListener('change', () => use(select.value));
  };
  pick('#place', PLACES, place, (v) => {
    place = v;
    build();
  });
  placeSelect.disabled = true;
  pick('#feel', FEELS, feel, (v) => {
    feel = v as Feel;
    loose.setFeel(feel);
  });
  pick('#detail', Object.keys(DETAILS), detail, (v) => {
    detail = v;
    layout();
  });
  pick('#shape', Object.keys(SHAPES), shape, (v) => {
    shape = v;
    layout();
  });

  // ---- Photo and video ----

  const fileName = (extension: string): string => `ascii-camera-${new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')}.${extension}`;

  const photo = (): void => {
    // The canvas forgets its picture after each frame, so draw it again right before saving.
    renderer.render(grid, atlas, 0, loose.pose);
    canvas.toBlob((blob) => {
      if (!blob) return say("Couldn't save the photo.", 'error');
      download(blob, fileName('png'));
      say('Saved the photo.');
    });
  };
  const recordButton = $<HTMLButtonElement>('#record');
  const record = async (): Promise<void> => {
    const locked = ['#detail', '#shape'].map((id) => $<HTMLSelectElement>(id));
    if (!recorder) {
      try {
        recorder = new Recorder(canvas);
      } catch (e) {
        say(`Couldn't record: ${because(e)}.`, 'error');
        return;
      }
      // A video can't change its size halfway.
      for (const select of locked) select.disabled = true;
      recordButton.setAttribute('aria-pressed', 'true');
      return;
    }
    const done = recorder;
    recorder = null;
    recordButton.setAttribute('aria-pressed', 'false');
    $('#record-text').textContent = 'Record';
    const { blob, extension } = await done.stop();
    for (const select of locked) select.disabled = false;
    layout();
    download(blob, fileName(extension));
    say('Saved the video.');
  };
  recordButton.hidden = !canRecord();
  recordButton.addEventListener('click', () => void record());
  $('#photo').addEventListener('click', photo);

  const full = (): void => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else document.documentElement.requestFullscreen?.().catch(() => {});
  };
  $('#full').addEventListener('click', full);

  window.addEventListener('keydown', (e) => {
    wake();
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || (e.target as HTMLElement).matches('select')) return;
    const act: Record<string, () => void> = { p: photo, r: () => canRecord() && void record(), f: full };
    act[e.key.toLowerCase()]?.();
  });

  // ---- Controls that get out of the way ----

  let quietTimer = 0;
  function wake(): void {
    document.body.classList.remove('quiet');
    clearTimeout(quietTimer);
    quietTimer = window.setTimeout(() => {
      const busy = document.querySelector('.tools :focus-visible, .tools:hover') !== null;
      if (busy) wake();
      else if (lens) document.body.classList.add('quiet');
    }, HIDE_AFTER);
  }
  window.addEventListener('pointermove', wake);
  window.addEventListener('pointerdown', wake);

  // ---- Go ----

  await loadFont(worldScene(preset, EMPTY).look.font, '');
  const painting = await loadSample(SAMPLES.find((s) => s.id === 'wave')!);
  new ResizeObserver(() => {
    if (!recorder) layout();
  }).observe(main);
  layout();
  show(painting.image);
  showLook();
  askThumbs();
  requestAnimationFrame((now) => {
    last = now;
    frame(now);
  });
  document.documentElement.dataset.ready = 'true';
}

run().catch((e: unknown) => {
  console.error(e);
  const reason = /WebGL2/.test(because(e))
    ? 'This page draws with WebGL 2, and this browser has it turned off or missing. Try a recent Chrome, Edge, Firefox or Safari.'
    : `The camera page couldn't start. ${because(e)}`;
  document.body.replaceChildren(h('p', { class: 'failed' }, reason));
});
