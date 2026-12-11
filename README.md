# ASCII Scene Studio

Living ASCII scenes: animated, colored text art rendered on the GPU.

**Live:** [the composer](https://vedat-esendag.github.io/ASCII/) · [the gallery](https://vedat-esendag.github.io/ASCII/gallery.html)

![A winter night scene, rendered by the engine](docs/demo.gif)

Turn a photo, such as an album cover, into a living ASCII scene that moves with a song. Or build a scene from hand-made elements: starfield, snow, aurora, moon, rain, fireflies, plasma, tunnel, matrix, embers and waves. Ten presets are ready to open. Export it as a 9:16 Short. A video or your webcam can be the picture too.

## What it is

Three layers that work together:

- **The engine** (`packages/engine`): a character grid, a WebGL2 glyph renderer with a glow pass, a fixed-step clock, and the MP4, GIF and PNG exporters. It works without the composer.
- **The elements** (`packages/elements`): hand-made animated pieces, each with settings. Scenes are JSON files that stack them as layers.
- **The composer** (`apps/composer`): a web page to build scenes. It has layers, sliders, presets, share links, photo layers, a song that pulses the scene, and exports.

To add your own element, see [docs/writing-an-element.md](docs/writing-an-element.md).

## Run it

Requires Node.js 20 or newer and a browser with WebGL2.

```bash
npm install
npm run dev        # http://localhost:5173
```

Keys: `G` glow, `↑` / `↓` glow strength, `[` / `]` cell size, `space` pause, `F` fullscreen, `H` hide the panel.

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
  export/    MP4, GIF, PNG exporters and the offline renderer
  Stage.ts   canvas, clock and renderer wired together
packages/elements/src/
  registry.ts   element definitions, settings and validation
  scene.ts      scene files: parse, build, layers
  *.ts          starfield, snow, aurora, moon, rain, fireflies, photo, and motion (plasma, tunnel, matrix, sparks, waves)
scenes/          the ten preset scenes (JSON)
apps/composer/   the web page and the gallery
tools/cover2ascii/  standalone Python tool: square image to looping ASCII clip
```

## License

MIT. See [LICENSE](LICENSE).
