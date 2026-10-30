import { describe, expect, it } from "vitest";
import { SCALES, isInScale, snapToScale, scalePitchClasses, type Scale } from "./scales";
import { PLAYABLE_MAX, PLAYABLE_MIN } from "../pattern/model";

const cMajor: Scale = { root: 0, name: "major" };
const aSharpMinor: Scale = { root: 10, name: "naturalMinor" };

describe("isInScale", () => {
  it("recognizes C major degrees regardless of octave", () => {
    for (const note of [60, 62, 64, 65, 67, 69, 71, 72]) expect(isInScale(note, cMajor)).toBe(true);
    for (const note of [61, 63, 66, 68, 70]) expect(isInScale(note, cMajor)).toBe(false);
  });

  it("handles a sharp root (A# natural minor)", () => {
    // A# minor pitch classes: A#(10) C(0) C#(1) D#(3) F(5) F#(6) G#(8)
    expect(isInScale(46, aSharpMinor)).toBe(true); // A#
    expect(isInScale(48, aSharpMinor)).toBe(true); // C
    expect(isInScale(47, aSharpMinor)).toBe(false); // B
    expect(isInScale(45, aSharpMinor)).toBe(false); // A
  });
});

describe("snapToScale", () => {
  it("leaves an in-scale note unchanged", () => {
    expect(snapToScale(60, cMajor)).toBe(60);
  });

  it("snaps an out-of-scale note to the nearest degree, tie going lower", () => {
    expect(snapToScale(61, cMajor)).toBe(60); // C# → C (down) not D (up)
    expect(snapToScale(66, cMajor)).toBe(65); // F# → F
    expect(snapToScale(70, cMajor)).toBe(69); // A# → A (down) vs B (up): tie → lower
  });

  it("stays within the playable range, snapping inward at the edges", () => {
    const low = snapToScale(PLAYABLE_MIN, { root: 1, name: "major" }); // MIN may be out of this scale
    expect(low).toBeGreaterThanOrEqual(PLAYABLE_MIN);
    expect(isInScale(low, { root: 1, name: "major" })).toBe(true);
    const high = snapToScale(PLAYABLE_MAX, { root: 1, name: "major" });
    expect(high).toBeLessThanOrEqual(PLAYABLE_MAX);
    expect(isInScale(high, { root: 1, name: "major" })).toBe(true);
  });
});

describe("scalePitchClasses", () => {
  it("returns the scale's pitch classes", () => {
    expect([...scalePitchClasses(cMajor)].sort((a, b) => a - b)).toEqual([0, 2, 4, 5, 7, 9, 11]);
    expect([...scalePitchClasses(aSharpMinor)].sort((a, b) => a - b)).toEqual([0, 1, 3, 5, 6, 8, 10]);
  });
});

describe("SCALES catalog", () => {
  it("has the expected scales with a label and intervals starting on the root", () => {
    for (const name of ["major", "naturalMinor", "dorian", "phrygian", "mixolydian", "harmonicMinor", "pentatonicMinor"] as const) {
      expect(SCALES[name]).toBeDefined();
      expect(SCALES[name].label.length).toBeGreaterThan(0);
      expect(SCALES[name].intervals[0]).toBe(0);
      expect(SCALES[name].intervals.every((i) => i >= 0 && i < 12)).toBe(true);
    }
    expect(SCALES.pentatonicMinor.intervals).toEqual([0, 3, 5, 7, 10]);
  });
});
