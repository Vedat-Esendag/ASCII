import type { Point } from './hands';

/** How much of each pixel belongs to the person, 0..255. */
export interface Mask {
  width: number;
  height: number;
  alpha: Uint8Array;
}

/** What was found in one frame. Places are shares of its width and height, 0..1. */
export interface Seen {
  /** 21 points per hand, in MediaPipe's order. */
  hands: Point[][];
  mask: Mask | null;
}

export type TrackerAsk = { type: 'start'; models: string } | { type: 'look'; frame: ImageBitmap; cutOut: boolean };
export type TrackerAnswer = { type: 'ready' } | { type: 'seen'; seen: Seen } | { type: 'failed'; reason: string };

/** Talks to the worker that finds hands and people. Looks at one frame at a time. */
export class Tracker {
  private waiting: { resolve: (seen: Seen) => void; reject: (e: Error) => void } | null = null;

  private constructor(private readonly worker: Worker) {}

  /** Loads the models. They come from the same place as the page. */
  static start(): Promise<Tracker> {
    const worker = new Worker(new URL('./tracker.worker.ts', import.meta.url), { type: 'module' });
    const tracker = new Tracker(worker);
    return new Promise((resolve, reject) => {
      let ready = false;
      const fail = (reason: string): void => {
        const error = new Error(reason);
        if (!ready) worker.terminate();
        reject(error);
        tracker.waiting?.reject(error);
        tracker.waiting = null;
      };
      worker.addEventListener('error', (e) => fail(e.message || 'the worker stopped'));
      worker.addEventListener('message', ({ data }: MessageEvent<TrackerAnswer>) => {
        if (data.type === 'ready') {
          ready = true;
          resolve(tracker);
        } else if (data.type === 'failed') fail(data.reason);
        else {
          tracker.waiting?.resolve(data.seen);
          tracker.waiting = null;
        }
      });
      const models = new URL(`${import.meta.env.BASE_URL}models/`, location.href).href;
      worker.postMessage({ type: 'start', models } satisfies TrackerAsk);
    });
  }

  get busy(): boolean {
    return this.waiting !== null;
  }

  /** Finds hands in a frame, and with `cutOut` also the person. Takes the frame away. */
  look(frame: ImageBitmap, cutOut: boolean): Promise<Seen> {
    return new Promise((resolve, reject) => {
      this.waiting = { resolve, reject };
      this.worker.postMessage({ type: 'look', frame, cutOut } satisfies TrackerAsk, [frame]);
    });
  }

  stop(): void {
    this.waiting?.reject(new Error('stopped'));
    this.waiting = null;
    this.worker.terminate();
  }
}
