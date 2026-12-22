import { describe, expect, it } from 'vitest';
import { CharGrid } from '../src/grid/CharGrid';
import { inkAt } from '../src/export/text';
import { packGrid, pageFor, type PageData } from '../src/export/html';

const red = { r: 1, g: 0, b: 0 };
const blue = { r: 0, g: 0, b: 1 };
const evil = '</script><script>alert(1)</script> & "x"';

function sampleGrid(): CharGrid {
  const g = new CharGrid(4, 3);
  g.text(0, 0, 'ab#', red, 1, 0.2);
  g.set(3, 1, '█', blue, 0.5, 0.4);
  g.set(2, 2, '░', { r: 0.2, g: 0.4, b: 0.6 }, 0.8, 0.1);
  g.fill(0, 0, blue, 0.75);
  g.fill(3, 2, red, 1);
  return g;
}

const decode = (text: string): Uint8Array => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
const same = (a: ArrayLike<number>, b: ArrayLike<number>): boolean =>
  a.length === b.length && Array.from(a).every((v, i) => v === b[i]);

function pageData(): PageData {
  return {
    ...packGrid(sampleGrid()),
    sheet: { image: 'data:image/png;base64,AAAA', columns: 4, width: 9, height: 15 },
    background: '#050506</style><script>x()</script>',
    glow: 0.5,
  };
}

describe('packGrid', () => {
  it('stores glyph, ink and fill of every cell so they decode back', () => {
    const g = sampleGrid();
    const packed = packGrid(g);
    const cells = decode(packed.cells);
    const inks = decode(packed.inks);
    const glyphs = Array.from({ length: g.cols * g.rows }, (_, i) => cells[i * 2]! | (cells[i * 2 + 1]! << 8));
    expect(glyphs.every((glyph, i) => glyph === g.cells[i * 4]! + (g.cells[i * 4 + 1]! << 8))).toBe(true);
    expect(glyphs.every((glyph, i) => glyph === g.charset.indexOf(g.get(i % g.cols, Math.floor(i / g.cols))!.char))).toBe(true);
    const expectedInks = Array.from({ length: g.cols * g.rows }, (_, i) => inkAt(g, i)).flat();
    expect(Array.from(inks).join() === expectedInks.join()).toBe(true);
    expect(same(decode(packed.fills), g.fills)).toBe(true);
    expect([packed.cols, packed.rows]).toEqual([4, 3]);
  });

  it('packs an empty grid to all zero glyphs', () => {
    const cells = decode(packGrid(new CharGrid(2, 2)).cells);
    expect(cells.every((b) => b === 0)).toBe(true);
  });
});

describe('pageFor', () => {
  it('escapes the title in the title element and the aria-label', () => {
    const page = pageFor(evil, pageData());
    const escaped = '&lt;/script&gt;&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;x&quot;';
    expect(page.includes(`<title>${escaped}</title>`)).toBe(true);
    expect(page.includes(`aria-label="${escaped}"`)).toBe(true);
  });

  it('keeps a title with </script> from opening a second script', () => {
    const page = pageFor(evil, pageData());
    expect(page.match(/<script/g)!.length).toBe(2);
    expect(page.match(/<\/script>/g)!.length).toBe(2);
  });

  it('keeps </script> in a data field inside the JSON block, which parses back', () => {
    const data = pageData();
    const page = pageFor('t', data);
    const start = page.indexOf('id="art">') + 'id="art">'.length;
    const json = page.slice(start, page.indexOf('</script>', start));
    expect(json.includes('</script')).toBe(false);
    expect(JSON.stringify(JSON.parse(json)) === JSON.stringify(data)).toBe(true);
  });

  it('loads nothing from outside the page', () => {
    const page = pageFor('t', pageData());
    expect(/(src|href)\s*=\s*["']?\s*(https?:)?\/\//i.test(page)).toBe(false);
    expect(/https?:\/\//i.test(page)).toBe(false);
    expect(/<link\b/i.test(page)).toBe(false);
  });

  it('has a script that is valid JavaScript', () => {
    const page = pageFor('t', pageData());
    const code = /<script>\n([\s\S]*?)\n<\/script>/.exec(page)![1]!;
    expect(() => new Function(code)).not.toThrow();
  });
});
