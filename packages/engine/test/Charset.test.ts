import { describe, expect, it } from 'vitest';
import { Charset } from '../src/grid/Charset';

describe('Charset', () => {
  it('reserves index 0 for the empty glyph', () => {
    const cs = new Charset();
    expect(cs.indexOf(' ')).toBe(0);
    expect(cs.size).toBe(1);
  });

  it('dedupes and keeps insertion order', () => {
    const cs = new Charset('abca');
    expect(cs.toArray()).toEqual([' ', 'a', 'b', 'c']);
    expect(cs.indexOf('c')).toBe(3);
  });

  it('counts by code point, so block characters work', () => {
    const cs = new Charset('░▒▓█');
    expect(cs.size).toBe(5);
    expect(cs.charAt(4)).toBe('█');
  });

  it('bumps the version only when a character is new', () => {
    const cs = new Charset('ab');
    const v = cs.version;
    cs.ensure('a');
    expect(cs.version).toBe(v);
    expect(cs.ensure('z')).toBe(3);
    expect(cs.version).toBe(v + 1);
  });

  it('returns -1 and a space for unknown lookups', () => {
    const cs = new Charset();
    expect(cs.indexOf('q')).toBe(-1);
    expect(cs.charAt(99)).toBe(' ');
  });
});
