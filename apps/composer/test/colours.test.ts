import { describe, expect, it } from 'vitest';
import css from '../src/base.css?raw';
import { COLOURS, coloursFrom } from '../src/colours';

/** The colours one rule sets, such as { chrome: '#1b1b1b' }. */
const rule = (selector: string): Record<string, string> => {
  const at = css.indexOf(`${selector} {`);
  if (at < 0) throw new Error(`base.css has no rule for ${selector}`);
  const body = css.slice(at, css.indexOf('}', at));
  return Object.fromEntries([...body.matchAll(/--([\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [name!, value!]));
};
const grey = rule(':root');
const sets = Object.keys(COLOURS).map((name) => ({
  name,
  own: name === 'grey' ? grey : rule(`:root[data-colours='${name}']`),
}));

/** How bright a colour is, as WCAG counts it. */
const light = (hex: string): number => {
  const long = hex.length === 4 ? [...hex.slice(1)].map((c) => c + c).join('') : hex.slice(1);
  const [r, g, b] = [0, 2, 4].map((i) => {
    const v = parseInt(long.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const contrast = (a: string, b: string): number => {
  const [low, high] = [light(a), light(b)].sort((x, y) => x - y);
  return (high! + 0.05) / (low! + 0.05);
};

it('falls back to grey for a name it does not know', () => {
  expect(coloursFrom('phosphor')).toBe('phosphor');
  for (const name of [undefined, null, '', 'pink', 'toString']) expect(coloursFrom(name)).toBe('grey');
});

describe.each(sets)('$name', ({ own }) => {
  it('sets every colour, so none is left over from grey', () => {
    const missing = Object.keys(grey).filter((name) => /^(#|transparent)/.test(grey[name]!) && !(name in own));
    expect(missing).toEqual([]);
  });

  it('keeps text readable', () => {
    const pairs = [
      ['text', 'chrome'],
      ['text', 'desk'],
      ['text', 'raised'],
      ['text', 'hover'],
      ['soft', 'desk'],
      ['quiet', 'chrome'],
      ['quiet', 'sunken'],
      ['on-block', 'block'],
      ['on-block', 'block-hover'],
    ];
    const poor = pairs.filter(([a, b]) => contrast(own[a!]!, own[b!]!) < 4.5);
    expect(poor).toEqual([]);
  });

  it('shows where a slider and a switch stand', () => {
    expect(contrast(own.mark!, own.track!)).toBeGreaterThan(3);
    expect(contrast(own.mark!, own.chrome!)).toBeGreaterThan(3);
  });
});
