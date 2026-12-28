import { applyPalette, GIFEncoder, quantize } from 'gifenc';
import { OfflineRenderer, type PictureOptions } from './offline';
import { frameCount, framesOf, tickFor, type ClipOptions } from './timing';

export type GifOptions = PictureOptions & ClipOptions;

/**
 * Renders an animated GIF. GIF has 256 colors per frame and counts time in
 * hundredths of a second, so it's bigger and rougher than MP4.
 */
export async function exportGif(options: GifOptions): Promise<Blob> {
  // Delays are whole hundredths, so only rates like 10, 12.5, 20 and 25 play at the right speed.
  const delay = Math.max(2, Math.round(100 / (options.fps ?? 12.5)));
  const fps = 100 / delay;
  const duration = options.duration ?? 5;
  const total = frameCount(duration, fps);
  const renderer = new OfflineRenderer(options);
  const gif = GIFEncoder();
  // A frame stays on screen until the next one, so it can only be written once that one is there.
  let held: { pixels: Uint8Array; palette: number[][]; at: number } | null = null;
  const write = (until: number): void => {
    if (!held) return;
    const { pixels, palette, at } = held;
    gif.writeFrame(pixels, renderer.width, renderer.height, { palette, delay: Math.max(2, until - at) * 10 });
  };
  try {
    for await (const { index, time } of framesOf(duration, fps, options)) {
      await options.beforeFrame?.(time);
      const tick = tickFor(index, fps, options.loop, time);
      renderer.render(options.draw, { ...tick, level: options.level?.(time) });
      const rgba = renderer.pixels();
      const at = Math.round(time * 100);
      write(at);
      const palette = quantize(rgba, 256);
      held = { pixels: applyPalette(rgba, palette), palette, at };
      options.onProgress?.(index + 1, total);
      await new Promise((r) => setTimeout(r, 0));
    }
    write(total * delay);
    gif.finish();
    return new Blob([gif.bytes() as BlobPart], { type: 'image/gif' });
  } finally {
    renderer.dispose();
  }
}
