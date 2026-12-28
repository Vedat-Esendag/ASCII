import { expect, it } from 'vitest';
import home from '../public/classic/index.html?raw';
import gallery from '../public/classic/gallery.html?raw';

// The old version is kept as finished files. Nothing builds it, so this is what notices a missing one.
const files = Object.keys(import.meta.glob('../public/classic/**/*')).map((path) => path.replace('../public/classic/', './'));

it('keeps every file the old version needs', () => {
  const needed = [...`${home}${gallery}`.matchAll(/(?:src|href)="(\.\/[^"?#]+)/g)].map(([, path]) => path!);
  expect(needed.length).toBeGreaterThan(4);
  expect(needed.filter((path) => !files.includes(path))).toEqual([]);
});

it('leads back to the new version', () => {
  expect(home).toContain('href="../"');
});
