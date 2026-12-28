import { SOUND_RATE } from '@ascii-scene-studio/engine';
import { describe, expect, it, vi } from 'vitest';
import { LEVELS, cutSound, levelAt, type Sound } from '../src/audio';
import { seekAll } from '../src/sources';

/** A sound where each second has a loudness of its own, so it shows which second is heard. */
const soundOf = (seconds: number[], fromVideo: boolean): Sound => ({
  name: 'test',
  blob: new Blob(),
  fromVideo,
  duration: seconds.length,
  channels: [Float32Array.from({ length: seconds.length * SOUND_RATE }, (_, i) => seconds[Math.floor(i / SOUND_RATE)]!)],
  levels: Float32Array.from({ length: seconds.length * LEVELS }, (_, i) => seconds[Math.floor(i / LEVELS)]!),
});

/** What a clip has in the middle of each second: in its sound, and in what makes the picture pulse. */
const secondsOf = (sound: Sound, duration: number, length: number): { heard: number[]; seen: number[] } => {
  const [samples] = cutSound(sound, duration, length).channels;
  const middles = Array.from({ length: duration }, (_, i) => i + 0.5);
  return { heard: middles.map((t) => samples![t * SOUND_RATE]!), seen: middles.map((t) => levelAt(sound, t % length)) };
};

describe('a clip of several loops', () => {
  it('starts the video again with every loop, and lets other videos go on', async () => {
    const [main, other] = [{ seek: vi.fn(async () => {}) }, { seek: vi.fn(async () => {}) }];
    for (const time of [0, 1.5, 2, 3.5]) await seekAll([main, other], main, 2, time);
    expect(main.seek.mock.calls).toEqual([[0], [1.5], [0], [1.5]]);
    expect(other.seek.mock.calls).toEqual([[0], [1.5], [2], [3.5]]);
  });

  it('starts the sound of the video again too', () => {
    const { heard, seen } = secondsOf(soundOf([0.125, 0.25, 0.5, 0.75, 0.875, 1], true), 4, 2);
    expect(heard).toEqual([0.125, 0.25, 0.125, 0.25]);
    expect(seen).toEqual(heard);
  });

  it('keeps quiet where the video has no more sound', () => {
    const { heard, seen } = secondsOf(soundOf([0.25, 0.5], true), 6, 3);
    expect(heard).toEqual([0.25, 0.5, 0, 0.25, 0.5, 0]);
    expect(seen).toEqual(heard);
  });

  it('repeats a song that is shorter than the video', () => {
    const { heard, seen } = secondsOf(soundOf([0.25, 0.5, 0.75], false), 8, 4);
    expect(heard).toEqual([0.25, 0.5, 0.75, 0.25, 0.25, 0.5, 0.75, 0.25]);
    expect(seen).toEqual(heard);
  });
});

it('cuts a long song to the clip', () => {
  const song = soundOf([0.125, 0.25, 0.5, 0.75], false);
  expect(secondsOf(song, 2, 4).heard).toEqual([0.125, 0.25]);
  expect(cutSound(song, 1.5, 4).channels[0]).toHaveLength(1.5 * SOUND_RATE);
});
