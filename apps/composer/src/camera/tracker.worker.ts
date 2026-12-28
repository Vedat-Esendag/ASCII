import { HandLandmarker, ImageSegmenter } from '@mediapipe/tasks-vision';
import loaderUrl from '@mediapipe/tasks-vision/vision_wasm_module_internal.js?url';
import binaryUrl from '@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url';
import type { Seen, TrackerAsk, TrackerAnswer } from './tracker';

/**
 * Finds hands, and the person, in camera frames. Runs beside the page, so
 * drawing stays smooth however long a frame takes.
 */

/**
 * Where the tracker's own code is. Each task uses up what its loader sets, and
 * a module only runs once per address, so every task needs an address of its own.
 */
const wasmFor = (task: string): { wasmLoaderPath: string; wasmBinaryPath: string } => ({
  wasmLoaderPath: `${loaderUrl}?${task}`,
  wasmBinaryPath: binaryUrl,
});
let models = '';
let hands: HandLandmarker | null = null;
let person: Promise<ImageSegmenter> | null = null;
let last = 0;

const answer = (message: TrackerAnswer, move: Transferable[] = []): void => self.postMessage(message, { transfer: move });

/** Uses the graphics card if it can, and the processor if not. */
async function withFallback<T>(make: (delegate: 'GPU' | 'CPU') => Promise<T>): Promise<T> {
  try {
    return await make('GPU');
  } catch {
    return make('CPU');
  }
}

const makeHands = (): Promise<HandLandmarker> =>
  withFallback((delegate) =>
    HandLandmarker.createFromOptions(wasmFor(`hands-${delegate}`), {
      baseOptions: { modelAssetPath: `${models}hand_landmarker.task`, delegate },
      canvas: new OffscreenCanvas(1, 1),
      runningMode: 'VIDEO',
      numHands: 2,
    }),
  );

const makePerson = (): Promise<ImageSegmenter> =>
  withFallback((delegate) =>
    ImageSegmenter.createFromOptions(wasmFor(`person-${delegate}`), {
      baseOptions: { modelAssetPath: `${models}selfie_segmenter.tflite`, delegate },
      canvas: new OffscreenCanvas(1, 1),
      runningMode: 'VIDEO',
      outputConfidenceMasks: true,
      outputCategoryMask: false,
    }),
  );

async function look(frame: ImageBitmap, cutOut: boolean): Promise<void> {
  // Each frame has to be later than the one before.
  const time = (last = Math.max(last + 1, performance.now()));
  const seen: Seen = { hands: [], mask: null };
  try {
    seen.hands = hands!.detectForVideo(frame, time).landmarks.map((points) => points.map(({ x, y }) => ({ x, y })));
    if (cutOut) {
      const segmenter = await (person ??= makePerson());
      segmenter.segmentForVideo(frame, time, (result) => {
        const mask = result.confidenceMasks?.[0];
        if (!mask) return;
        const sure = mask.getAsFloat32Array();
        const alpha = new Uint8Array(sure.length);
        // A firm edge, so there's no halo of the room around the person.
        for (let i = 0; i < sure.length; i++) alpha[i] = Math.min(255, Math.max(0, (sure[i]! - 0.35) * 850));
        seen.mask = { width: mask.width, height: mask.height, alpha };
      });
    }
  } finally {
    frame.close();
  }
  answer({ type: 'seen', seen }, seen.mask ? [seen.mask.alpha.buffer as ArrayBuffer] : []);
}

self.addEventListener('message', ({ data }: MessageEvent<TrackerAsk>) => {
  const fail = (e: unknown): void => answer({ type: 'failed', reason: e instanceof Error ? e.message : String(e) });
  if (data.type === 'start') {
    models = data.models;
    makeHands().then((made) => {
      hands = made;
      answer({ type: 'ready' });
    }, fail);
  } else look(data.frame, data.cutOut).catch(fail);
});
