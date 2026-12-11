# ASCII Studio: image editor plan (v3)

Status: approved by Vedat on 2026-12-11 (via the project coordinator). Replaces the "scene studio" as the main workflow. Themes and scenes stay as starting points.

## The idea

Upload an image, see it as ASCII at once, then tune and edit it like a picture editor. Animate parts of it. Export it.

## Decisions (with reasons)

| # | Decision | Reason |
|---|----------|--------|
| E1 | The core is an image: one element converts a picture to ASCII, with live controls. | Vedat's "upload an image, then edit". Every later step works on this. |
| E2 | Conversion options: character ramp (presets plus custom), cell size, colour mode (original, mono, custom colour), contrast, brightness, invert, edge emphasis, dithering. | These cover the common ways a picture becomes ASCII. |
| E3 | The scene is a stack of layers. A layer is a picture, an effect, or text. Each layer can have a mask. | Layers and masks are how a picture editor works. Reuses the scene format. |
| E4 | Masks come from a brush, a rectangle, or an ellipse. A masked layer can have its own settings. | Covers "select a region and give it its own effect". |
| E5 | Undo and redo cover every change. | Expected in any editor. |
| E6 | Animation uses the element library (shimmer, wave, rain, glow, drift, and more), on the whole picture or on a mask. | Vedat's "the sky twinkles, the water ripples". Reuses what already exists. |
| E7 | Export as PNG, TXT, HTML, GIF and MP4, at a chosen size and aspect (square, 16:9, 9:16). | The export list from the coordinator. |
| E8 | A blank canvas is a source too. | Lets a person make art from nothing. |
| E9 | Each milestone ships a PR with a demo. Vedat merges. | Same as before. |

## Milestones

- **E1: Convert an image.** Image source (file, drop, paste), the converter element with its controls (E2). Demo: the same photo in three conversions.
- **E2: Layers and masks.** Layer stack with add, remove, reorder, hide. Masks from brush, rectangle and ellipse (E4). Undo and redo (E5).
- **E3: Edit by hand.** Paint and type characters. Text layers. Per-mask settings.
- **E4: Animate.** Apply library effects to a layer or to a mask (E6). Demo: water rippling, sky twinkling.
- **E5: Export.** PNG, TXT, HTML, GIF, MP4 at sizes and aspect ratios (E7). Blank canvas start (E8).

## Risks

- The scope is large. Each milestone ships on its own, so Vedat can use it before the next one lands.
- Brush and mask editing needs careful pointer handling. Tests cover the mask maths. The browser covers the feel.
- The sandbox has no camera, and software WebGL is slow. Timings are recorded but not treated as final.
