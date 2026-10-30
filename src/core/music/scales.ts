import { PLAYABLE_MAX, PLAYABLE_MIN } from "../pattern/model";

export type ScaleName =
  | "major"
  | "naturalMinor"
  | "dorian"
  | "phrygian"
  | "mixolydian"
  | "harmonicMinor"
  | "pentatonicMinor";

/** Scale intervals as semitone offsets from the root, within one octave. */
export const SCALES: Record<ScaleName, { label: string; intervals: number[] }> = {
  major: { label: "Major", intervals: [0, 2, 4, 5, 7, 9, 11] },
  naturalMinor: { label: "Natural minor", intervals: [0, 2, 3, 5, 7, 8, 10] },
  dorian: { label: "Dorian", intervals: [0, 2, 3, 5, 7, 9, 10] },
  phrygian: { label: "Phrygian", intervals: [0, 1, 3, 5, 7, 8, 10] },
  mixolydian: { label: "Mixolydian", intervals: [0, 2, 4, 5, 7, 9, 10] },
  harmonicMinor: { label: "Harmonic minor", intervals: [0, 2, 3, 5, 7, 8, 11] },
  pentatonicMinor: { label: "Pentatonic minor", intervals: [0, 3, 5, 7, 10] },
};

export interface Scale {
  /** Root pitch class, 0 (C) .. 11 (B). */
  root: number;
  name: ScaleName;
}

/** The pitch classes (0-11) that belong to the scale. */
export function scalePitchClasses(scale: Scale): Set<number> {
  return new Set(SCALES[scale.name].intervals.map((i) => (scale.root + i) % 12));
}

export function isInScale(note: number, scale: Scale): boolean {
  return scalePitchClasses(scale).has(((note % 12) + 12) % 12);
}

/**
 * Nearest in-scale note to `note`, searching outward and preferring the lower
 * note on a tie. Only considers candidates inside the playable range, so the
 * result is always both in-scale and playable.
 */
export function snapToScale(note: number, scale: Scale): number {
  const pcs = scalePitchClasses(scale);
  const inScale = (n: number) => pcs.has(((n % 12) + 12) % 12);
  for (let d = 0; d <= 12; d++) {
    const down = note - d;
    if (down >= PLAYABLE_MIN && inScale(down)) return down;
    const up = note + d;
    if (up <= PLAYABLE_MAX && inScale(up)) return up;
  }
  return Math.min(PLAYABLE_MAX, Math.max(PLAYABLE_MIN, note));
}
