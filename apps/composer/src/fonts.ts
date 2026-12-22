import '@fontsource-variable/jetbrains-mono/index.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/700.css';
import '@fontsource/courier-prime/400.css';
import '@fontsource/courier-prime/700.css';
import '@fontsource/vt323/400.css';
import { measureGlyphs, type GlyphSource } from '@ascii-scene-studio/engine';
import type { Letterer } from '@ascii-scene-studio/elements';

/** Fonts come with the page, so nothing is fetched from anyone else, and a preview matches its export. */
const FAMILIES: Record<string, string> = {
  'JetBrains Mono': '"JetBrains Mono Variable"',
  'IBM Plex Mono': '"IBM Plex Mono"',
  'Courier Prime': '"Courier Prime"',
  VT323: 'VT323',
};
export const FONT_NAMES = Object.keys(FAMILIES);

export const fontFamily = (name: string): string =>
  `${FAMILIES[name] ?? FAMILIES['JetBrains Mono']}, "JetBrains Mono Variable", ui-monospace, Menlo, Consolas, monospace`;

const measured = new Map<string, GlyphSource>();

/** Measures characters in a font. Kept per font, until {@link loadFont} brings in new letters. */
export function glyphsFor(name: string, weight: number): GlyphSource {
  const key = `${name}|${weight}`;
  let source = measured.get(key);
  if (!source) measured.set(key, (source = measureGlyphs(fontFamily(name), weight)));
  return source;
}

const loaded = new Set<string>();

/**
 * Loads the parts of a font that a text needs. Fonts are split by alphabet,
 * so letters such as ş or ж arrive separately. Returns true when something
 * new came in, and characters have to be drawn again.
 */
export async function loadFont(name: string, text: string): Promise<boolean> {
  // Letters outside plain ASCII decide which extra parts are needed.
  const extra = [...new Set(text)].filter((c) => c > '~').sort().join('');
  const key = `${name}|${extra}`;
  if (loaded.has(key)) return false;
  loaded.add(key);
  const faces = await Promise.all(
    [300, 400, 500, 700, 800].map((w) => document.fonts.load(`${w} 20px ${fontFamily(name)}`, `Ag#${extra}`).catch(() => [])),
  );
  if (faces.every((f) => f.length === 0)) return false;
  for (const k of measured.keys()) if (k.startsWith(`${name}|`)) measured.delete(k);
  return true;
}

/** Draws big lettering for text layers. */
export const lettererFor =
  (name: string): Letterer =>
  (text, area) => {
    const canvas = new OffscreenCanvas(area.width, area.height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('2D canvas is not available');
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `${area.weight} ${area.size}px ${fontFamily(name)}`;
    const lines = text.split('\n');
    lines.forEach((line, i) => ctx.fillText(line, area.x, area.y + (i - (lines.length - 1) / 2) * area.size * 1.05));
    const { data } = ctx.getImageData(0, 0, area.width, area.height);
    return Float32Array.from({ length: area.width * area.height }, (_, i) => data[i * 4 + 3]! / 255);
  };
