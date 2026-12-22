import type { Look } from './scene';
import { DEFAULT_LOOK } from './scene';
import { getElementDef, resolveSettings, type Settings } from './registry';

/** A ready-made style for a picture: settings for the picture, and for the board behind it. */
export interface LookPreset {
  name: string;
  picture: Settings;
  look: Partial<Look>;
}

const PAPER = '#f1ebdd';

export const LOOKS: LookPreset[] = [
  { name: 'Natural', picture: {}, look: {} },
  { name: 'Words', picture: { style: 'Words' }, look: {} },
  { name: 'Stipple', picture: { style: 'Dots', fill: 0.25, shading: 0.1, saturation: 1.5 }, look: { glow: 0.3 } },
  { name: 'Neon', picture: { edges: 0.97, saturation: 2.4, fill: 0, shading: 0, detail: 0 }, look: { background: '#030208', glow: 1.6 } },
  { name: 'Terminal', picture: { colors: 'One colour', ink: '#7cffb2', set: 'Classic', fill: 0.2 }, look: { background: '#020403', glow: 0.9, scanlines: 0.5, vignette: 0.6, font: 'VT323' } },
  { name: 'Sunset', picture: { colors: 'Gradient', low: '#3b1c8c', middle: '#e0457b', high: '#ffd166', fill: 0.5 }, look: { background: '#0a0414' } },
  { name: 'Ink', picture: { colors: 'One colour', ink: '#14110d', fill: 0.5, edges: 0.3, detail: 0.6 }, look: { background: PAPER, glow: 0, font: 'Courier Prime' } },
  { name: 'Newsprint', picture: { style: 'Dots', colors: 'One colour', ink: '#1a1613', fill: 0, shading: 0, detail: 0.6 }, look: { background: PAPER, glow: 0 } },
  { name: 'Pixels', picture: { style: 'Blocks', detail: 0.2 }, look: { glow: 0.15 } },
  { name: 'Blueprint', picture: { colors: 'One colour', ink: '#e4f0ff', edges: 0.98, fill: 0, shading: 0.2, detail: 0 }, look: { background: '#0c3b8c', glow: 0 } },
  { name: 'Binary', picture: { set: 'Binary', fill: 0.35 }, look: { glow: 0.8 } },
  { name: 'Arctic', picture: { colors: 'Gradient', low: '#0b2a5b', middle: '#3aa6c9', high: '#f3fdff', fill: 0.4 }, look: { background: '#020812', glow: 0.7 } },
  { name: 'Classic', picture: { set: 'Classic', colors: 'One colour', ink: '#ffffff', fill: 0, shading: 0, weights: 0 }, look: { background: '#000000', glow: 0.2, weight: 700 } },
  { name: 'Amber', picture: { colors: 'One colour', ink: '#ffa51f', set: 'Code', fill: 0.3 }, look: { background: '#0a0500', glow: 1, scanlines: 0.35, vignette: 0.5, font: 'IBM Plex Mono' } },
];

/** Settings that belong to the person's work and not to a style, so a new look leaves them alone. */
const KEPT = ['words', 'motion', 'amount', 'cycles', 'angle', 'lines', 'steady', 'invert', 'custom'];

/** Picture settings with a look applied. Everything the look doesn't mention goes back to its default. */
export function applyLook(preset: LookPreset, current: Settings = {}): Settings {
  const def = getElementDef('picture');
  const kept = Object.fromEntries(Object.entries(current).filter(([key]) => KEPT.includes(key)));
  return resolveSettings(def, { ...kept, ...preset.picture });
}

/** The board settings that go with a look. */
export const boardLook = (preset: LookPreset): Look => ({ ...DEFAULT_LOOK, ...preset.look });

/** The look that a picture has right now, if it's exactly one of the ready-made ones. */
export function findLook(settings: Settings, look: Look | null): LookPreset | undefined {
  return LOOKS.find((preset) => {
    const want = applyLook(preset, settings);
    if (Object.keys(want).some((key) => want[key] !== settings[key])) return false;
    const board = boardLook(preset);
    return !look || (Object.keys(board) as (keyof Look)[]).every((key) => board[key] === look[key]);
  });
}
