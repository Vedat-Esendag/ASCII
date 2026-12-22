import type { ImageLike } from '@ascii-scene-studio/elements';

/** Video frames are shrunk to this many pixels on their long side. Enough for the finest grid, and fast. */
const FRAME_SIDE = 960;

/** A still picture is kept at up to this size, so fine grids and close crops stay sharp. */
const STILL_SIDE = 2400;

const shrink = (w: number, h: number, side: number): [number, number] => {
  const scale = Math.min(1, side / Math.max(w, h));
  return [Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale))];
};

/** Reads a picture file. Turned photos come out the right way up. */
export async function decodeStill(blob: Blob): Promise<{ image: ImageLike; original: ImageBitmap }> {
  const full = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  const [w, h] = shrink(full.width, full.height, STILL_SIDE);
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('2D canvas is not available');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(full, 0, 0, w, h);
  full.close();
  const { data } = ctx.getImageData(0, 0, w, h);
  return { image: { width: w, height: h, data }, original: canvas.transferToImageBitmap() };
}

/**
 * A video file or a camera, shown as a picture. The picture is one ImageLike
 * whose pixels are replaced as frames arrive. Its `version` changes each time,
 * so picture layers sample again without the scene being rebuilt.
 */
export class FrameSource {
  /** The picture the scene reads. Its pixels change as the video plays. */
  readonly image: ImageLike = { width: 0, height: 0, data: new Uint8ClampedArray(0), version: 0 };
  readonly video: HTMLVideoElement;

  private readonly canvas = new OffscreenCanvas(1, 1);
  private readonly ctx: OffscreenCanvasRenderingContext2D;
  private lastTime = -1;

  private constructor(
    video: HTMLVideoElement,
    private readonly mirrored: boolean,
    private readonly release: () => void,
  ) {
    this.video = video;
    const ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('2D canvas is not available');
    this.ctx = ctx;
  }

  static async fromFile(file: Blob): Promise<FrameSource> {
    const url = URL.createObjectURL(file);
    const video = player();
    video.loop = true;
    video.src = url;
    try {
      await ready(video);
      if (!Number.isFinite(video.duration)) await findLength(video);
    } catch {
      URL.revokeObjectURL(url);
      throw new Error("this browser can't play that video. Try an MP4 file");
    }
    const source = new FrameSource(video, false, () => URL.revokeObjectURL(url));
    source.capture(true);
    return source;
  }

  static async fromCamera(): Promise<FrameSource> {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
      audio: false,
    });
    const video = player();
    video.srcObject = stream;
    await ready(video);
    await video.play();
    const source = new FrameSource(video, true, () => stream.getTracks().forEach((t) => t.stop()));
    source.capture(true);
    return source;
  }

  /** True for a video file, which can be rewound. A camera can't. */
  get isFile(): boolean {
    return this.video.srcObject === null;
  }

  get duration(): number {
    return this.isFile ? this.video.duration : 0;
  }

  /** Copies the current frame into the picture, if it's a new one. */
  capture(force = false): boolean {
    const v = this.video;
    if (v.readyState < 2 || v.videoWidth === 0) return false;
    if (!force && v.currentTime === this.lastTime) return false;
    this.lastTime = v.currentTime;

    const [w, h] = shrink(v.videoWidth, v.videoHeight, FRAME_SIDE);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.ctx.setTransform(this.mirrored ? -1 : 1, 0, 0, 1, this.mirrored ? w : 0, 0);
    this.ctx.drawImage(v, 0, 0, w, h);

    this.image.width = w;
    this.image.height = h;
    this.image.data = this.ctx.getImageData(0, 0, w, h).data;
    this.image.version = (this.image.version ?? 0) + 1;
    return true;
  }

  /** Goes to a moment in a video file, wrapping past its end, and captures that frame. */
  async seek(time: number): Promise<void> {
    if (!this.isFile) {
      this.capture(true);
      return;
    }
    // Just before the end: some browsers show nothing at the exact end.
    const target = Math.min(time % this.duration, Math.max(0, this.duration - 0.01));
    if (Math.abs(this.video.currentTime - target) > 1e-3) {
      await new Promise<void>((resolve) => {
        const done = (): void => {
          clearTimeout(late);
          this.video.removeEventListener('seeked', done);
          resolve();
        };
        // A damaged file may never answer. Use the frame that's there.
        const late = setTimeout(done, 3000);
        this.video.addEventListener('seeked', done);
        this.video.currentTime = target;
      });
    }
    this.capture(true);
  }

  /** A copy of the current frame as a picture file. */
  async still(): Promise<Blob> {
    this.capture(true);
    return this.canvas.convertToBlob({ type: 'image/png' });
  }

  dispose(): void {
    this.video.pause();
    this.release();
    this.video.removeAttribute('src');
    this.video.srcObject = null;
  }
}

function player(): HTMLVideoElement {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  return video;
}

function ready(video: HTMLVideoElement): Promise<void> {
  return new Promise((resolve, reject) => {
    if (video.readyState >= 2) resolve();
    video.addEventListener('loadeddata', () => resolve(), { once: true });
    video.addEventListener('error', () => reject(new Error('unreadable')), { once: true });
  });
}

/** Recordings made in a browser often don't say how long they are. Jumping far ahead makes the browser find out. */
async function findLength(video: HTMLVideoElement): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const late = setTimeout(() => reject(new Error('no length')), 8000);
    video.addEventListener('durationchange', () => {
      if (!Number.isFinite(video.duration)) return;
      clearTimeout(late);
      resolve();
    });
    video.currentTime = 1e7;
  });
  video.currentTime = 0;
}
