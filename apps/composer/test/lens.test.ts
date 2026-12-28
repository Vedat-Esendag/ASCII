import { describe, expect, it } from 'vitest';
import { cutOut } from '../src/camera/lens';

const picture = (width: number, height: number) => {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i++) data[i] = (i * 37) % 256;
  return { width, height, data };
};

const colours = (data: Uint8ClampedArray): number[] => {
  const out: number[] = [];
  for (let i = 0; i < data.length; i += 4) out.push(data[i]!, data[i + 1]!, data[i + 2]!);
  return out;
};

describe('cutOut', () => {
  it('can keep everything but the person', () => {
    const pic = picture(2, 1);
    cutOut(pic, { width: 2, height: 1, alpha: Uint8Array.from([0, 200]) }, true);
    expect([pic.data[3], pic.data[7]]).toEqual([255, 55]);
  });

  it('keeps the mask alpha for a mask of the same size', () => {
    const pic = picture(4, 2);
    const mask = { width: 4, height: 2, alpha: Uint8Array.from([0, 10, 20, 30, 40, 50, 60, 255]) };
    cutOut(pic, mask);
    const alpha = Array.from({ length: 8 }, (_, i) => pic.data[i * 4 + 3]);
    expect(alpha).toEqual([0, 10, 20, 30, 40, 50, 60, 255]);
  });

  it('stretches a mask of half the size over the picture', () => {
    const pic = picture(4, 4);
    const mask = { width: 2, height: 2, alpha: Uint8Array.from([0, 100, 200, 255]) };
    cutOut(pic, mask);
    const grid: number[][] = [];
    for (let y = 0; y < 4; y++) {
      const row: number[] = [];
      for (let x = 0; x < 4; x++) row.push(pic.data[(y * 4 + x) * 4 + 3]!);
      grid.push(row);
    }
    expect(grid).toEqual([
      [0, 0, 100, 100],
      [0, 0, 100, 100],
      [200, 200, 255, 255],
      [200, 200, 255, 255],
    ]);
  });

  it('leaves the colours alone', () => {
    const sameSize = picture(4, 2);
    const before = colours(sameSize.data);
    cutOut(sameSize, { width: 4, height: 2, alpha: new Uint8Array(8).fill(128) });
    expect(colours(sameSize.data)).toEqual(before);

    const halfSize = picture(4, 4);
    const beforeHalf = colours(halfSize.data);
    cutOut(halfSize, { width: 2, height: 2, alpha: new Uint8Array([1, 2, 3, 4]) });
    expect(colours(halfSize.data)).toEqual(beforeHalf);
  });
});
