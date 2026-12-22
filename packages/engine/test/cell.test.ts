import { describe, expect, it } from 'vitest';
import { CELL_ASPECT, CELL_H, CELL_W, cellHeightFor, cellPixels, rowsFor } from '../src/grid/cell';

const HEIGHT = 1080;
const COLS = [40, 90, 160, 240];
const WIDTHS = [600, 1080, 1920];

describe('cell shape', () => {
  it('is 3 wide and 5 high', () => {
    expect([CELL_W, CELL_H]).toEqual([3, 5]);
    expect(CELL_ASPECT).toBeCloseTo(0.6, 10);
  });

  it('gives whole pixels in the 3 : 5 shape for any height', () => {
    for (let h = 0; h <= 60; h++) {
      const { width, height } = cellPixels(h);
      expect(Number.isInteger(width) && Number.isInteger(height)).toBe(true);
      expect(width * CELL_H).toBe(height * CELL_W);
      expect(width).toBeGreaterThanOrEqual(CELL_W);
    }
  });

  it('rounds a wanted cell height to the nearest size', () => {
    expect(cellPixels(23)).toEqual({ width: 15, height: 25 });
    expect(cellPixels(0)).toEqual({ width: 3, height: 5 });
  });

  it('keeps the grid at least as wide as the picture, and less than a cell column too wide', () => {
    for (const cols of COLS) {
      for (const width of WIDTHS) {
        const cell = cellPixels(cellHeightFor(cols, width));
        const grid = cols * cell.width;
        expect(grid >= width && grid < width + cols * CELL_W).toBe(true);
      }
    }
  });

  it('gives a grid whose shape matches the picture, within one row', () => {
    for (const cols of COLS) {
      for (const width of WIDTHS) {
        const rows = rowsFor(cols, width / HEIGHT);
        const cell = cellPixels(cellHeightFor(cols, width));
        const gridAspect = (cols * cell.width) / (rows * cell.height);
        expect(Math.abs(gridAspect / (width / HEIGHT) - 1) <= 1 / rows).toBe(true);
      }
    }
  });

  it('always has at least one row', () => {
    expect(rowsFor(1, 1000)).toBe(1);
  });
});
