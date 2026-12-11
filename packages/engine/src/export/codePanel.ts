import type { CharGrid, RGB } from '../grid/CharGrid';
import { hex } from '../grid/color';

export interface CodePanel {
  /** Source code to scroll. Lines are split at newlines and wrapped to the panel width. */
  text: string;
  /** Lines per second. */
  speed: number;
  /** Share of the grid height the panel takes, 0.1 to 0.5. */
  height: number;
}

/** Splits text into lines of at most `cols` characters. Newlines start a new line. */
export function wrapCode(text: string, cols: number): string[] {
  const width = Math.max(1, Math.floor(cols));
  const out: string[] = [];
  for (const raw of text.split('\n')) {
    if (raw.length === 0) {
      out.push('');
      continue;
    }
    for (let i = 0; i < raw.length; i += width) out.push(raw.slice(i, i + width));
  }
  return out.length > 0 ? out : [''];
}

const TEXT: RGB = hex('#9fb3d1');
const RULE: RGB = hex('#3b4a63');

/**
 * Draws a code panel along the bottom of the grid. It blanks the area first and
 * then scrolls the code upward. Drawn at depth 0, so it sits in front of the scene.
 */
export function drawCodePanel(grid: CharGrid, panel: CodePanel, time: number): void {
  const rows = Math.max(3, Math.floor(grid.rows * panel.height));
  const top = grid.rows - rows;
  for (let y = top; y < grid.rows; y++) {
    for (let x = 0; x < grid.cols; x++) grid.set(x, y, ' ', TEXT, 0, 0);
  }
  for (let x = 0; x < grid.cols; x++) grid.set(x, top, '-', RULE, 1, 0);

  const lines = wrapCode(panel.text, grid.cols - 4);
  const offset = Math.floor(time * panel.speed);
  for (let r = 1; r < rows; r++) {
    const line = lines[(offset + r) % lines.length] ?? '';
    grid.text(2, top + r, line, TEXT, 0.9, 0);
  }
}
