# cover2ascii

Turns a square image (an album cover, a poster, a photo) into a looping,
animated ASCII clip for vertical video: 1080x1920 MP4, plus an optional GIF.
A motion spec makes the image itself come alive: a heart beats, a record
spins, fire flickers and throws embers, clouds drift, a figure breathes.

The look: coloured, light, fine characters on black. Edge-aware glyphs
(`/ \ | -`) trace outlines, a small ramp of light glyphs (` .·:;!+*`) fills
tones, and a soft glow keeps colours readable. Motion is subtle and loops
seamlessly: per-character shimmer, a band of light drifting across, a gentle
wave, and a rippling reflection under the image. Title text sits at the top.

## Use

Needs Python 3, `numpy`, `Pillow` and `ffmpeg`.

```sh
python3 tools/cover2ascii/cover2ascii.py cover.png out.mp4 \
  --title "Album name" --subtitle "Artist · 2007" --gif out.gif
```

Add `--motion spec.json` to bring the image to life (see below).

Options: `--seconds` (loop length, default 8), `--fps` (30), `--font-size`
(8, smaller is finer), `--weight` (JetBrains Mono weight, default Regular),
`--glow` (0.3), `--detail` (local contrast, 1.4), `--gamma` (tone curve, 0.7),
`--vmin` (lowest glyph brightness, 0.62), `--shape 1` (experimental: pick
glyphs by shape), `--seed`, and `--still frame.png` to
write a single preview frame instead of a video.

`--light` and `--wave` set the drifting light band and the gentle wave.

## Motion specs

A spec is JSON: `{"effects": [...]}`, with optional `"crop"` and `"fill"`.
Coordinates are 0..1 from the top left. Each effect works inside a region,
`{"ellipse": [cx, cy, rx, ry]}` or `{"rect": [x0, y0, x1, y1]}`, with a soft
`"feather"` edge and optional `"exclude"` regions. Every effect loops.

| effect | what it does |
| --- | --- |
| `transform` | scale (`"pulse": "beat"` for a heartbeat), rotate, `spin` (turns per loop), translate (`orbit` for a float) |
| `flow` | looping noise warp: water, clouds, fire, breathing; `bias` adds drift |
| `pin` | puts original pixels back on top, e.g. a sticker over a spinning disc |
| `glow`, `flicker` | brightness pulse, irregular fire or candle light |
| `sweep` | a band of light moving across (a gleam) |
| `particles` | soft dots that `rise`, `fall`, `float` or `twinkle` |

### Readable text

ASCII blurs small lettering, so a spec can redraw a cover's text. Each entry
in `"text"` has `"lines"`, a `"box"` and a `"color"`:

- `"mode": "draw"` erases the box (or fills it with `"bg"`) and paints the
  text as solid character strokes over the grid. Letters need about six rows
  to read, so make the box at least 0.06 tall.
- `"mode": "type"` writes one real character per cell, for small captions.

Examples are in `examples/`: `readable-title.json`, `heartbeat.json`, `spinning-record.json`, `fire.json`.

Near-uniform images (such as an all-black cover) become a sparse field of
slowly shimmering dust instead of noise.

## Copyright

Don't commit cover art or renders made from it. This folder's `.gitignore`
ignores images and videos so they stay local.
