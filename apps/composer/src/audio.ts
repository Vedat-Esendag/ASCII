import { SOUND_RATE, type Soundtrack } from '@ascii-scene-studio/engine';

/** Sound that plays with the picture. */
export interface Sound {
  name: string;
  /** The file it came from. */
  blob: Blob;
  /** True for a video's own sound, which the video player plays by itself. */
  fromVideo: boolean;
  /** Seconds. */
  duration: number;
  /** Raw samples at 48 kHz, one array per channel. */
  channels: Float32Array[];
  /** Loudness 0..1, {@link LEVELS} times a second. */
  levels: Float32Array;
}

/** Loudness values per second. */
export const LEVELS = 60;

/** Reads a sound file, or the sound of a video file. Fails when there's no sound in it. */
export async function decodeSound(blob: Blob, name: string, fromVideo = false): Promise<Sound> {
  const context = new OfflineAudioContext(2, 1, SOUND_RATE);
  const buffer = await context.decodeAudioData(await blob.arrayBuffer());
  const channels = Array.from({ length: Math.min(2, buffer.numberOfChannels) }, (_, i) => buffer.getChannelData(i));
  return { name, blob, fromVideo, duration: buffer.duration, channels, levels: loudness(channels) };
}

/**
 * Loudness over time, for making pictures move with music. It jumps up with a
 * beat and falls slowly, and is measured against the loudest part of the sound.
 */
export function loudness(channels: Float32Array[], rate = SOUND_RATE): Float32Array {
  const size = Math.floor(rate / LEVELS);
  const count = Math.max(1, Math.ceil((channels[0]?.length ?? 0) / size));
  const out = new Float32Array(count);
  let top = 1e-4;
  for (let i = 0; i < count; i++) {
    let sum = 0;
    let n = 0;
    for (const samples of channels) {
      const end = Math.min(samples.length, (i + 1) * size);
      for (let k = i * size; k < end; k += 4) {
        sum += samples[k]! * samples[k]!;
        n++;
      }
    }
    out[i] = Math.sqrt(sum / Math.max(1, n));
    top = Math.max(top, out[i]!);
  }
  let held = 0;
  for (let i = 0; i < count; i++) {
    const now = Math.min(1, out[i]! / top) ** 1.5;
    held = Math.max(now, held * 0.9);
    out[i] = held;
  }
  return out;
}

/** Loudness, `time` seconds after the piece started. A song that is over starts again. A video's own sound waits for the video. */
export function levelAt(sound: Sound, time: number): number {
  const at = Math.max(0, sound.fromVideo ? time : time % sound.duration) * LEVELS;
  const i = Math.floor(at);
  const a = sound.levels[i] ?? 0;
  const b = sound.levels[i + 1] ?? 0;
  return a + (b - a) * (at - i);
}

/**
 * The samples for a clip. The sound starts again with the picture, every
 * `length` seconds. In between, a short song repeats, as in {@link levelAt}.
 */
export function cutSound(sound: Sound, duration: number, length: number): Soundtrack {
  const count = Math.floor(duration * SOUND_RATE);
  return {
    channels: sound.channels.map((samples) => {
      const out = new Float32Array(count);
      for (let loop = 0, start = 0; start < count; start = Math.round(++loop * length * SOUND_RATE)) {
        const end = Math.min(count, Math.round((loop + 1) * length * SOUND_RATE));
        for (let at = start; at < end; at += sound.fromVideo ? Infinity : samples.length) out.set(samples.subarray(0, end - at), at);
      }
      return out;
    }),
  };
}
