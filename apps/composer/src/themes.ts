import type { RenderSettings } from '@ascii-scene-studio/engine';

/**
 * A theme is data: the page colours, the font, and the ground the scene is
 * drawn on. Scenes keep their own colours. A theme only changes the app around them.
 */
export interface Theme {
  /** Font stack for the whole page. */
  font: string;
  /** Page background. */
  bg: string;
  /** Main text colour. */
  fg: string;
  /** Secondary text colour. */
  dim: string;
  /** Main accent: buttons, headings, the selected row. */
  accent: string;
  /** The accent as "r g b", so it can be used with alpha in CSS. */
  accentRgb: string;
  /** Focus, sliders, checkboxes and hover. */
  highlight: string;
  /** Panel background, drawn over the scene. */
  panel: string;
  /** The ground behind the glyphs, in the 0..1 range the renderer uses. */
  ground: RenderSettings['background'];
}

export const THEMES: Record<string, Theme> = {
  Phosphor: {
    font: "'JetBrains Mono', ui-monospace, Menlo, Consolas, monospace",
    bg: '#020403',
    fg: '#cfe9da',
    dim: '#6f8f7c',
    accent: '#7cffb2',
    accentRgb: '124 255 178',
    highlight: '#ffb454',
    panel: 'rgb(4 10 7 / 80%)',
    ground: { r: 0.008, g: 0.014, b: 0.01 },
  },
  Graphite: {
    font: "'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif",
    bg: '#0c0d10',
    fg: '#e4e6eb',
    dim: '#8b909c',
    accent: '#8ab4ff',
    accentRgb: '138 180 255',
    highlight: '#ffd166',
    panel: 'rgb(18 20 26 / 82%)',
    ground: { r: 0.03, g: 0.034, b: 0.04 },
  },
  'Amber CRT': {
    font: "'JetBrains Mono', ui-monospace, Menlo, Consolas, monospace",
    bg: '#060300',
    fg: '#ffd9a0',
    dim: '#9a7444',
    accent: '#ffb454',
    accentRgb: '255 180 84',
    highlight: '#ffe08a',
    panel: 'rgb(16 9 2 / 80%)',
    ground: { r: 0.02, g: 0.01, b: 0 },
  },
};

/** Sets the page colours and the scene ground from a theme. */
export function applyTheme(theme: Theme, settings: { background: RenderSettings['background'] }): void {
  const style = document.documentElement.style;
  style.setProperty('--font', theme.font);
  style.setProperty('--bg', theme.bg);
  style.setProperty('--fg', theme.fg);
  style.setProperty('--dim', theme.dim);
  style.setProperty('--accent', theme.accent);
  style.setProperty('--accent-rgb', theme.accentRgb);
  style.setProperty('--amber', theme.highlight);
  style.setProperty('--panel', theme.panel);
  document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.setAttribute('content', theme.bg);
  settings.background = theme.ground;
}
