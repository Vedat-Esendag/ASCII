# Writing an element

An element is one small animated piece: snow, a moon, an aurora. You write it once, give it settings, and the composer shows sliders for those settings with no extra UI work.

## The shape

An element is a function that draws into the grid for one moment in time:

```ts
import { CharGrid, hex, type Tick } from '@ascii-scene-studio/engine';

export function sparkle({ count = 60, color = hex('#ffffff') } = {}) {
  return (grid: CharGrid, tick: Tick): void => {
    for (let i = 0; i < count; i++) {
      // Use the time, not a stored state, so the same tick always draws the same frame.
      const x = Math.floor(((i * 37) % grid.cols) + Math.sin(tick.time + i) * 2);
      const y = Math.floor(((i * 17) % grid.rows));
      grid.set(x, y, '*', color, 1, 0.5);
    }
  };
}
```

Three rules keep elements good:

- **Pure in time.** Draw from `tick.time`, never from random numbers or hidden state. Exports depend on this.
- **Depth.** `grid.set(x, y, char, color, brightness, depth)` only lands if the depth is at least as near as what's there. Use depth 0 for the front and 1 for the back.
- **Light marks.** Heavy characters (`#%@`) and solid blocks look blocky over big areas. Prefer `·:;+*` for light, moving things.

## Register it

Add a definition to `packages/elements/src/builtin.ts`. Each setting says its label, range and default, so the page can build a slider and bad input is rejected:

```ts
export const sparkleDef = defineElement({
  id: 'sparkle',
  name: 'Sparkle',
  settings: {
    count: num('Sparks', 60, 0, 500, 1),
    depth: num('Depth', 0.5, 0, 1),
    color: color('Color', '#ffffff'),
  },
  create: (s) =>
    sparkle({ count: Math.round(s.count as number), depth: s.depth as number, color: s.color as string }),
});
```

Then export it from `packages/elements/src/index.ts`.

Settings are checked before `create` runs, so `create` can trust them. Numbers are clamped to their range, and colors must be hex.

## Use it in a scene

Scenes are JSON files in `scenes/`:

```json
{
  "format": "ascii-scene",
  "version": 1,
  "name": "Sparkles",
  "layers": [{ "element": "sparkle", "settings": { "count": 120 } }]
}
```

Each layer can also set `opacity` (0 to 1), `blend` (`normal` or `add`), and `visible`.

## Test it

Add a test next to the others in `packages/elements/test/`. At minimum, check that it's deterministic and that it draws something:

```ts
const a = new CharGrid(60, 30);
const b = new CharGrid(60, 30);
sparkle({ count: 40 })(a, tick(1));
sparkle({ count: 40 })(b, tick(1));
expect(Array.from(a.cells).join()).toBe(Array.from(b.cells).join());
```

Then run `npm run check`.

## Audio

Pictures can be live. A video or webcam source sets `version` on its image each time the frame changes, so a photo layer resamples on the new frame. Still pictures leave `version` out.

When a song plays, `tick.level` holds its loudness from 0 to 1. Use it to pulse with the music, the way the photo layer does. When there's no song, `level` is undefined, so treat it as 0.
