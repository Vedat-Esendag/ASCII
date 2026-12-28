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
import { DETAILS, PLACES, REST, ROOM, SHAPES, WORLDS, YOU, gridFor, nextPlace, worldScene, youScene } from './world';

/** The canvas never gets wider or taller than this, so drawing stays quick on large screens. */
const MOST_PIXELS = 1920;
/** Controls go away after this many milliseconds without the mouse, once the camera is on. */
const HIDE_AFTER = 3500;

/** Milliseconds between a tear and the next world, while everything is in the air. */
const MID_AIR = 320;

const because = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** A grid, and the scene that is drawn into it. */
interface Sheet {
  grid: CharGrid;
  scene: Element;
  /** The live picture in it, if any. */
  asset: string | null;
  version: number | undefined;
  stale: boolean;
  drawnAt: number;
  /** Milliseconds one drawing takes, smoothed. */
  cost: number;
}

const sheet = (charset: Charset): Sheet => ({ grid: new CharGrid(8, 8, charset), scene: () => {}, asset: null, version: undefined, stale: true, drawnAt: -Infinity, cost: 0 });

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
  /** Whether the look was picked by hand. If not, each world brings its own. */
  let picked = false;
  let place = PLACES[0]!;
  let detail = 'Medium';
  let shape = 'Window';
  let feel: Feel = 'Spring';

  /** What breaks when it's touched, and what stays whole in front of it. */
  const charset = new Charset();
  const world = sheet(charset);
  const you = sheet(charset);
  /** Whether there's someone in front. Without a camera the picture itself is the world. */
  let inFront = false;
  let loose = new Loose(8, 8);
  let atlas = new GlyphAtlas({ cellHeight: 20, fontFamily: fontFamily('JetBrains Mono') });
  let lens: Lens | null = null;
  let tracker: Promise<Tracker> | null = null;
  let recorder: Recorder | null = null;

  // ---- What's on show ----

  /** The picture that's drawn: a painting at first, and then the camera. */
  const show = (image: ImageLike): void => {
    store.assets.set(YOU, { id: YOU, name: 'Camera', kind: 'camera', image, original: canvas });
    build();
  };

  /** The hand tracker is on its way, so soon it's clear where you are in the picture. */
  let waiting = false;

  function build(): void {
    const { cols, rows } = world.grid;
    const aspect = (cols * CELL_ASPECT) / rows;
    const found = lens !== null && lens.tracker !== null;
    inFront = found || waiting;
    const yours = youScene(preset, cols, aspect);
    const around = found ? worldScene(preset, place, cols, aspect) : inFront ? { ...yours, layers: [] } : yours;
    const { look } = yours;
    if (lens) {
      lens.needsRoom = found && place === ROOM;
      store.assets.set(REST, { id: REST, name: 'Room', kind: 'camera', image: lens.room, original: canvas });
    }
    if (!found) loose.setBody(null);
    Object.assign(renderer.settings, renderSettings(look));
    atlas = new GlyphAtlas({ cellHeight: atlas.cellHeight, fontFamily: fontFamily(look.font), weight: look.weight });
    const layers = [...around.layers, ...yours.layers];
    for (const id of cache.keys()) if (!layers.some((l) => l.id === id)) cache.delete(id);
    for (const [to, file] of [[world, around], [you, yours]] as const) {
      to.scene = buildScene(file, sceneEnv(file, cache));
      to.asset = file.layers.find((l) => l.asset === YOU || l.asset === REST)?.asset ?? null;
      to.stale = true;
    }
    document.body.style.background = look.background;
    void loadFont(look.font, lettersIn({ ...yours, layers })).then((fresh) => {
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
    if (cols !== world.grid.cols || rows !== world.grid.rows) {
      world.grid = new CharGrid(cols, rows, world.grid.charset);
      you.grid = new CharGrid(cols, rows, you.grid.charset);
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

  const hands = new Hands({
    release: (x, y, radius, power) => loose.burst(x, y, radius, power),
    thrust: (x, y) => loose.wave(x, y),
    tear: (x, y) => tear(x, y),
  });

  /** Breaks the world from a point outwards. What comes back together is the next one. */
  let tearing = 0;
  function tear(x: number, y: number): void {
    if (tearing || !lens?.tracker) return;
    loose.burst(x, y, Math.hypot(loose.cols, loose.height), 150);
    tearing = window.setTimeout(() => {
      tearing = 0;
      if (lens?.tracker) goTo(nextPlace(place));
    }, MID_AIR);
  }

  function goTo(next: string): void {
    place = next;
    placeSelect.value = next;
    if (!picked) preset = LOOKS.find((l) => l.name === WORLDS[next]) ?? preset;
    showLook();
    build();
  }

  /** From a place in the camera picture, 0..1, to a place among the characters. */
  const toBoard = (image: ImageLike): ((p: { x: number; y: number }) => { x: number; y: number }) => {
    const win = windowFor(DEFAULT_FRAME, image.width / image.height, (loose.cols * CELL_ASPECT) / loose.rows);
    return (p) => ({ x: ((p.x - win.x) / win.w) * loose.cols, y: ((p.y - win.y) / win.h) * loose.height });
  };

  /** The mouse, or a finger on the screen. */
  const pointer = { x: 0, y: 0, toX: 0, toY: 0, here: false, down: false, held: 0 };
  /** Timer and place of a finger that may stay where it is. */
  let pressing = 0;
  let pressedAt = { x: 0, y: 0 };
  const pointerRadius = (): number => Math.sqrt(loose.cols * loose.height) * 0.045;

  const point = (e: PointerEvent): void => {
    const box = canvas.getBoundingClientRect();
    pointer.toX = ((e.clientX - box.left) / box.width) * loose.cols;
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
  main.addEventListener('dblclick', () => loose.wave(pointer.toX, pointer.toY));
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
      loose.cols * (0.55 + 0.36 * Math.sin(t * 0.9)),
      loose.height * (0.45 + 0.3 * Math.sin(t * 1.43 + 1)),
    ];
    const [x, y] = at(time);
    const [px, py] = at(time - 0.01);
    return [{ x, y, vx: (x - px) * 100, vy: (y - py) * 100, radius: pointerRadius() * 1.2, kind: 'push' }];
  }

  // ---- Every frame ----

  let last = 0;
  let clock = 0;

  /** Chooses the characters of a sheet, if it's time to. The camera sets the pace, or the world if it moves. Returns whether it did. */
  function draw(to: Sheet, now: number): boolean {
    const version = to.asset ? store.assets.get(to.asset)?.image.version : undefined;
    const moves = to.scene.still !== true && !calm;
    const due = to.stale || version !== to.version || (moves && now - to.drawnAt > 32);
    // On a slow computer the picture may lag, but the characters still move smoothly.
    if (!due || (!to.stale && now - to.drawnAt < to.cost * 1.6)) return false;
    const from = performance.now();
    to.grid.clear();
    to.scene(to.grid, { time: clock, dt: 1 / 60, frame: Math.round(clock * 60) });
    to.cost += (performance.now() - from - to.cost) * 0.15;
    to.version = version;
    to.drawnAt = now;
    to.stale = false;
    return true;
  }

  /** Per cell, whether you're in front of it. */
  function cover(): Uint8Array {
    const { fills } = you.grid;
    const covered = new Uint8Array(fills.length / 4);
    for (let i = 0; i < covered.length; i++) covered[i] = fills[i * 4 + 3]!;
    return covered;
  }

  const render = (): void => renderer.render(world.grid, atlas, 0, loose.pose, inFront ? you.grid : undefined);

  function frame(now: number): void {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    clock += dt;
    lens?.capture();
    draw(world, now);
    if (inFront && draw(you, now) && lens?.tracker) loose.setBody(cover());
    loose.step(dt, [...hands.step(dt), ...pointerTouch(dt), ...demoTouch(clock)]);
    render();
    if (recorder) $('#record-text').textContent = `Stop ${Math.floor((now - recorder.startedAt) / 1000)} s`;
  }

  // ---- Camera ----

  const intro = $('#intro');
  const on = $<HTMLButtonElement>('#camera-on');
  const off = $<HTMLButtonElement>('#camera-off');
  const placeSelect = $<HTMLSelectElement>('#place');
  let hint = 0;

  const nextButton = $<HTMLButtonElement>('#next');
  /** Without someone found in the picture, there's no world to put behind them. */
  const lockWorlds = (is: boolean): void => {
    placeSelect.disabled = is;
    nextButton.disabled = is;
  };

  const showCamera = (is: boolean): void => {
    document.body.classList.toggle('live', is);
    intro.hidden = is;
    off.hidden = !is;
    on.disabled = false;
    if (is) return;
    lockWorlds(true);
    document.body.classList.remove('quiet');
  };

  function trackingFailed(e: unknown): void {
    console.error(e);
    if (lens) lens.tracker = null;
    void tracker?.then((t) => t.stop()).catch(() => {});
    tracker = null;
    hands.clear();
    lockWorlds(true);
    waiting = false;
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
    lockWorlds(true);
    waiting = true;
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
      waiting = false;
      lockWorlds(false);
      goTo(place);
      if (!calm) loose.enter();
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
    waiting = false;
    loose.setBody(null);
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
    picked = true;
    showLook();
    build();
  }
  const askThumbs = (): void => {
    for (const { look, small } of buttons) void thumbs.ask(small, () => youScene(look));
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
  pick('#place', PLACES, place, goTo);
  nextButton.addEventListener('click', () => tear(loose.cols / 2, loose.height / 2));
  lockWorlds(true);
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
    render();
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
    const act: Record<string, () => void> = { p: photo, n: () => tear(loose.cols / 2, loose.height / 2), r: () => canRecord() && void record(), f: full };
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

  await loadFont(youScene(preset).look.font, '');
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
