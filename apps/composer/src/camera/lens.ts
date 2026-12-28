import type { ImageLike } from '@ascii-scene-studio/elements';
import type { Point } from './hands';
import type { Mask, Tracker } from './tracker';

/** Frames are shrunk to this many pixels on their long side. Enough to find fingers, and quick. */
const SIDE = 640;

const WANTED: MediaStreamConstraints = {
  video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 }, facingMode: 'user' },
  audio: false,
};

/**
 * Makes everything around the person see-through, or with `rest` the person.
 * The mask may have another size than the picture.
 */
export function cutOut(picture: { width: number; height: number; data: Uint8ClampedArray }, mask: Mask, rest = false): void {
  const { width, height, data } = picture;
  for (let y = 0; y < height; y++) {
    const row = Math.min(mask.height - 1, Math.floor(((y + 0.5) * mask.height) / height)) * mask.width;
    for (let x = 0; x < width; x++) {
      const person = mask.alpha[row + Math.min(mask.width - 1, Math.floor(((x + 0.5) * mask.width) / width))]!;
      data[(y * width + x) * 4 + 3] = rest ? 255 - person : person;
    }
  }
}

const blank = (): ImageLike => ({ width: 0, height: 0, data: new Uint8ClampedArray(0), version: 0 });

function show(image: ImageLike, { width, height }: { width: number; height: number }, data: Uint8ClampedArray): void {
  Object.assign(image, { width, height, data, version: (image.version ?? 0) + 1 });
}

/**
 * The live camera, as a picture that a scene can show. It's turned around like
 * a mirror. With a tracker, only the person is in it. A frame then waits for its
 * own mask, so the edge fits even when someone moves fast.
 */
export class Lens {
  readonly image: ImageLike = blank();
  /** Everything but the person. Only kept up to date when `needsRoom` is on. */
  readonly room: ImageLike = blank();
  needsRoom = false;
  tracker: Tracker | null = null;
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
    if (this.tracker && !free) return;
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
    if (free) void this.look(free, frame);
    else show(this.image, frame, frame.data);
  }

  stop(): void {
    this.stopped = true;
    for (const track of this.stream.getTracks()) track.stop();
    this.video.srcObject = null;
  }

  private async look(tracker: Tracker, frame: ImageData): Promise<void> {
    try {
      const { hands, mask } = await tracker.look(this.canvas.transferToImageBitmap());
      if (this.stopped) return;
      this.onHands(hands);
      if (!mask) return;
      if (this.needsRoom) {
        const room = { width: frame.width, height: frame.height, data: frame.data.slice() };
        cutOut(room, mask, true);
        show(this.room, room, room.data);
      }
      cutOut(frame, mask);
      show(this.image, frame, frame.data);
    } catch (e) {
      if (!this.stopped) this.onTrouble(e);
    }
  }
}
