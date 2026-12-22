import { aurora } from './aurora';
import { moon } from './moon';
import { fireflies } from './fireflies';
import { rain } from './rain';
import { snow } from './snow';
import { starfield } from './starfield';
import { plasma, tunnel, matrix, sparks, waves } from './motion';
import { hex } from '@ascii-scene-studio/engine';
import { paintLayer } from './paint';
import { MOTIONS, type MotionName } from './picture/motion';
import { picture, type PictureMode } from './picture/picture';
import { choice, color, defineElement, group, num, text, toggle, when, type Settings } from './registry';
import { textLayer } from './text';

// Settings are checked by resolveSettings before these run, so the casts are safe.
const n = (s: Settings, key: string): number => s[key] as number;
const c = (s: Settings, key: string): string => s[key] as string;

export const starfieldDef = defineElement({
  id: 'starfield',
  name: 'Starfield',
  settings: {
    count: num('Stars', 180, 0, 1000, 1),
    twinkle: num('Twinkle speed', 1, 0, 4, 0.05),
    color: color('Colour', '#e8f4ff'),
  },
  create: (s) =>
    starfield({
      count: Math.round(n(s, 'count')),
      twinkle: n(s, 'twinkle'),
      color: c(s, 'color'),
    }),
});

export const snowDef = defineElement({
  id: 'snow',
  name: 'Snow',
  settings: {
    amount: num('Flakes', 160, 0, 1000, 1),
    wind: num('Wind', 1.5, -10, 10, 0.1),
    speed: num('Fall speed', 4, 0, 20, 0.1),
    color: color('Colour', '#f4f8ff'),
  },
  create: (s) =>
    snow({
      amount: Math.round(n(s, 'amount')),
      wind: n(s, 'wind'),
      speed: n(s, 'speed'),
      color: c(s, 'color'),
    }),
});

export const auroraDef = defineElement({
  id: 'aurora',
  name: 'Aurora',
  settings: {
    colorA: color('Low colour', '#3dffb0'),
    colorB: color('High colour', '#9d7bff'),
    height: num('Height', 0.5, 0, 1),
    speed: num('Speed', 1, 0, 4, 0.05),
    intensity: num('Brightness', 1.6, 0, 3, 0.05),
  },
  create: (s) =>
    aurora({
      colorA: c(s, 'colorA'),
      colorB: c(s, 'colorB'),
      height: n(s, 'height'),
      speed: n(s, 'speed'),
      intensity: n(s, 'intensity'),
    }),
});

export const rainDef = defineElement({
  id: 'rain',
  name: 'Rain',
  settings: {
    amount: num('Streaks', 220, 0, 1000, 1),
    speed: num('Fall speed', 22, 0, 60, 0.5),
    slant: num('Slant', 3, -10, 10, 0.1),
    color: color('Colour', '#b8dcff'),
  },
  create: (s) =>
    rain({
      amount: Math.round(n(s, 'amount')),
      speed: n(s, 'speed'),
      slant: n(s, 'slant'),
      color: c(s, 'color'),
    }),
});

export const firefliesDef = defineElement({
  id: 'fireflies',
  name: 'Fireflies',
  settings: {
    count: num('Fireflies', 40, 0, 300, 1),
    blink: num('Blink speed', 1, 0, 4, 0.05),
    color: color('Colour', '#d6ff7a'),
  },
  create: (s) =>
    fireflies({
      count: Math.round(n(s, 'count')),
      blink: n(s, 'blink'),
      color: c(s, 'color'),
    }),
});

export const moonDef = defineElement({
  id: 'moon',
  name: 'Moon',
  settings: {
    x: num('Horizontal position', 0.8, 0, 1),
    y: num('Vertical position', 0.18, 0, 1),
    radius: num('Size', 0.07, 0.01, 0.4),
    color: color('Colour', '#d8cfb4'),
  },
  create: (s) =>
    moon({
      x: n(s, 'x'),
      y: n(s, 'y'),
      radius: n(s, 'radius'),
      color: c(s, 'color'),
    }),
});

export const plasmaDef = defineElement({
  id: 'plasma',
  name: 'Plasma',
  settings: {
    scale: num('Wave size', 0.12, 0.02, 0.5, 0.01),
    speed: num('Speed', 0.6, 0, 4),
    colorA: color('Colour A', '#7cffb2'),
    colorB: color('Colour B', '#ffb454'),
  },
  create: (s) =>
    plasma({
      scale: n(s, 'scale'),
      speed: n(s, 'speed'),
      colorA: c(s, 'colorA'),
      colorB: c(s, 'colorB'),
    }),
});

export const tunnelDef = defineElement({
  id: 'tunnel',
  name: 'Tunnel',
  settings: {
    rings: num('Rings', 8, 1, 30, 1),
    speed: num('Speed', 1.2, 0, 6),
    color: color('Colour', '#7cffb2'),
  },
  create: (s) =>
    tunnel({ rings: n(s, 'rings'), speed: n(s, 'speed'), color: c(s, 'color') }),
});

export const matrixDef = defineElement({
  id: 'matrix',
  name: 'Matrix',
  settings: {
    speed: num('Speed', 14, 0, 60, 0.5),
    trail: num('Trail length', 16, 4, 40, 1),
    color: color('Colour', '#7cffb2'),
  },
  create: (s) =>
    matrix({ speed: n(s, 'speed'), trail: n(s, 'trail'), color: c(s, 'color') }),
});

export const sparksDef = defineElement({
  id: 'sparks',
  name: 'Embers',
  settings: {
    amount: num('Embers', 140, 0, 600, 1),
    rate: num('Rise rate', 1, 0, 5, 0.05),
    hot: color('Hot', '#ffb454'),
    cool: color('Cool', '#ff5a3c'),
  },
  create: (s) =>
    sparks({
      amount: Math.round(n(s, 'amount')),
      rate: n(s, 'rate'),
      hot: c(s, 'hot'),
      cool: c(s, 'cool'),
    }),
});

export const wavesDef = defineElement({
  id: 'waves',
  name: 'Waves',
  settings: {
    speed: num('Speed', 1, 0, 4),
    level: num('Surface height', 0.55, 0.2, 0.9, 0.01),
    near: color('Near', '#2a9d8f'),
    far: color('Far', '#0b3d4f'),
  },
  create: (s) =>
    waves({
      speed: n(s, 'speed'),
      level: n(s, 'level'),
      near: c(s, 'near'),
      far: c(s, 'far'),
    }),
});

/** Characters a picture can be drawn with. Order doesn't matter: their real ink is measured. */
export const CHARACTER_SETS: Record<string, string> = {
  Full: Array.from({ length: 94 }, (_, i) => String.fromCharCode(33 + i)).join(''),
  Classic: '.:-=+*#%@',
  Letters: 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ',
  Lines: "'`.,-_~^|/\\()<>LJT7Y+=",
  Code: '{}[]()<>;:=+-*/&|!?#$%@.,',
  Numbers: '0123456789',
  Binary: '01',
  Circles: '·•●',
  Shades: '░▒▓█',
};

const MODES: Record<string, PictureMode> = { Characters: 'glyphs', Words: 'words', Blocks: 'pixels', Dots: 'braille' };

export const pictureDef = defineElement({
  id: 'picture',
  name: 'Picture',
  settings: {
    ...group('Characters', {
      style: choice('Draw with', 'Characters', Object.keys(MODES)),
      set: when('style', ['Characters'], choice('Set', 'Full', [...Object.keys(CHARACTER_SETS), 'Custom'])),
      custom: when('set', ['Custom'], text('Your characters', '.:-=+*#', 80)),
      words: when('style', ['Words'], text('Your words', 'every picture is a page of small words waiting to be read', 6000, true)),
      follow: when('style', ['Characters'], num('Follow shapes', 0.8, 0, 1)),
      variety: when('style', ['Characters'], num('Variety', 0.5, 0, 1)),
      dither: when('style', ['Characters'], num('Mix tones', 0, 0, 1)),
      weights: when('style', ['Characters', 'Words'], toggle('Light and bold letters', true)),
    }),
    ...group('Tone', {
      brightness: num('Brightness', 0, -1, 1),
      contrast: num('Contrast', 1.1, 0.2, 3),
      detail: num('Detail', 0.35, 0, 1),
      edges: num('Outlines', 0, 0, 1),
      levels: num('Auto levels', 1, 0, 1),
      invert: toggle('Invert', false),
    }),
    ...group('Colour', {
      colors: choice('Colour', 'Original', ['Original', 'One colour', 'Gradient']),
      saturation: when('colors', ['Original'], num('Saturation', 1.15, 0, 2.5)),
      ink: when('colors', ['One colour'], color('Ink', '#f2efe6')),
      low: when('colors', ['Gradient'], color('Least ink', '#3b1c8c')),
      middle: when('colors', ['Gradient'], color('Middle', '#e0457b')),
      high: when('colors', ['Gradient'], color('Most ink', '#ffd166')),
      shading: num('Shading', 0.35, 0, 1),
      fill: num('Fill', 0.6, 0, 1),
    }),
    ...group('Motion', {
      motion: choice('Motion', 'Still', [...MOTIONS]),
      amount: when('motion', MOTIONS.slice(1), num('Amount', 0.5, 0, 1)),
      cycles: when('motion', MOTIONS.slice(1), num('Speed', 1, 1, 8, 1)),
      angle: when('motion', ['Flow'], num('Direction', 0, 0, 360, 5)),
      lines: when('motion', ['Flow'], num('Bend along lines', 1, 0, 1)),
      steady: num('Hold still', 0.6, 0, 1),
    }),
  },
  create: (s, ctx) => {
    const image = ctx.layerAsset !== undefined ? ctx.assets[ctx.layerAsset] : undefined;
    if (!image) return Object.assign(() => {}, { still: true }); // no picture supplied: the layer draws nothing
    const set = c(s, 'set');
    const colors = c(s, 'colors');
    return picture(
      image,
      {
        mode: MODES[c(s, 'style')]!,
        chars: set === 'Custom' ? c(s, 'custom') || ' ' : CHARACTER_SETS[set]!,
        words: c(s, 'words'),
        weights: n(s, 'weights') === 1,
        follow: n(s, 'follow'),
        variety: n(s, 'variety'),
        dither: n(s, 'dither'),
        tone: {
          brightness: n(s, 'brightness'),
          contrast: n(s, 'contrast'),
          detail: n(s, 'detail'),
          edges: n(s, 'edges'),
          levels: n(s, 'levels'),
        },
        invert: n(s, 'invert') === 1,
        colors: colors === 'Original' ? 'original' : colors === 'Gradient' ? 'gradient' : 'one',
        saturation: n(s, 'saturation'),
        ink: hex(c(s, 'ink')),
        gradient: [hex(c(s, 'low')), hex(c(s, 'middle')), hex(c(s, 'high'))],
        shading: n(s, 'shading'),
        fill: n(s, 'fill'),
        steady: n(s, 'steady'),
        motion: {
          type: c(s, 'motion') as MotionName,
          amount: n(s, 'amount'),
          cycles: n(s, 'cycles'),
          angle: n(s, 'angle'),
          follow: n(s, 'lines'),
        },
      },
      ctx,
    );
  },
});

export const textDef = defineElement({
  id: 'text',
  name: 'Text',
  settings: {
    text: text('Text', 'HELLO', 500, true),
    size: num('Size', 10, 1, 60, 1),
    x: num('Across', 0.5, 0, 1),
    y: num('Down', 0.5, 0, 1),
    color: color('Colour', '#ffffff'),
    weight: num('Weight', 700, 300, 800, 100),
    set: choice('Built from', 'Full', Object.keys(CHARACTER_SETS)),
    fill: num('Fill', 0.6, 0, 1),
  },
  create: (s, ctx) =>
    textLayer(
      {
        text: c(s, 'text'),
        size: n(s, 'size'),
        x: n(s, 'x'),
        y: n(s, 'y'),
        color: c(s, 'color'),
        weight: n(s, 'weight'),
        chars: CHARACTER_SETS[c(s, 'set')]!,
        fill: n(s, 'fill'),
      },
      ctx.glyphs,
      ctx.letterer,
    ),
});

export const paintDef = defineElement({
  id: 'paint',
  name: 'Drawing',
  settings: {},
  create: (_s, ctx) => (ctx.paint ? paintLayer(ctx.paint, ctx.ground) : Object.assign(() => {}, { still: true })),
});
