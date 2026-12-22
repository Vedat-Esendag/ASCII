import { applyPalette, GIFEncoder, quantize } from 'gifenc';
import { OfflineRenderer, type PictureOptions } from './offline';
import { frameCount, tickFor, type ClipOptions } from './timing';

export type GifOptions = PictureOptions & ClipOptions;

/**
 * Renders an animated GIF. GIF has 256 colors per frame and counts time in
 * hundredths of a second, so it's bigger and rougher than MP4.
 */
export async function exportGif(options: GifOptions): Promise<Blob> {
  // Delays are whole hundredths, so only rates like 10, 12.5, 20 and 25 play at the right speed.
  const delay = Math.max(2, Math.round(100 / (options.fps ?? 12.5)));
  const fps = 100 / delay;
  const total = frameCount(options.duration ?? 5, fps);
  const renderer = new OfflineRenderer(options);
  const gif = GIFEncoder();
  try {
    for (let i = 0; i < total; i++) {
      options.signal?.throwIfAborted();
      const tick = tickFor(i, fps, options.loop);
      await options.beforeFrame?.(i / fps);
      renderer.render(options.draw, { ...tick, level: options.level?.(i / fps) });
      const rgba = renderer.pixels();
      const palette = quantize(rgba, 256);
      const index = applyPalette(rgba, palette);
      gif.writeFrame(index, renderer.width, renderer.height, { palette, delay: delay * 10 });
      options.onProgress?.(i + 1, total);
      await new Promise((r) => setTimeout(r, 0));
    }
    gif.finish();
    return new Blob([gif.bytes() as BlobPart], { type: 'image/gif' });
  } finally {
    renderer.dispose();
  }
}
