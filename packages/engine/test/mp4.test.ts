import { describe, expect, it } from 'vitest';
import { bitrateFor, codecFor, even } from '../src/export/mp4';

describe('even', () => {
  it('rounds to the nearest even size', () => {
    expect(even(640)).toBe(640);
    expect(even(641)).toBe(642);
    expect(even(1079.4)).toBe(1080);
  });

  it('never goes below 2', () => {
    expect(even(0)).toBe(2);
    expect(even(1)).toBe(2);
  });
});

describe('bitrateFor', () => {
  it('scales with the picture and the frame rate', () => {
    expect(bitrateFor(1920, 1080, 30)).toBe(14_929_920);
    expect(bitrateFor(1920, 1080, 60)).toBeGreaterThan(bitrateFor(1920, 1080, 30));
  });

  it('stays between 4 and 60 megabits per second', () => {
    expect(bitrateFor(64, 64, 15)).toBe(4_000_000);
    expect(bitrateFor(7680, 4320, 60)).toBe(60_000_000);
  });
});

describe('codecFor', () => {
  it('picks the lowest H.264 level that fits the size and speed', () => {
    expect(codecFor(1920, 1080, 30)).toBe('avc1.640028');
    expect(codecFor(1920, 1080, 60)).toBe('avc1.64002a');
    expect(codecFor(3840, 2160, 30)).toBe('avc1.640033');
  });

  it('uses a High profile string for small pictures', () => {
    expect(codecFor(320, 240, 30)).toBe('avc1.640028');
  });
});
