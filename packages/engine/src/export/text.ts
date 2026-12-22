import type { CharGrid } from '../grid/CharGrid';

/** The grid as plain text. Trailing spaces are dropped, and blank rows stay. */
export function gridToText(grid: CharGrid): string {
  const lines: string[] = [];
  for (let y = 0; y < grid.rows; y++) {
    let line = '';
    for (let x = 0; x < grid.cols; x++) line += grid.charset.charAt(glyphAt(grid, y * grid.cols + x));
    lines.push(line.trimEnd());
  }
  return lines.join('\n') + '\n';
}

const glyphAt = (grid: CharGrid, i: number): number => grid.cells[i * 4]! | (grid.cells[i * 4 + 1]! << 8);

/** The colour a character is drawn in, as three bytes. */
export function inkAt(grid: CharGrid, i: number): [number, number, number] {
  const b = grid.cells[i * 4 + 2]! / 255;
  return [0, 1, 2].map((k) => Math.round(grid.colors[i * 4 + k]! * b)) as [number, number, number];
}

/** The grid with 24-bit colour codes, for a terminal: `cat art.ans`. */
export function gridToAnsi(grid: CharGrid): string {
  const esc = '\u001b[';
  let out = '';
  for (let y = 0; y < grid.rows; y++) {
    let ink = '';
    let fill = '';
    for (let x = 0; x < grid.cols; x++) {
      const i = y * grid.cols + x;
      const alpha = grid.fills[i * 4 + 3]! / 255;
      const back = [0, 1, 2].map((k) => Math.round(grid.fills[i * 4 + k]! * alpha));
      const nextFill = Math.max(...back) > 8 ? `48;2;${back.join(';')}` : '49';
      if (nextFill !== fill) out += `${esc}${(fill = nextFill)}m`;
      const g = glyphAt(grid, i);
      if (g !== 0) {
        const nextInk = `38;2;${inkAt(grid, i).join(';')}`;
        if (nextInk !== ink) out += `${esc}${(ink = nextInk)}m`;
      }
      out += grid.charset.charAt(g);
    }
    out += `${esc}0m\n`;
  }
  return out;
}
