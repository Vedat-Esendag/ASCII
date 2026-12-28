# Write your own effect

An element is one thing that draws on the grid, such as snow or a moon. You write a function and a list of settings. The studio puts it in the Add menu and makes the sliders.

## Draw it

This one makes lanterns that rise and swing. It would live in `packages/elements/src/lanterns.ts`:

```ts
import { flatShapes, hex, type GlyphSource } from '@ascii-scene-studio/engine';
import { Light } from './light';
import { rnd, wrap, type Element } from './util';

export function lanterns({ count = 24, color = '#ffb454' } = {}, glyphs: GlyphSource = flatShapes): Element {
  const c = hex(color);
  const light = new Light(glyphs);

  return (grid, { time }) => {
    light.begin(grid);
    for (let i = 0; i < count; i++) {
      const x = rnd(i) + 0.02 * Math.sin(time + i);
      const y = wrap(rnd(i + 100) - time * (0.04 + 0.05 * rnd(i + 200)), 1.2) - 0.1;
      light.glow(x * grid.cols, y * grid.rows, grid.rows * 0.06, c, 1);
    }
    light.end(grid);
  };
}
```

**A frame depends only on the time.** Work everything out from `tick.time`. Don't use `Math.random()`, the date, or anything remembered from the frame before, because exports and the timeline ask for frames in any order. `rnd(n)` gives a number from 0 to 1 that is always the same for the same `n`.

**Sizes follow the grid.** A picture can be 40 or 300 characters wide, so measure in shares of `grid.cols` and `grid.rows`. A cell is 3 wide and 5 tall; multiply distances across by `CELL_ASPECT` (0.6) to keep circles round.

## Ways to draw

| Use | For |
| --- | --- |
| `Light` | Things that shine: stars, fire, aurora. Light from several sources adds up, and each cell gets a character with the right amount of ink. |
| `Sketch` | Things with an outline: a moon, a mountain. You fill in 15 small tones per cell, and it finds the character with that shape. |
| `still(draw)` | Things that never change. They are drawn once and then copied. |
| `grid.set(x, y, char, color, brightness)` | Placing one character yourself. |
| `grid.fill(x, y, color, alpha)` | The colour behind a character. |

`glyphs` measures the ink of the current font. Pass it on to `Light` and `Sketch`, so the effect still looks right when someone changes the font.

## Describe it

Add a definition to `packages/elements/src/builtin.ts`:

```ts
export const lanternsDef = defineElement({
  id: 'lanterns',
  name: 'Lanterns',
  settings: {
    count: num('Lanterns', 24, 0, 200, 1),
    color: color('Colour', '#ffb454'),
  },
  create: (s, ctx) => lanterns({ count: n(s, 'count'), color: c(s, 'color') }, ctx.glyphs),
});
```

Settings can be `num`, `color`, `choice`, `toggle` or `text`. `group` puts some of them under a heading, and `when` shows one only if another has a certain value. They are checked before `create` runs: numbers stay in their range, and a wrong type is refused.

## Loops and sound

You don't have to make an effect repeat. Near the end of a loop, the scene fades its beginning in over it.

While a song plays, `tick.level` holds its loudness from 0 to 1. Without one it's undefined, so write `tick.level ?? 0`.

## Test it

`packages/elements/test/effects.test.ts` finds every effect by itself. It checks that yours draws something, gives the same frame for the same moment, copes with any grid size, loops without a jump, and has no setting that does nothing.

```bash
npm run check
```

## Put it in a scene

```json
{
  "format": "ascii-scene",
  "version": 2,
  "name": "Lantern night",
  "board": { "cols": 160, "aspect": 1.7778 },
  "loop": 8,
  "layers": [
    { "element": "starfield" },
    { "element": "lanterns", "settings": { "count": 40 } }
  ]
}
```

Save it in `scenes/` and the studio offers it as a starting point. Anything you leave out gets its default. Layers can also have an `opacity`, a `blend` (`normal` or `add`) and `visible`.
