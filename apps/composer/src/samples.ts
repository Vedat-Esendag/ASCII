import type { Settings } from '@ascii-scene-studio/elements';

/** A picture to start from. All of them are in the public domain. */
export interface Sample {
  id: string;
  name: string;
  by: string;
  /** How it's shown at first. */
  settings: Settings;
  loop: number;
}

export const SAMPLES: Sample[] = [
  { id: 'starry', name: 'The Starry Night', by: 'Vincent van Gogh, 1889', settings: { motion: 'Flow', amount: 0.55, cycles: 1 }, loop: 6 },
  { id: 'wave', name: 'The Great Wave', by: 'Katsushika Hokusai, 1831', settings: { motion: 'Water', amount: 0.4 }, loop: 6 },
  { id: 'pearl', name: 'Girl with a Pearl Earring', by: 'Johannes Vermeer, 1665', settings: { motion: 'Shimmer', amount: 0.5 }, loop: 4 },
  { id: 'wanderer', name: 'Wanderer above the Sea of Fog', by: 'Caspar David Friedrich, 1818', settings: { motion: 'Still' }, loop: 6 },
  { id: 'earthrise', name: 'Earthrise', by: 'Bill Anders, NASA, 1968', settings: { motion: 'Still' }, loop: 6 },
];

const PREFIX = 'sample:';
export const sampleId = (s: Sample): string => PREFIX + s.id;
export const sampleFor = (asset: string): Sample | undefined => SAMPLES.find((s) => sampleId(s) === asset);
export const sampleUrl = (s: Sample): string => `${import.meta.env.BASE_URL}samples/${s.id}.jpg`;

const named = (files: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries((Object.values(files) as { name: string }[]).map((s) => [s.name, s]));

/** Scenes made only of effects, from the repository's `scenes` folder. */
export const SCENES = named(import.meta.glob('../../../scenes/*.json', { eager: true, import: 'default' }));

/** Finished pieces made from the pictures above. */
export const PIECES = named(import.meta.glob('../../../scenes/pictures/*.json', { eager: true, import: 'default' }));
