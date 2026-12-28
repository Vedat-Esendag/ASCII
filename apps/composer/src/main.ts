import './style.css';
import { Preview, lettersIn } from './preview';
import { asideNames, openAside, openLink, openProject, projectFile, restore, setAside, shareLink, startAutosave } from './persist';
import { $, choices, download, fillIcons, h, hush, icon, say } from './dom';
import { COLOURS, chooseColours, currentColours, wearColours, type Colours } from './colours';
import { decodeSound } from './audio';
import { AdjustPanel, LookPanel, MotionPanel } from './panels';
import { Exporter } from './export';
import { Layers } from './layers';
import { PIECES, SAMPLES, SCENES } from './samples';
import { Start, loadSamplesOf } from './start';
import { Thumbs } from './thumbs';
import { TOOLS, Tools } from './tools';
import { View } from './view';
import { loadFont } from './fonts';
import { parseScene } from '@ascii-scene-studio/elements';
import { store } from './state';

const mac = /Mac|iPhone|iPad/.test(navigator.userAgent);
const because = (e: unknown): string => (e instanceof Error ? e.message : String(e));

// ---- What to open first ----

/** The address, then the work from last time, then a painting that shows what this is about. */
async function openFirst(start: Start): Promise<'work' | 'welcome'> {
  if (await openLink()) return 'work';
  const wanted = new URLSearchParams(location.search).get('preset')?.toLowerCase();
  const [, preset] = Object.entries({ ...PIECES, ...SCENES }).find(([name]) => name.toLowerCase() === wanted) ?? [];
  if (preset) {
    const scene = parseScene(preset);
    await loadSamplesOf(scene);
    await setAside().catch(() => {});
    store.open(scene, { fresh: true });
    history.replaceState(null, '', location.pathname);
    return 'work';
  }
  if (await restore()) return 'work';
  await start.openSample(SAMPLES[0]!, true);
  return 'welcome';
}

async function run(): Promise<void> {
  wearColours(currentColours());
  fillIcons(document);
  await loadFont(store.scene.look.font, '');

  const preview = new Preview($<HTMLCanvasElement>('#art'));
  const desk = $('#desk');
  const board = $('#board');
  const view = new View(desk, board, $<HTMLCanvasElement>('#tint'), preview);
  const thumbs = new Thumbs();

  // ---- Side panels ----

  const start = new Start({ openProject, asideNames, openAside });
  const addSong = (): void => start.pick(false, 'audio/*,video/*');
  const useVideoSound = async (): Promise<void> => {
    const asset = store.baseAsset;
    if (!asset?.blob) return;
    try {
      store.setSound(await decodeSound(asset.blob, asset.name, true));
    } catch {
      say('This video has no sound in it.');
    }
  };
  const panels = {
    look: new LookPanel($('#panel-look'), thumbs),
    adjust: new AdjustPanel($('#panel-adjust')),
    motion: new MotionPanel($('#panel-motion'), thumbs, preview, { add: addSong, useVideo: () => void useVideoSound() }),
  };
  type Tab = keyof typeof panels | 'layers';
  const showTab = (tab: Tab): void => {
    $('#side').dataset.tab = tab;
    for (const name of ['look', 'adjust', 'motion', 'layers'] as const) {
      $(`#tab-${name}`).setAttribute('aria-selected', String(name === tab));
      if (name !== 'layers') panels[name].show(name === tab);
    }
  };
  for (const name of ['look', 'adjust', 'motion', 'layers'] as const) $(`#tab-${name}`).addEventListener('click', () => showTab(name));
  const editText = (): void => {
    showTab('adjust');
    panels.adjust.focusText();
  };

  const tools = new Tools(desk, $('#rail'), $('#tool-options'), view, preview, editText);
  new Layers($('#layers'), $('#add-menu'), tools, preview, {
    addPicture: () => start.pick(true, 'image/*,video/*'),
    editText,
  });
  const exporter = new Exporter(preview);

  // Someone who selects a text wants to change it, not its look.
  let lastSelected: string | undefined;
  store.onChange(() => {
    const now = store.selected;
    if (now?.id === lastSelected) return;
    lastSelected = now?.id;
    if (now && now.element !== 'picture' && $('#side').dataset.tab === 'look') showTab('adjust');
  });

  // ---- Top bar ----

  const name = $<HTMLInputElement>('#name');
  const undo = $<HTMLButtonElement>('#undo');
  const redo = $<HTMLButtonElement>('#redo');
  const save = async (): Promise<void> => {
    try {
      download(await projectFile(), `${store.scene.name || 'ascii'}.ascii.json`);
      say('Saved the project. Open the file here to go on with it.');
    } catch (e) {
      say(`Couldn't save the project: ${because(e)}.`, 'error');
    }
  };
  const share = async (): Promise<void> => {
    try {
      const { url, complete } = await shareLink();
      await navigator.clipboard.writeText(url);
      say(complete ? 'Copied a link to this piece.' : 'Copied a link to this look. Your own pictures stay on your device, so they are not in it.');
    } catch (e) {
      say(`Couldn't make a link: ${because(e)}.`, 'error');
    }
  };
  $('#open').addEventListener('click', () => start.show());
  $('#save').addEventListener('click', () => void save());
  $('#share').addEventListener('click', () => void share());
  $('#export-open').addEventListener('click', () => exporter.show());
  undo.addEventListener('click', () => store.undo());
  redo.addEventListener('click', () => store.redo());
  name.addEventListener('input', () => {
    const next = name.value.trim() || 'Untitled';
    store.change((s) => ({ ...s, name: next }), 'name');
  });
  name.addEventListener('change', () => store.settle());
  name.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') name.blur();
  });

  // ---- Timeline ----

  const timeline = $('#timeline');
  const play = $<HTMLButtonElement>('#play');
  const scrub = $<HTMLInputElement>('#scrub');
  const clock = $('#clock');
  let scrubbing = false;
  let resume = false;
  const time = (s: number): string => (preview.length >= 60 ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : s.toFixed(1));
  const showTime = (): void => {
    const { length } = preview;
    const at = Math.min(preview.time, length);
    if (!scrubbing) scrub.value = String((at / length) * 1000);
    scrub.style.setProperty('--to', `${(Number(scrub.value) / 1000) * 100}%`);
    const text = `${time(at)} / ${time(length)} s`;
    if (clock.textContent !== text) clock.textContent = text;
  };
  play.addEventListener('click', () => preview.toggle());
  scrub.addEventListener('pointerdown', () => {
    scrubbing = true;
    resume = preview.playing;
    preview.pause();
  });
  scrub.addEventListener('input', () => {
    preview.seek((Number(scrub.value) / 1000) * preview.length);
    showTime();
  });
  const letGo = (): void => {
    if (!scrubbing) return;
    scrubbing = false;
    if (resume) preview.play();
  };
  scrub.addEventListener('pointerup', letGo);
  scrub.addEventListener('pointercancel', letGo);
  const showPlaying = (): void => {
    play.replaceChildren(icon(preview.playing ? 'pause' : 'play'));
    timeline.classList.toggle('still', !preview.moves);
  };
  preview.onChange(showPlaying);
  const tick = (): void => {
    requestAnimationFrame(tick);
    if (preview.moves && (preview.playing || scrubbing)) showTime();
  };

  // ---- Zoom, comparing and showing only the picture ----

  const zoomFit = $('#zoom-fit');
  view.onChange(() => (zoomFit.textContent = `${view.percent}%`));
  $('#zoom-in').addEventListener('click', () => view.zoomBy(1.25));
  $('#zoom-out').addEventListener('click', () => view.zoomBy(1 / 1.25));
  zoomFit.addEventListener('click', () => view.fit());

  const compare = $<HTMLButtonElement>('#compare');
  const original = $<HTMLCanvasElement>('#original');
  const showOriginal = (on: boolean): void => {
    const asset = store.baseAsset;
    original.hidden = !on || !asset;
    compare.setAttribute('aria-pressed', String(on && !!asset));
    if (!on || !asset) return;
    const dpr = window.devicePixelRatio || 1;
    original.width = Math.min(4096, Math.round(board.clientWidth * dpr));
    original.height = Math.round((original.width * board.clientHeight) / board.clientWidth);
    const ctx = original.getContext('2d')!;
    const win = view.window;
    ctx.fillStyle = store.scene.look.background;
    ctx.fillRect(0, 0, original.width, original.height);
    ctx.imageSmoothingQuality = 'high';
    if (asset.kind === 'camera') ctx.setTransform(-1, 0, 0, 1, original.width, 0);
    // The whole picture, placed so that the part in the frame lands on the artboard.
    ctx.drawImage(asset.original, (-win.x / win.w) * original.width, (-win.y / win.h) * original.height, original.width / win.w, original.height / win.h);
  };
  compare.addEventListener('pointerdown', () => showOriginal(true));
  compare.addEventListener('keydown', (e) => {
    if (e.key === ' ' || e.key === 'Enter') showOriginal(true);
  });
  for (const end of ['pointerup', 'pointerleave', 'pointercancel', 'keyup', 'blur']) compare.addEventListener(end, () => showOriginal(false));

  const presenting = (): boolean => document.body.classList.contains('present');
  const present = (on = !presenting()): void => {
    document.body.classList.toggle('present', on);
    view.fit();
    if (on) document.documentElement.requestFullscreen?.().catch(() => {});
    else if (document.fullscreenElement) void document.exitFullscreen();
    if (on) say('Click anywhere to go back.');
    else hush();
  };
  $('#present').addEventListener('click', () => present(true));
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && presenting()) present(false);
  });
  // Phones have no Escape key, and there is nothing else to press.
  desk.addEventListener(
    'pointerdown',
    (e) => {
      if (!presenting()) return;
      e.stopImmediatePropagation();
      present(false);
    },
    { capture: true },
  );

  // ---- Everything that follows the document ----

  const follow = (): void => {
    undo.disabled = !store.canUndo;
    redo.disabled = !store.canRedo;
    if (document.activeElement !== name) name.value = store.scene.name;
    document.title = `${store.scene.name}, ASCII Studio`;
    compare.disabled = !store.baseAsset;
    view.layout();
  };
  store.onChange(follow);

  // ---- Welcome ----

  const welcome = $('#welcome');
  const leave = (): void => {
    welcome.hidden = true;
  };
  $('#welcome-file').addEventListener('click', () => start.pick());
  $('#welcome-camera').addEventListener('click', () => void start.openCamera());
  $('#welcome-close').addEventListener('click', leave);

  // ---- Keyboard ----

  const help = $<HTMLDialogElement>('#help');
  $('#help-open').addEventListener('click', () => help.showModal());
  $('#start-help').addEventListener('click', () => {
    $<HTMLDialogElement>('#start').close();
    help.showModal();
  });
  $('#help-close').addEventListener('click', () => help.close());
  help.addEventListener('click', (e) => {
    if (e.target === help) help.close();
  });
  const command = mac ? '⌘' : 'Ctrl';
  const shortcuts: [string, string][] = [
    ...TOOLS.map((t): [string, string] => [t.key, t.name]),
    ['E', 'Add or take away'],
    ['[ ]', 'Smaller or bigger brush'],
    ['Space', 'Play, or hold to look around'],
    ['\\', 'Hold to see the original'],
    ['0 + -', 'Fit, zoom in, zoom out'],
    ['F', 'Only the picture'],
    ['Delete', 'Delete the layer'],
    [`${command} D`, 'Duplicate the layer'],
    [`${command} Z`, 'Undo'],
    [`${command} O`, 'Open'],
    [`${command} S`, 'Save a project file'],
    [`${command} E`, 'Export'],
  ];
  $('#shortcuts').append(...shortcuts.flatMap(([key, what]) => [h('dt', {}, key), h('dd', {}, what)]));

  const colours = choices<Colours>({
    label: 'Colours of the studio',
    options: Object.entries(COLOURS).map(([value, label]) => ({ value: value as Colours, label })),
    get: currentColours,
    set: (name) => {
      chooseColours(name);
      colours.sync();
    },
  });
  $('#colours').append(colours.el);

  // After a click, keys such as Space belong to the studio again, not to the button.
  document.addEventListener('click', (e) => {
    const button = (e.target as Element).closest('button');
    if (e.detail > 0 && button && !button.closest('dialog, [popover]')) button.blur();
  });

  let spaceAt = 0;
  let panned = false;
  desk.addEventListener('pointerdown', () => (panned = true));
  window.addEventListener('keydown', (e) => {
    const el = e.target as HTMLElement;
    const typing = el.matches('input:not([type="range"], [type="checkbox"], [type="color"]), textarea, select');
    if (document.querySelector('dialog[open]')) return;
    const key = e.key.toLowerCase();
    if (e.metaKey || e.ctrlKey) {
      const act: Record<string, () => void> = {
        z: () => (e.shiftKey ? store.redo() : store.undo()),
        y: () => store.redo(),
        s: () => void save(),
        o: () => start.show(),
        e: () => exporter.show(),
        d: () => store.selected && store.duplicate(store.selected.id),
      };
      if (!act[key] || (typing && (key === 'z' || key === 'y'))) return;
      e.preventDefault();
      act[key]();
      return;
    }
    if (typing || e.altKey) return;
    if (e.key === ' ') {
      if (el.matches('button, [role="tab"]') && !el.closest('#rail')) return; // presses the button
      e.preventDefault();
      if (e.repeat) return;
      spaceAt = performance.now();
      panned = false;
      tools.hold(true);
      return;
    }
    const tool = TOOLS.find((t) => t.key.toLowerCase() === key);
    if (tool) tools.use(tool.id);
    else if (key === 'e') tools.toggleRubber();
    else if (key === '[') tools.resize(-1);
    else if (key === ']') tools.resize(1);
    else if (key === '\\') showOriginal(true);
    else if (key === '0') view.fit();
    else if (key === '+' || key === '=') view.zoomBy(1.25);
    else if (key === '-') view.zoomBy(1 / 1.25);
    else if (key === 'f') present();
    else if (key === '?') help.showModal();
    else if (key === 'escape' && presenting()) present(false);
    else if ((key === 'delete' || key === 'backspace') && store.selected) store.remove(store.selected.id);
    else return;
    e.preventDefault();
  });
  window.addEventListener('keyup', (e) => {
    if (e.key === '\\') showOriginal(false);
    if (e.key !== ' ' || spaceAt === 0) return;
    tools.hold(false);
    // A short press plays or pauses. Holding it to move around doesn't.
    if (!panned && performance.now() - spaceAt < 350) preview.toggle();
    spaceAt = 0;
  });
  window.addEventListener('blur', () => {
    tools.hold(false);
    showOriginal(false);
  });

  // ---- Go ----

  if (matchMedia('(prefers-reduced-motion: reduce)').matches) preview.pause();
  const first = await openFirst(start);
  if (first === 'welcome') {
    welcome.hidden = false;
    // Any piece opened from here on is the person's own.
    const { scene } = store;
    const sample = store.baseAsset?.id;
    store.onChange(() => {
      if (!welcome.hidden && store.scene !== scene && store.baseAsset?.id !== sample) leave();
    });
  }
  startAutosave();
  // A link pasted into the address bar of an open studio doesn't load the page again.
  window.addEventListener('hashchange', () => void openLink());
  showTab(store.selected && store.selected.element !== 'picture' ? 'adjust' : 'look');
  follow();
  showPlaying();
  showTime();
  preview.stage.start();
  tick();
  document.documentElement.dataset.ready = 'true';
}

run().catch((e: unknown) => {
  console.error(e);
  const reason = /WebGL2/.test(because(e))
    ? 'This page draws with WebGL 2, and this browser has it turned off or missing. Try a recent Chrome, Edge, Firefox or Safari.'
    : `The studio couldn't start. ${because(e)}`;
  document.body.replaceChildren(h('p', { class: 'failed' }, reason));
});
