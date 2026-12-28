import { describe, expect, it } from 'vitest';
import { CharGrid, type RGB, type Tick } from '@ascii-scene-studio/engine';
import { emptyPaint, packPaint, paintLayer, resizePaint, unpackPaint, type Paint } from '../src/paint';

const tick: Tick = { time: 0, dt: 1 / 60, frame: 0 };
const black: RGB = { r: 0, g: 0, b: 0 };
const green: RGB = { r: 0, g: 1, b: 0 };

const cellsOf = (paint: Paint): [number, number][] =>
  [...paint.marks.keys()].map((i) => [i % paint.cols, Math.floor(i / paint.cols)]);

describe('paint', () => {
  it('starts with no marks at the given size', () => {
    const p = emptyPaint(12, 4);
    expect(p.cols).toBe(12);
    expect(p.rows).toBe(4);
    expect(p.marks.size).toBe(0);
  });

  it('draws marks at their cells and leaves the rest of the grid alone', () => {
    const paint: Paint = {
      cols: 10,
      rows: 5,
      marks: new Map([
        [2 * 10 + 3, { ch: 'A', color: '#ff0000' }],
        [4 * 10 + 6, { ch: 'B', color: '#00ff00' }],
      ]),
    };
    const grid = new CharGrid(10, 5);
    grid.set(0, 0, 'z', green);
    const before = grid.get(0, 0);

    paintLayer(paint, black)(grid, tick);

    const mark = grid.get(3, 2)!;
    expect(mark.char).toBe('A');
    expect(mark.color.r).toBeGreaterThan(0.9);
    expect(mark.color.g).toBeLessThan(0.1);
    expect(grid.get(6, 4)!.char).toBe('B');
    expect(grid.get(6, 4)!.color.g).toBeGreaterThan(0.9);
    expect(grid.get(0, 0)).toEqual(before);
    expect(grid.get(1, 1)!.char).toBe(' ');
  });

  it('keeps the drawing in place when the number of columns changes', () => {
    const paint: Paint = { cols: 10, rows: 5, marks: new Map([[2 * 10 + 3, { ch: 'A', color: '#ff0000' }]]) };

    const wider = resizePaint(paint, 20, 5);
    expect(cellsOf(wider)).toEqual([
      [6, 2],
      [7, 2],
    ]);
    const narrower = resizePaint(paint, 5, 5);
    expect(cellsOf(narrower)).toEqual([[1, 2]]);

    const grid = new CharGrid(20, 5);
    paintLayer(paint, black)(grid, tick);
    expect(grid.get(6, 2)!.char).toBe('A');
    expect(grid.get(7, 2)!.char).toBe('A');
    expect(grid.get(3, 2)!.char).toBe(' ');
  });

  it('keeps the marks when the grid is made finer and then coarser again', () => {
    const paint: Paint = {
      cols: 10,
      rows: 5,
      marks: new Map([
        [1 * 10 + 4, { ch: 'x', color: '#123456' }],
        [3 * 10 + 8, { ch: '#', color: '#abcdef' }],
      ]),
    };
    const back = resizePaint(resizePaint(paint, 30, 15), 10, 5);
    expect([...back.marks.entries()]).toEqual([...paint.marks.entries()]);
  });

  it('packs marks into runs and unpacks them unchanged', () => {
    const paint: Paint = {
      cols: 12,
      rows: 3,
      marks: new Map([
        [0, { ch: 'h', color: '#ffffff' }],
        [1, { ch: 'i', color: '#ffffff' }],
        [20, { ch: '#', color: '#000000' }],
      ]),
    };
    const packed = packPaint(paint);
    expect(packed.runs.length).toBe(2);
    expect([...unpackPaint(JSON.parse(JSON.stringify(packed))).marks.entries()]).toEqual([...paint.marks.entries()]);
  });
});
