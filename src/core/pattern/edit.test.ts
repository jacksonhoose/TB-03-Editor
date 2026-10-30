import { describe, expect, it } from "vitest";
import { emptyPattern } from "./model";
import { clear, cycleGate, quantizeToScale, reverse, rotate, setEndStep, transpose, updateStep } from "./edit";
import { isInScale, type Scale } from "../music/scales";

function withNotes(notes: number[]): ReturnType<typeof emptyPattern> {
  const p = emptyPattern();
  notes.forEach((n, i) => (p.steps[i] = { state: "note", note: n, accent: false, slide: false }));
  p.endStep = notes.length - 1;
  return p;
}

describe("pattern edits", () => {
  it("updateStep replaces only the targeted step and never mutates", () => {
    const p = withNotes([36, 38]);
    const next = updateStep(p, 1, { accent: true });
    expect(next.steps[1].accent).toBe(true);
    expect(p.steps[1].accent).toBe(false);
    expect(next.steps[0]).toEqual(p.steps[0]);
  });

  it("cycleGate cycles note → tie → rest → note", () => {
    let p = withNotes([36]);
    p = cycleGate(p, 0);
    expect(p.steps[0].state).toBe("tie");
    p = cycleGate(p, 0);
    expect(p.steps[0].state).toBe("rest");
    p = cycleGate(p, 0);
    expect(p.steps[0].state).toBe("note");
  });

  it("transpose shifts every step and clamps to the playable 12-84 range", () => {
    const p = transpose(withNotes([36, 80]), 12);
    expect(p.steps[0].note).toBe(48);
    expect(p.steps[1].note).toBe(84); // clamped up at 84, not 92
    expect(transpose(withNotes([20]), -12).steps[0].note).toBe(12); // clamped down at 12, not 8
  });

  it("rotate moves only the active steps", () => {
    const p = withNotes([36, 38, 40]);
    p.steps[5] = { state: "note", note: 99, accent: false, slide: false };
    const right = rotate(p, 1);
    expect(right.steps.slice(0, 3).map((s) => s.note)).toEqual([40, 36, 38]);
    expect(right.steps[5].note).toBe(99);
    const left = rotate(p, -1);
    expect(left.steps.slice(0, 3).map((s) => s.note)).toEqual([38, 40, 36]);
  });

  it("reverse flips the active steps", () => {
    const p = reverse(withNotes([36, 38, 40]));
    expect(p.steps.slice(0, 3).map((s) => s.note)).toEqual([40, 38, 36]);
  });

  it("clear rests every step but keeps pitches", () => {
    const p = clear(withNotes([36, 38]));
    expect(p.steps.every((s) => s.state === "rest" && !s.accent && !s.slide)).toBe(true);
    expect(p.steps[0].note).toBe(36);
  });

  it("setEndStep clamps to 0..15", () => {
    expect(setEndStep(emptyPattern(), 20).endStep).toBe(15);
    expect(setEndStep(emptyPattern(), -3).endStep).toBe(0);
  });

  it("quantizeToScale snaps every note into the scale, preserving length/triplet and idempotent", () => {
    const scale: Scale = { root: 0, name: "major" };
    const p = { ...withNotes([61, 66, 70, 72]), triplet: true };
    const q = quantizeToScale(p, scale);
    expect(q.steps.every((s) => isInScale(s.note, scale))).toBe(true);
    expect(q.triplet).toBe(true);
    expect(q.endStep).toBe(p.endStep);
    expect(quantizeToScale(q, scale)).toEqual(q); // idempotent
  });
});
