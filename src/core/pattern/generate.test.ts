import { describe, expect, it } from "vitest";
import { randomPattern, mutate, type GenerateOptions } from "./generate";
import { emptyPattern, PLAYABLE_MAX, PLAYABLE_MIN } from "./model";
import type { Pattern } from "./model";
import { isInScale, type Scale } from "../music/scales";

// Deterministic PRNG (mulberry32) so generated output is reproducible in tests.
function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s |= 0;
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function opts(over: Partial<GenerateOptions> = {}): GenerateOptions {
  return { noteDensity: 0.8, accentProb: 0.3, slideProb: 0.3, octaves: 1, root: 36, ...over };
}

function base(endStep = 15): Pattern {
  return { ...emptyPattern(), endStep };
}

describe("randomPattern", () => {
  it("only fills active steps (0..endStep) and leaves the rest untouched", () => {
    const b = base(7);
    b.steps[12] = { state: "note", note: 60, accent: true, slide: true };
    const p = randomPattern(b, opts(), seeded(1));
    expect(p.steps[12]).toEqual({ state: "note", note: 60, accent: true, slide: true });
    expect(p.endStep).toBe(7);
  });

  it("preserves length and triplet", () => {
    const b = { ...base(11), triplet: true };
    const p = randomPattern(b, opts(), seeded(2));
    expect(p.endStep).toBe(11);
    expect(p.triplet).toBe(true);
  });

  it("density 1 makes every active step a note; density 0 makes them all rests", () => {
    const allNotes = randomPattern(base(), opts({ noteDensity: 1 }), seeded(3));
    expect(allNotes.steps.every((s) => s.state === "note")).toBe(true);
    const allRests = randomPattern(base(), opts({ noteDensity: 0 }), seeded(3));
    expect(allRests.steps.every((s) => s.state === "rest")).toBe(true);
  });

  it("accent/slide probabilities at the extremes are honored", () => {
    const p = randomPattern(base(), opts({ noteDensity: 1, accentProb: 1, slideProb: 0 }), seeded(4));
    expect(p.steps.every((s) => s.accent)).toBe(true);
    expect(p.steps.every((s) => !s.slide)).toBe(true);
  });

  it("keeps pitches within the chosen octave span and the playable range", () => {
    const oneOct = randomPattern(base(), opts({ noteDensity: 1, root: 36, octaves: 1 }), seeded(5));
    for (const s of oneOct.steps) {
      expect(s.note).toBeGreaterThanOrEqual(36);
      expect(s.note).toBeLessThanOrEqual(48);
    }
    const twoOct = randomPattern(base(), opts({ noteDensity: 1, root: 36, octaves: 2 }), seeded(6));
    for (const s of twoOct.steps) {
      expect(s.note).toBeGreaterThanOrEqual(36);
      expect(s.note).toBeLessThanOrEqual(60);
    }
    const threeOct = randomPattern(base(), opts({ noteDensity: 1, root: 36, octaves: 3 }), seeded(60));
    for (const s of threeOct.steps) {
      expect(s.note).toBeGreaterThanOrEqual(36);
      expect(s.note).toBeLessThanOrEqual(72);
    }
  });

  it("clamps pitches to the playable range even when the span would exceed it", () => {
    const p = randomPattern(base(), opts({ noteDensity: 1, root: PLAYABLE_MAX - 3, octaves: 3 }), seeded(7));
    for (const s of p.steps) {
      expect(s.note).toBeGreaterThanOrEqual(PLAYABLE_MIN);
      expect(s.note).toBeLessThanOrEqual(PLAYABLE_MAX);
    }
  });

  it("is deterministic for a given seed", () => {
    const a = randomPattern(base(), opts(), seeded(42));
    const b = randomPattern(base(), opts(), seeded(42));
    expect(a).toEqual(b);
  });

  it("restricts pitches to the scale when one is given", () => {
    const scale: Scale = { root: 10, name: "naturalMinor" }; // A# minor
    // root anchor MIDI note shares the scale's pitch class (A# = 46)
    const p = randomPattern(base(), opts({ noteDensity: 1, root: 46, octaves: 3, scale }), seeded(21));
    expect(p.steps.every((s) => isInScale(s.note, scale))).toBe(true);
  });

  it("favors the root and its octaves (root-centered character)", () => {
    // Aggregate over many patterns — a probabilistic property, not per-pattern.
    const counts = new Map<number, number>();
    let total = 0;
    for (let seed = 0; seed < 60; seed++) {
      const p = randomPattern(base(), opts({ noteDensity: 1, root: 36, octaves: 1 }), seeded(seed));
      for (const s of p.steps) {
        counts.set(s.note, (counts.get(s.note) ?? 0) + 1);
        total++;
      }
    }
    // Root (36) and its octave (48) are weighted 4x, so together they should
    // far exceed their even share (2 of 13 pitches ≈ 15%).
    const octaveShare = ((counts.get(36) ?? 0) + (counts.get(48) ?? 0)) / total;
    expect(octaveShare).toBeGreaterThan(0.3);
    // and each octave note beats its chromatic neighbor
    expect(counts.get(36) ?? 0).toBeGreaterThan(counts.get(37) ?? 0);
    expect(counts.get(48) ?? 0).toBeGreaterThan(counts.get(47) ?? 0);
  });
});

describe("mutate", () => {
  it("amount 0 changes nothing", () => {
    const p = randomPattern(base(), opts(), seeded(10));
    expect(mutate(p, opts(), seeded(11), 0)).toEqual(p);
  });

  it("preserves length and leaves inactive steps untouched", () => {
    const b = base(7);
    b.steps[10] = { state: "note", note: 55, accent: true, slide: false };
    const p = randomPattern(b, opts(), seeded(12));
    const m = mutate(p, opts(), seeded(13), 1);
    expect(m.endStep).toBe(7);
    expect(m.steps[10]).toEqual(p.steps[10]);
  });

  it("perturbs roughly the requested fraction of active steps", () => {
    const p = randomPattern(base(), opts(), seeded(14));
    const m = mutate(p, opts(), seeded(15), 1); // every active step gets perturbed
    const changed = p.steps.filter((s, i) => JSON.stringify(s) !== JSON.stringify(m.steps[i])).length;
    // amount=1 means every step is a perturbation candidate; most should differ
    expect(changed).toBeGreaterThan(8);
  });

  it("is deterministic for a given seed", () => {
    const p = randomPattern(base(), opts(), seeded(16));
    expect(mutate(p, opts(), seeded(17), 0.5)).toEqual(mutate(p, opts(), seeded(17), 0.5));
  });
});
