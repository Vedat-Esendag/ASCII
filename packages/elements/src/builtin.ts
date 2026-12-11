import { aurora } from './aurora';
import { moon } from './moon';
import { fireflies } from './fireflies';
import { photo } from './photo';
import { rain } from './rain';
import { snow } from './snow';
import { starfield } from './starfield';
import { plasma, tunnel, matrix, sparks, waves } from './motion';
import { asciiImage } from './convert';
import { choice, color, defineElement, num, text, toggle, type Settings } from './registry';

// Settings are checked by resolveSettings before these run, so the casts are safe.
const n = (s: Settings, key: string): number => s[key] as number;
const c = (s: Settings, key: string): string => s[key] as string;

export const starfieldDef = defineElement({
  id: 'starfield',
  name: 'Starfield',
  settings: {
    count: num('Stars', 180, 0, 1000, 1),
    depth: num('Depth', 0.92, 0, 1),
    twinkle: num('Twinkle speed', 1, 0, 4, 0.05),
    color: color('Color', '#e8f4ff'),
  },
  create: (s) =>
    starfield({
      count: Math.round(n(s, 'count')),
      depth: n(s, 'depth'),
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
    depth: num('Depth', 0.05, 0, 1),
    color: color('Color', '#f4f8ff'),
  },
  create: (s) =>
    snow({
      amount: Math.round(n(s, 'amount')),
      wind: n(s, 'wind'),
      speed: n(s, 'speed'),
      depth: n(s, 'depth'),
      color: c(s, 'color'),
    }),
});

export const auroraDef = defineElement({
  id: 'aurora',
  name: 'Aurora',
  settings: {
    colorA: color('Low color', '#3dffb0'),
    colorB: color('High color', '#9d7bff'),
    height: num('Height', 0.5, 0, 1),
    speed: num('Speed', 1, 0, 4, 0.05),
    intensity: num('Brightness', 1.6, 0, 3, 0.05),
    depth: num('Depth', 0.8, 0, 1),
  },
  create: (s) =>
    aurora({
      colorA: c(s, 'colorA'),
      colorB: c(s, 'colorB'),
      height: n(s, 'height'),
      speed: n(s, 'speed'),
      intensity: n(s, 'intensity'),
      depth: n(s, 'depth'),
    }),
});

export const photoDef = defineElement({
  id: 'photo',
  name: 'Photo',
  settings: {
    contrast: num('Contrast', 1, 0.2, 3, 0.05),
    alive: num('Shimmer', 0.4, 0, 1, 0.05),
    colorMix: num('Photo colors', 1, 0, 1, 0.05),
    tint: color('Tint', '#ffffff'),
    depth: num('Depth', 0.5, 0, 1),
  },
  create: (s, ctx) => {
    const name = ctx.layerAsset;
    const image = name !== undefined ? ctx.assets[name] : undefined;
    if (!image) return () => {}; // no image supplied: the layer draws nothing
    return photo(image, {
      contrast: n(s, 'contrast'),
      alive: n(s, 'alive'),
      colorMix: n(s, 'colorMix'),
      tint: c(s, 'tint'),
      depth: n(s, 'depth'),
    });
  },
});

export const rainDef = defineElement({
  id: 'rain',
  name: 'Rain',
  settings: {
    amount: num('Streaks', 220, 0, 1000, 1),
    speed: num('Fall speed', 22, 0, 60, 0.5),
    slant: num('Slant', 3, -10, 10, 0.1),
    depth: num('Depth', 0.1, 0, 1),
    color: color('Color', '#b8dcff'),
  },
  create: (s) =>
    rain({
      amount: Math.round(n(s, 'amount')),
      speed: n(s, 'speed'),
      slant: n(s, 'slant'),
      depth: n(s, 'depth'),
      color: c(s, 'color'),
    }),
});

export const firefliesDef = defineElement({
  id: 'fireflies',
  name: 'Fireflies',
  settings: {
    count: num('Fireflies', 40, 0, 300, 1),
    blink: num('Blink speed', 1, 0, 4, 0.05),
    depth: num('Depth', 0.6, 0, 1),
    color: color('Color', '#d6ff7a'),
  },
  create: (s) =>
    fireflies({
      count: Math.round(n(s, 'count')),
      blink: n(s, 'blink'),
      depth: n(s, 'depth'),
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
    color: color('Color', '#d8cfb4'),
    depth: num('Depth', 0.7, 0, 1),
  },
  create: (s) =>
    moon({
      x: n(s, 'x'),
      y: n(s, 'y'),
      radius: n(s, 'radius'),
      color: c(s, 'color'),
      depth: n(s, 'depth'),
    }),
});

export const plasmaDef = defineElement({
  id: 'plasma',
  name: 'Plasma',
  settings: {
    scale: num('Wave size', 0.12, 0.02, 0.5, 0.01),
    speed: num('Speed', 0.6, 0, 4),
    colorA: color('Color A', '#7cffb2'),
    colorB: color('Color B', '#ffb454'),
    depth: num('Depth', 0.4, 0, 1),
  },
  create: (s) =>
    plasma({
      scale: n(s, 'scale'),
      speed: n(s, 'speed'),
      colorA: c(s, 'colorA'),
      colorB: c(s, 'colorB'),
      depth: n(s, 'depth'),
    }),
});

export const tunnelDef = defineElement({
  id: 'tunnel',
  name: 'Tunnel',
  settings: {
    rings: num('Rings', 8, 1, 30, 1),
    speed: num('Speed', 1.2, 0, 6),
    color: color('Color', '#7cffb2'),
    depth: num('Depth', 0.4, 0, 1),
  },
  create: (s) =>
    tunnel({ rings: n(s, 'rings'), speed: n(s, 'speed'), color: c(s, 'color'), depth: n(s, 'depth') }),
});

export const matrixDef = defineElement({
  id: 'matrix',
  name: 'Matrix',
  settings: {
    speed: num('Speed', 14, 0, 60, 0.5),
    trail: num('Trail length', 16, 4, 40, 1),
    color: color('Color', '#7cffb2'),
    depth: num('Depth', 0.5, 0, 1),
  },
  create: (s) =>
    matrix({ speed: n(s, 'speed'), trail: n(s, 'trail'), color: c(s, 'color'), depth: n(s, 'depth') }),
});

export const sparksDef = defineElement({
  id: 'sparks',
  name: 'Embers',
  settings: {
    amount: num('Embers', 140, 0, 600, 1),
    rate: num('Rise rate', 1, 0, 5, 0.05),
    hot: color('Hot', '#ffb454'),
    cool: color('Cool', '#ff5a3c'),
    depth: num('Depth', 0.3, 0, 1),
  },
  create: (s) =>
    sparks({
      amount: Math.round(n(s, 'amount')),
      rate: n(s, 'rate'),
      hot: c(s, 'hot'),
      cool: c(s, 'cool'),
      depth: n(s, 'depth'),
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
    depth: num('Depth', 0.6, 0, 1),
  },
  create: (s) =>
    waves({
      speed: n(s, 'speed'),
      level: n(s, 'level'),
      near: c(s, 'near'),
      far: c(s, 'far'),
      depth: n(s, 'depth'),
    }),
});

const CHARACTER_SETS: Record<string, string> = {
  Classic: ' .:-=+*#%@',
  Light: ' .·:;+',
  Blocks: ' ░▒▓█',
  Letters: ' .oO0@',
  Dots: ' ·•●',
  Binary: ' 01',
};

export const asciiImageDef = defineElement({
  id: 'ascii-image',
  name: 'Convert image',
  settings: {
    characters: choice('Characters', 'Classic', [...Object.keys(CHARACTER_SETS), 'Custom']),
    custom: text('Your characters', ' .:-=+*#', 24),
    contrast: num('Contrast', 1, 0.2, 3, 0.05),
    brightness: num('Brightness', 0, -0.5, 0.5, 0.01),
    invert: toggle('Invert', false),
    colors: choice('Colour', 'original', ['original', 'mono']),
    monoColor: color('Mono colour', '#7cffb2'),
    edges: num('Edges', 0, 0, 1, 0.05),
    dither: toggle('Dither', false),
    depth: num('Depth', 0.5, 0, 1),
  },
  create: (s, ctx) => {
    const name = ctx.layerAsset;
    const image = name !== undefined ? ctx.assets[name] : undefined;
    if (!image) return () => {};
    const chosen = c(s, 'characters');
    const ramp = chosen === 'Custom' ? c(s, 'custom') : (CHARACTER_SETS[chosen] ?? CHARACTER_SETS.Classic!);
    return asciiImage(image, {
      ramp,
      contrast: n(s, 'contrast'),
      brightness: n(s, 'brightness'),
      invert: n(s, 'invert') === 1,
      colors: c(s, 'colors') === 'mono' ? 'mono' : 'original',
      monoColor: c(s, 'monoColor'),
      edges: n(s, 'edges'),
      dither: n(s, 'dither') === 1,
      depth: n(s, 'depth'),
    });
  },
});
