import { expect, it } from 'vitest';
import { asVideo } from '../src/sources';

it('keeps the label and the contents of a video', async () => {
  const video = asVideo(new Blob(['frames'], { type: 'video/webm' }));
  expect(video.type).toBe('video/webm');
  expect(await video.text()).toBe('frames');
});

it('takes any other label off', () => {
  for (const type of ['text/html', 'image/svg+xml', 'application/octet-stream', '']) {
    expect(asVideo(new Blob(['x'], { type })).type).toBe('');
  }
});
