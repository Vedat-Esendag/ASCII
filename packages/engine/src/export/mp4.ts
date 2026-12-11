import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import { OfflineRenderer, type DrawScene } from './offline';
import { frameCount, tickFor } from './timing';

export interface ExportOptions {
  draw: DrawScene;
  /** Pixel size. Default 1080×1920 (9:16 for Shorts and TikTok). */
  width?: number;
  height?: number;
  /** Frames per second. Default 30. */
  fps?: number;
  /** Seconds. Default 10. */
  duration?: number;
  /** Video bitrate in bits per second. Default 8 Mbps. */
  bitrate?: number;
  /** Runs before each frame, with that frame's time. Use it to seek a video source. */
  beforeFrame?: (time: number) => Promise<void> | void;
  onProgress?: (done: number, total: number) => void;
}

/**
 * Renders every frame at its exact time and encodes it to H.264 in an MP4
 * container, entirely in the browser. Needs WebCodecs (Chrome, Edge, Safari 16.4+).
 */
export async function exportMp4(options: ExportOptions): Promise<Blob> {
  const width = options.width ?? 1080;
  const height = options.height ?? 1920;
  const fps = options.fps ?? 30;
  const total = frameCount(options.duration ?? 10, fps);
  const bitrate = options.bitrate ?? 8_000_000;

  if (typeof VideoEncoder === 'undefined') {
    throw new Error('This browser cannot encode video (WebCodecs is missing). Try Chrome or Edge.');
  }
  const config: VideoEncoderConfig = {
    codec: 'avc1.640028', // H.264 High, level 4.0: fits 1080×1920 at 30 fps
    width,
    height,
    bitrate,
    framerate: fps,
  };
  const support = await VideoEncoder.isConfigSupported(config);
  if (!support.supported) throw new Error('This browser cannot encode H.264 video at this size.');

  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: { codec: 'avc', width, height },
    fastStart: 'in-memory',
  });

  let failure: unknown = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (e) => {
      failure = e;
    },
  });
  encoder.configure(config);

  const renderer = new OfflineRenderer(width, height);
  try {
    const frameDuration = 1_000_000 / fps; // microseconds
    for (let i = 0; i < total; i++) {
      if (failure) throw failure;
      const tick = tickFor(i, fps);
      await options.beforeFrame?.(tick.time);
      renderer.render(options.draw, tick);
      const frame = new VideoFrame(renderer.canvas as unknown as CanvasImageSource, {
        timestamp: i * frameDuration,
        duration: frameDuration,
      });
      encoder.encode(frame, { keyFrame: i % (fps * 2) === 0 });
      frame.close();
      // Don't let the encoder fall far behind the renderer.
      while (encoder.encodeQueueSize > 4) await new Promise((r) => setTimeout(r, 0));
      options.onProgress?.(i + 1, total);
    }
    await encoder.flush();
    if (failure) throw failure;
    muxer.finalize();
    return new Blob([muxer.target.buffer], { type: 'video/mp4' });
  } finally {
    encoder.close();
    renderer.dispose();
  }
}
