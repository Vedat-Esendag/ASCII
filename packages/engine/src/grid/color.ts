import type { RGB } from './CharGrid';

/** Builds a color from 0..255 channels. */
export const rgb = (r: number, g: number, b: number): RGB => ({ r: r / 255, g: g / 255, b: b / 255 });

/** Parses `#rgb` or `#rrggbb`. */
export function hex(value: string): RGB {
  let h = value.replace('#', '');
  if (h.length === 3) h = h.replace(/./g, (c) => c + c);
  if (!/^[0-9a-f]{6}$/i.test(h)) throw new Error(`Invalid hex color "${value}"`);
  const n = parseInt(h, 16);
  return rgb((n >> 16) & 255, (n >> 8) & 255, n & 255);
}

/** HSL to RGB. Hue in turns (0..1, wraps), saturation and lightness 0..1. */
export function hsl(h: number, s: number, l: number): RGB {
  h = ((h % 1) + 1) % 1;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h * 12) % 12;
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return { r: f(0), g: f(8), b: f(4) };
}

/** Linear blend between two colors. */
export const mix = (a: RGB, b: RGB, t: number): RGB => ({
  r: a.r + (b.r - a.r) * t,
  g: a.g + (b.g - a.g) * t,
  b: a.b + (b.b - a.b) * t,
});
