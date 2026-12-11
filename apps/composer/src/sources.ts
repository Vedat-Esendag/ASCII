import type { ImageLike } from '@ascii-scene-studio/elements';

/** Frames are shrunk to this width before sampling, so ASCII stays fast. */
const FRAME_WIDTH = 360;

/**
 * A video file or a webcam, shown as the picture. The picture is one ImageLike
 * whose pixels are replaced as frames arrive; `version` changes each time, so
 * photo layers resample without the scene being rebuilt.
 */
export class FrameSource {
  /** The picture the scene reads. Its pixels change as the video plays. */
  readonly image: ImageLike = { width: 0, height: 0, data: new Uint8ClampedArray(0), version: 0 };

  private readonly canvas = new OffscreenCanvas(1, 1);
  private readonly ctx: OffscreenCanvasRenderingContext2D;
  private lastTime = -1;

  constructor(
    private readonly video: HTMLVideoElement,
    private readonly mirrored: () => boolean,
  ) {
    const ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('2D canvas is not available');
    this.ctx = ctx;
  }

  /** True when the source is a finite video file (not a webcam), so it can be seeked. */
  get isFile(): boolean {
    return Number.isFinite(this.video.duration) && this.video.duration > 0;
  }

  /**
   * Copies the current video frame into the picture. Skips the copy when the
   * video hasn't moved on, unless `force` is set (used when seeking for export).
   */
  capture(force = false): boolean {
    const v = this.video;
    if (v.readyState < 2 || v.videoWidth === 0) return false;
    if (!force && v.currentTime === this.lastTime) return false;
    this.lastTime = v.currentTime;

    const scale = Math.min(1, FRAME_WIDTH / v.videoWidth);
    const w = Math.max(1, Math.round(v.videoWidth * scale));
    const h = Math.max(1, Math.round(v.videoHeight * scale));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.ctx.save();
    if (this.mirrored()) {
      this.ctx.translate(w, 0);
      this.ctx.scale(-1, 1);
    }
    this.ctx.drawImage(v, 0, 0, w, h);
    this.ctx.restore();

    const pixels = this.ctx.getImageData(0, 0, w, h);
    this.image.width = w;
    this.image.height = h;
    this.image.data = pixels.data;
    this.image.version = (this.image.version ?? 0) + 1;
    return true;
  }

  /** Seeks a video file to `time` (looping over its length) and captures that frame. */
  async seek(time: number): Promise<void> {
    if (!this.isFile) return;
    const target = time % this.video.duration;
    if (Math.abs(this.video.currentTime - target) > 1e-3) {
      await new Promise<void>((resolve) => {
        this.video.addEventListener('seeked', () => resolve(), { once: true });
        this.video.currentTime = target;
      });
    }
    this.capture(true);
  }
}
