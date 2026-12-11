# ASCII Scene Studio

Living ASCII scenes: animated, colored text art rendered on the GPU.

> Status: **Phase 1, engine core.** The renderer and a test pattern work. Scenes, the composer and Shorts export come in later phases. See the [issues](../../issues) for the plan.

## What it is

Two layers that work together:

- **The engine** (`packages/engine`): a character grid, a WebGL2 glyph renderer with a glow pass, and a fixed-step clock. It works without the composer, so developers can use it directly.
- **The composer** (`apps/composer`): a web page where anyone stacks elements as layers, tunes them with sliders, and exports a vertical Short. It is planned for Phase 5.

## Run it

Requires Node.js 20 or newer and a browser with WebGL2.

```bash
npm install
npm run dev        # http://localhost:5173
```

Keys on the test pattern: `G` glow, `↑` / `↓` glow strength, `[` / `]` cell size, `space` pause, `F` fullscreen, `H` hide the panel.

## Develop

```bash
npm run typecheck  # TypeScript, strict mode
npm test           # Vitest unit tests
npm run build      # production build into apps/composer/dist
npm run check      # all of the above
```

## Layout

```
packages/engine/src/
  grid/      Charset, CharGrid, colors
  clock/     fixed-step Clock, FPS meter
  render/    GlyphAtlas, WebGL2 Renderer, shaders
  Stage.ts   canvas, clock and renderer wired together
apps/composer/   the web page
```

## License

MIT. See [LICENSE](LICENSE).
