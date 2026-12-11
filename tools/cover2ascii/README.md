# cover2ascii

Turns a square image (an album cover, a poster, a photo) into a looping,
animated ASCII clip for vertical video: 1080x1920 MP4, plus an optional GIF.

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

Options: `--seconds` (loop length, default 6), `--fps` (30), `--font-size`
(13, smaller is finer), `--glow` (0.2), `--seed`, and `--still frame.png` to
write a single preview frame instead of a video.

Near-uniform images (such as an all-black cover) become a sparse field of
slowly shimmering dust instead of noise.

## Copyright

Don't commit cover art or renders made from it. This folder's `.gitignore`
ignores images and videos so they stay local.
