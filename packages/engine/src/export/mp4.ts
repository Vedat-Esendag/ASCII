import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import { OfflineRenderer, type PictureOptions } from './offline';
import { frameCount, tickFor, type ClipOptions } from './timing';

/** A soundtrack as raw samples: one array per channel, 48 kHz. */
export interface Soundtrack {
  channels: Float32Array[];
}

export type Mp4Options = PictureOptions &
  ClipOptions & {
    /** Video bitrate in bits per second. By default it follows the picture size. */
    bitrate?: number;
    /** Sound to add. It's cut to the length of the clip. */
    sound?: Soundtrack;
    /**
     * Records in real time, for sources that can't be rewound, such as a
     * webcam. Each frame carries the moment it was really drawn.
     */
    realtime?: boolean;
  };

export const SOUND_RATE = 48_000;

/** H.264 needs even sizes. */
export const even = (n: number): number => Math.max(2, Math.round(n / 2) * 2);

/** Small characters are hard to compress, so this is higher than for ordinary video. */
export const bitrateFor = (width: number, height: number, fps: number): number =>
  Math.round(Math.min(60_000_000, Math.max(4_000_000, width * height * fps * 0.24)));

/** H.264 High at the lowest level that allows the size and speed. */
export function codecFor(width: number, height: number, fps: number): string {
  const blocks = Math.ceil(width / 16) * Math.ceil(height / 16);
  const levels: [hex: string, frame: number, second: number][] = [
    ['28', 8_192, 245_760], // 4.0
    ['2a', 8_704, 522_240], // 4.2
    ['32', 22_080, 589_824], // 5.0
    ['33', 36_864, 983_040], // 5.1
    ['34', 36_864, 2_073_600], // 5.2
  ];
  const level = levels.find(([, frame, second]) => blocks <= frame && blocks * fps <= second) ?? levels[4]!;
  return `avc1.6400${level[0]}`;
}

type AudioCodec = { muxer: 'aac' | 'opus'; config: AudioEncoderConfig };

/** AAC plays everywhere, but some browsers can't write it. Opus is the fallback. */
async function pickAudioCodec(channels: number): Promise<AudioCodec | null> {
  if (typeof AudioEncoder === 'undefined') return null;
  for (const [muxer, codec] of [
    ['aac', 'mp4a.40.2'],
    ['opus', 'opus'],
  ] as const) {
    const config = { codec, sampleRate: SOUND_RATE, numberOfChannels: channels, bitrate: 160_000 };
    try {
      if ((await AudioEncoder.isConfigSupported(config)).supported) return { muxer, config };
    } catch {
      // Not known to this browser: try the next one.
    }
  }
  return null;
}

/**
 * Renders every frame at its exact time and encodes it to H.264 in an MP4
 * container, entirely in the browser. Needs WebCodecs (Chrome, Edge, Safari 16.4+).
 */
export async function exportMp4(options: Mp4Options): Promise<Blob> {
  const width = even(options.width);
  const height = even(options.height);
  const fps = options.fps ?? 30;
  const duration = options.duration ?? 10;
  const total = frameCount(duration, fps);

  if (typeof VideoEncoder === 'undefined') {
    throw new Error('This browser cannot encode video (WebCodecs is missing). Try Chrome, Edge or Safari.');
  }
  const config: VideoEncoderConfig = {
    codec: codecFor(width, height, fps),
    width,
    height,
    bitrate: options.bitrate ?? bitrateFor(width, height, fps),
    framerate: fps,
  };
  const support = await VideoEncoder.isConfigSupported(config);
  if (!support.supported) throw new Error('This browser cannot encode H.264 video at this size. Try a smaller one.');

  const sound = options.sound?.channels.length ? options.sound : undefined;
  const audio = sound ? await pickAudioCodec(sound.channels.length) : null;
  if (sound && !audio) throw new Error('This browser cannot encode sound. Remove the sound, or try Chrome.');

  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: { codec: 'avc', width, height },
    ...(sound && audio
      ? { audio: { codec: audio.muxer, numberOfChannels: sound.channels.length, sampleRate: SOUND_RATE } }
      : {}),
    fastStart: 'in-memory',
    firstTimestampBehavior: 'offset',
  });

  let failure: unknown = null;
  const error = (e: unknown): void => {
    failure ??= e;
  };
  const video = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error });
  video.configure(config);

  const renderer = new OfflineRenderer({ ...options, width, height });
  try {
    if (sound && audio) await encodeSound(sound, duration, audio.config, (c, m) => muxer.addAudioChunk(c, m), error);

    const started = performance.now();
    let last = -1;
    for (let i = 0; i < total; i++) {
      options.signal?.throwIfAborted();
      if (failure) throw failure;
      let time = i / fps;
      if (options.realtime) {
        // Wait for this frame's moment. When drawing is slow, skip ahead instead of falling behind.
        const now = (performance.now() - started) / 1000;
        if (now < time) await new Promise((r) => setTimeout(r, (time - now) * 1000));
        time = Math.max(time, (performance.now() - started) / 1000);
        if (time >= duration) break;
        i = Math.max(i, Math.floor(time * fps));
      }
      await options.beforeFrame?.(time);
      const tick = { ...tickFor(0, fps, options.loop), time: options.loop ? time % options.loop : time, frame: i };
      const canvas = renderer.render(options.draw, { ...tick, level: options.level?.(time) });
      const timestamp = Math.max(last + 1, Math.round(time * 1e6));
      const frame = new VideoFrame(canvas, { timestamp, duration: Math.round(1e6 / fps) });
      video.encode(frame, { keyFrame: i % (fps * 2) === 0 || last < 0 });
      frame.close();
      last = timestamp;
      // Don't let the encoder fall far behind the renderer.
      while (video.encodeQueueSize > 4) await new Promise((r) => setTimeout(r, 1));
      options.onProgress?.(i + 1, total);
    }
    await video.flush();
    if (failure) throw failure;
    muxer.finalize();
    return new Blob([muxer.target.buffer], { type: 'video/mp4' });
  } finally {
    if (video.state !== 'closed') video.close();
    renderer.dispose();
  }
}

async function encodeSound(
  sound: Soundtrack,
  duration: number,
  config: AudioEncoderConfig,
  output: (chunk: EncodedAudioChunk, meta?: EncodedAudioChunkMetadata) => void,
  error: (e: unknown) => void,
): Promise<void> {
  const encoder = new AudioEncoder({ output, error });
  encoder.configure(config);
  const count = sound.channels.length;
  const frames = Math.min(Math.round(duration * SOUND_RATE), sound.channels[0]!.length);
  const block = SOUND_RATE / 10;
  // A short fade at the end, so a cut song doesn't click.
  const fade = Math.min(frames, SOUND_RATE / 20);
  for (let start = 0; start < frames; start += block) {
    const size = Math.min(block, frames - start);
    const data = new Float32Array(size * count);
    for (let ch = 0; ch < count; ch++) {
      for (let i = 0; i < size; i++) {
        const left = frames - (start + i);
        data[ch * size + i] = sound.channels[ch]![start + i]! * Math.min(1, left / fade);
      }
    }
    const chunk = new AudioData({
      format: 'f32-planar',
      sampleRate: SOUND_RATE,
      numberOfFrames: size,
      numberOfChannels: count,
      timestamp: Math.round((start / SOUND_RATE) * 1e6),
      data,
    });
    encoder.encode(chunk);
    chunk.close();
  }
  await encoder.flush();
  encoder.close();
}
