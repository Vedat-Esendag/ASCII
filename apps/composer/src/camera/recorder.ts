/** What browsers can record, best first. MP4 plays everywhere, so it comes before WebM. */
const TYPES = ['video/mp4;codecs=avc1.640033', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];

export const canRecord = (): boolean => typeof MediaRecorder !== 'undefined' && TYPES.some((t) => MediaRecorder.isTypeSupported(t));

/** Records what a canvas shows, as it happens. */
export class Recorder {
  private readonly recorder: MediaRecorder;
  private readonly parts: Blob[] = [];
  readonly startedAt = performance.now();

  constructor(canvas: HTMLCanvasElement) {
    const mimeType = TYPES.find((t) => MediaRecorder.isTypeSupported(t));
    // Characters are all fine edges, which need far more data than ordinary video.
    this.recorder = new MediaRecorder(canvas.captureStream(60), { mimeType, videoBitsPerSecond: 24_000_000 });
    this.recorder.addEventListener('dataavailable', (e) => this.parts.push(e.data));
    this.recorder.start(1000);
  }

  stop(): Promise<{ blob: Blob; extension: string }> {
    return new Promise((resolve) => {
      this.recorder.addEventListener('stop', () => {
        const type = this.recorder.mimeType.split(';')[0]!;
        for (const track of this.recorder.stream.getTracks()) track.stop();
        resolve({ blob: new Blob(this.parts, { type }), extension: type === 'video/mp4' ? 'mp4' : 'webm' });
      });
      this.recorder.stop();
    });
  }
}
