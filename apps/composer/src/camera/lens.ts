import type { ImageLike } from '@ascii-scene-studio/elements';
import type { Point } from './hands';
import type { Mask, Tracker } from './tracker';

/** Frames are shrunk to this many pixels on their long side. Enough to find fingers, and quick. */
const SIDE = 640;

const WANTED: MediaStreamConstraints = {
  video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 }, facingMode: 'user' },
  audio: false,
};

/** Makes everything around the person see-through. The mask may have another size than the picture. */
export function cutOut(picture: { width: number; height: number; data: Uint8ClampedArray }, mask: Mask): void {
  const { width, height, data } = picture;
  for (let y = 0; y < height; y++) {
    const row = Math.min(mask.height - 1, Math.floor(((y + 0.5) * mask.height) / height)) * mask.width;
    for (let x = 0; x < width; x++) {
      data[(y * width + x) * 4 + 3] = mask.alpha[row + Math.min(mask.width - 1, Math.floor(((x + 0.5) * mask.width) / width))]!;
    }
  }
}

/**
 * The live camera, as a picture that a scene can show. It's turned around like
 * a mirror. When the person is cut out, a frame only shows once its own mask
 * is there, so the edge fits even when someone moves fast.
 */
export class Lens {
  readonly image: ImageLike = { width: 0, height: 0, data: new Uint8ClampedArray(0), version: 0 };
  tracker: Tracker | null = null;
  /** Show only the person. */
  alone = false;
  onHands: (hands: Point[][]) => void = () => {};
  onTrouble: (e: unknown) => void = () => {};

  private readonly canvas = new OffscreenCanvas(1, 1);
  private readonly ctx: OffscreenCanvasRenderingContext2D;
  private lastTime = -1;
  private stopped = false;

  private constructor(
    private readonly video: HTMLVideoElement,
    private readonly stream: MediaStream,
  ) {
    const ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('2D canvas is not available');
    this.ctx = ctx;
  }

  static async open(): Promise<Lens> {
    const stream = await navigator.mediaDevices.getUserMedia(WANTED);
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    await video.play();
    const lens = new Lens(video, stream);
    lens.capture();
    return lens;
  }

  /** Runs `fn` when the camera goes away, for example because it was unplugged. */
  onEnd(fn: () => void): void {
    this.stream.getVideoTracks()[0]?.addEventListener('ended', fn);
  }

  /** Looks for a new frame. Call it as often as you like. */
  capture(): void {
    const v = this.video;
    if (this.stopped || v.readyState < 2 || v.videoWidth === 0 || v.currentTime === this.lastTime) return;
    const free = this.tracker && !this.tracker.busy ? this.tracker : null;
    const waits = this.alone && this.tracker !== null;
    if (waits && !free) return;
    this.lastTime = v.currentTime;

    const scale = Math.min(1, SIDE / Math.max(v.videoWidth, v.videoHeight));
    const width = Math.round(v.videoWidth * scale);
    const height = Math.round(v.videoHeight * scale);
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    this.ctx.setTransform(-1, 0, 0, 1, width, 0);
    this.ctx.drawImage(v, 0, 0, width, height);
    const frame = this.ctx.getImageData(0, 0, width, height);
    if (!waits) this.show(frame);
    if (free) void this.look(free, frame, waits);
  }

  stop(): void {
    this.stopped = true;
    for (const track of this.stream.getTracks()) track.stop();
    this.video.srcObject = null;
  }

  private show(frame: ImageData): void {
    this.image.width = frame.width;
    this.image.height = frame.height;
    this.image.data = frame.data;
    this.image.version = (this.image.version ?? 0) + 1;
  }

  private async look(tracker: Tracker, frame: ImageData, waits: boolean): Promise<void> {
    try {
      const { hands, mask } = await tracker.look(this.canvas.transferToImageBitmap(), waits);
      if (this.stopped) return;
      this.onHands(hands);
      if (waits) {
        if (mask) cutOut(frame, mask);
        this.show(frame);
      }
    } catch (e) {
      if (!this.stopped) this.onTrouble(e);
    }
  }
}
