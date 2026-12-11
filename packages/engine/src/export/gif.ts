import { applyPalette, GIFEncoder, quantize } from 'gifenc';
import { OfflineRenderer, type DrawScene } from './offline';
import { frameCount, tickFor } from './timing';

export interface GifOptions {
  draw: DrawScene;
  /** Output size. Default 360×640, which keeps the file small. */
  width?: number;
  height?: number;
  /** Frames per second. Default 12. */
  fps?: number;
  /** Seconds. Default 5. */
  duration?: number;
  /** Runs before each frame, with that frame's time. Use it to seek a video source. */
  beforeFrame?: (time: number) => Promise<void> | void;
  onProgress?: (done: number, total: number) => void;
}

/** Renders an animated GIF. GIF has 256 colors per frame, so it's smaller and grainier than MP4. */
export async function exportGif(options: GifOptions): Promise<Blob> {
  const width = options.width ?? 360;
  const height = options.height ?? 640;
  const fps = options.fps ?? 12;
  const total = frameCount(options.duration ?? 5, fps);
  const renderer = new OfflineRenderer(width, height);
  const gif = GIFEncoder();
  try {
    for (let i = 0; i < total; i++) {
      const tick = tickFor(i, fps);
      await options.beforeFrame?.(tick.time);
      renderer.render(options.draw, tick);
      const rgba = renderer.pixels();
      const palette = quantize(rgba, 256);
      const index = applyPalette(rgba, palette);
      gif.writeFrame(index, width, height, { palette, delay: Math.round(1000 / fps) });
      options.onProgress?.(i + 1, total);
      await new Promise((r) => setTimeout(r, 0));
    }
    gif.finish();
    return new Blob([gif.bytes() as BlobPart], { type: 'image/gif' });
  } finally {
    renderer.dispose();
  }
}
