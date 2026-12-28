# ASCII Studio

**Pictures, typed.** An editor that turns photos, videos and your camera into living ASCII art. It runs in your browser, and nothing you open is uploaded.

**[Open the studio](https://vedat-esendag.github.io/ASCII/)** or [look around the gallery](https://vedat-esendag.github.io/ASCII/gallery.html). [The version before this one](https://vedat-esendag.github.io/ASCII/classic/index.html) is still there too.

![The Starry Night drawn with moving characters, wiping from one look to the next](docs/images/hero.webp)

## What you can do

- **Start from anything.** Open a photo, a video, your camera or a blank page, or try one of five famous pictures.
- **Pick a look.** There are 14, and each one is shown on your own picture. Every setting behind them can be changed.
- **Use your own words.** A picture can be made of lyrics, a letter or a name, and you can still read them.
- **Make a still picture move.** Water, flow, ripple, sway, breathe, shimmer and glitch all end where they began, so a loop has no visible cut.
- **Change just one area.** Select the sky with the colour wand, a brush or a shape, then give it its own look and motion.
- **Add more layers.** Write big text, draw characters by hand, or add one of 12 effects: aurora, sea, moon, mountains, stars, snow, rain, fire, fireflies, matrix, plasma and tunnel.
- **Step into it.** On the [camera page](https://vedat-esendag.github.io/ASCII/camera.html) you stand in a world made of characters. You stay whole, and the world bends around you: push it, grab a piece and throw it, thrust a palm for a shock wave, or pull two fists apart to tear it open and land in the next world. Your camera picture never leaves your device.
- **Add a song.** The picture pulses with it, and the sound is saved with the video.
- **Take it with you.** Save an MP4, a GIF, a PNG, a web page whose characters react to the mouse, plain text, or coloured text for a terminal.

Undo covers every change, your work is saved in the browser as you go, and a scene can be shared as a link or a project file.

![Girl with a Pearl Earring in eight looks](docs/images/looks.webp)

![The studio, with the looks shown on the open picture](docs/images/studio.webp)

The studio is grey, so your picture is the only colour. If you like it darker, Help has the three colour sets of the old version: Phosphor, Graphite and Amber.

![The studio in Phosphor, green on black, with a winter night open](docs/images/studio-phosphor.webp)

## How a picture becomes characters

Most converters pick a character by one number: how bright that spot of the picture is. The studio compares shapes.

![A detail of the painting, the same detail split into cells of 15 tones, and the characters chosen for it](docs/images/how-it-works.webp)

1. **It measures the font.** Every character is drawn at three weights, and its ink is measured in 15 small zones, 3 across and 5 down.
2. **It reads the picture in the same zones**, after evening out the light and bringing out local detail.
3. **It picks the character whose ink is closest.** A slanted edge becomes a `/`, and light along the top of a cell becomes a `"`.
4. **It puts colour behind the characters too.** Ink covers only part of a cell, so pictures made of ink alone come out dark.
5. **It leaves alone what hasn't changed.** In a video, a cell keeps its character until another one fits clearly better. That stops the usual flicker.

What you see is what you save: the page and every export draw the same grid of characters with the same code, at any size.

## Run it yourself

You need Node.js 20 or newer.

```bash
npm ci
npm run dev      # the studio, at http://localhost:5173
npm run check    # types, tests and a production build
```

The studio is made and tested in Chrome. Other browsers need WebGL2, and WebCodecs to save a video.

## How it's built

TypeScript and WebGL2, with no interface framework.

```
packages/engine      the character grid, the renderer, the clock and all export formats
packages/elements    pictures, effects, text, drawing, masks and scene files
apps/composer        the studio, the camera page, the gallery, and the version before this one in public/classic
scenes               ready-made scenes, as JSON
tools/cover2ascii    a separate Python script that turns a square image into a looping clip
```

A scene is a small JSON file. Each frame depends only on the scene and the time, so an export comes out the same every time.

- [Write your own effect](docs/writing-an-element.md): one function and a list of settings. The studio adds the sliders.
- [The plan](docs/plan-v4.md): what was built, why, and what could come next.

## Credits

The sample pictures are in the public domain: *The Starry Night* (Vincent van Gogh, 1889), *The Great Wave* (Katsushika Hokusai, 1831), *Girl with a Pearl Earring* (Johannes Vermeer, 1665), *Wanderer above the Sea of Fog* (Caspar David Friedrich, 1818) and *Earthrise* (Bill Anders, NASA, 1968).

Matching characters by shape follows an idea from [Alex Harri's article on ASCII rendering](https://alexharri.com/blog/ascii-rendering). Hands and people are found by [MediaPipe](https://github.com/google-ai-edge/mediapipe) (Apache 2.0). It runs on your device, and its code and models are served with the page. Newer versions (1.x) send usage statistics to Google, so it's held at 0.10.35, which doesn't. Videos are written with [mp4-muxer](https://github.com/Vanilagy/mp4-muxer) and GIFs with [gifenc](https://github.com/mattdesl/gifenc). The fonts are JetBrains Mono, IBM Plex Mono, Courier Prime, VT323 and Libre Franklin, all under the SIL Open Font License.

## License

MIT. See [LICENSE](LICENSE).
