import type { CharGrid, RGB, Tick } from '@ascii-scene-studio/engine';

/** A drawable element: writes into the grid for one tick. Must be pure. */
export interface Element {
  (grid: CharGrid, tick: Tick): void;
  /** True when it draws the same thing at every moment, so an idle page can stop drawing. */
  still?: boolean;
}

/** Deterministic pseudo-random value in 0..1 for an integer seed. */
export function rnd(n: number): number {
  const s = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
}

/** Positive modulo, so negative inputs wrap correctly. */
export const wrap = (v: number, m: number): number => ((v % m) + m) % m;

export const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/** Pick a character from a ramp by intensity 0..1. */
export function rampChar(ramp: string, intensity: number): string {
  const i = Math.min(ramp.length - 1, Math.floor(clamp01(intensity) * ramp.length));
  return ramp.charAt(i);
}

export type ColorInput = RGB | string;
