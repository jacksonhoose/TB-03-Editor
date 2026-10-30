import { PLAYABLE_MAX, PLAYABLE_MIN, type Pattern, type Step } from "./model";
import { isInScale, type Scale } from "../music/scales";

/** A random source returning a float in [0, 1). The UI passes Math.random; tests pass a seeded PRNG. */
export type Rng = () => number;

export interface GenerateOptions {
  /** Probability (0..1) a given active step is a note rather than a rest. */
  noteDensity: number;
  /** Probability (0..1) a note is accented. */
  accentProb: number;
  /** Probability (0..1) a note slides. */
  slideProb: number;
  /** Pitch spread above the root: 1, 2, or 3 octaves. */
  octaves: 1 | 2 | 3;
  /** Anchor MIDI note — the low end of the pitch pool, weighted most heavily. */
  root: number;
  /** When set, pitches are restricted to this scale's degrees. */
  scale?: Scale | null;
}

const OCTAVE_WEIGHT = 4; // the root and its octaves are this many times more likely than other semitones

/**
 * Pick a root-centered pitch within `octaves` of the root. Octave notes (root,
 * root+12, …) are weighted heavily so lines sound anchored — the acid-line
 * feel — rather than chromatically random. Consumes exactly one rng() call.
 * (When the scale feature lands, this pool becomes the scale's degrees.)
 */
function pickPitch(opts: GenerateOptions, rng: Rng): number {
  const span = opts.octaves * 12;
  // Candidate offsets, restricted to the scale's degrees when a scale is set.
  const offsets: number[] = [];
  const weights: number[] = [];
  let total = 0;
  for (let offset = 0; offset <= span; offset++) {
    if (opts.scale && !isInScale(opts.root + offset, opts.scale)) continue;
    const w = offset % 12 === 0 ? OCTAVE_WEIGHT : 1;
    total += w;
    offsets.push(offset);
    weights.push(total);
  }
  const r = rng() * total;
  let i = weights.findIndex((cum) => r < cum);
  if (i < 0) i = offsets.length - 1;
  const note = opts.root + offsets[i];
  return Math.min(PLAYABLE_MAX, Math.max(PLAYABLE_MIN, note));
}

/** A fresh pattern over the base's active length (steps beyond endStep are left as-is). */
export function randomPattern(base: Pattern, opts: GenerateOptions, rng: Rng): Pattern {
  const steps: Step[] = base.steps.map((step, i) => {
    if (i > base.endStep) return { ...step };
    if (rng() >= opts.noteDensity) {
      return { state: "rest", note: opts.root, accent: false, slide: false };
    }
    return {
      state: "note",
      note: pickPitch(opts, rng),
      accent: rng() < opts.accentProb,
      slide: rng() < opts.slideProb,
    };
  });
  return { ...base, steps };
}

/**
 * Perturb an existing pattern: each active step has probability `amount` of
 * being altered (re-pitched, accent/slide flipped, or note/rest toggled),
 * preserving overall length and character. The "evolve a line I like" button.
 */
export function mutate(pattern: Pattern, opts: GenerateOptions, rng: Rng, amount = 0.25): Pattern {
  const steps: Step[] = pattern.steps.map((step, i) => {
    if (i > pattern.endStep) return { ...step };
    if (rng() >= amount) return { ...step };
    const kind = rng();
    if (kind < 0.4) return { ...step, note: pickPitch(opts, rng) };
    if (kind < 0.6) return { ...step, accent: !step.accent };
    if (kind < 0.8) return { ...step, slide: !step.slide };
    return { ...step, state: step.state === "rest" ? "note" : "rest" };
  });
  return { ...pattern, steps };
}
