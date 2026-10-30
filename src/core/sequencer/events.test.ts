import { describe, expect, it } from "vitest";
import { patternToEvents, SLIDE_OVERLAP_MS, SLIDE_CC } from "./events";
import { emptyPattern } from "../pattern/model";
import type { Pattern, Step } from "../pattern/model";

const BPM = 120; // 16th = 125ms
const STEP = 125;

function pattern(steps: Partial<Step>[], extra: Partial<Pattern> = {}): Pattern {
  const p = emptyPattern();
  steps.forEach((s, i) => Object.assign(p.steps[i], s));
  return { ...p, endStep: steps.length - 1, ...extra };
}

const note = (n: number, extra: Partial<Step> = {}): Partial<Step> => ({ state: "note", note: n, ...extra });
const tie = (extra: Partial<Step> = {}): Partial<Step> => ({ state: "tie", ...extra });
const rest = (): Partial<Step> => ({ state: "rest" });

// Helpers to read specific events out of the sorted stream.
const ons = (r: ReturnType<typeof patternToEvents>) => r.events.filter((e) => e.type === "on");
const offs = (r: ReturnType<typeof patternToEvents>) => r.events.filter((e) => e.type === "off");
const ccs = (r: ReturnType<typeof patternToEvents>) => r.events.filter((e) => e.type === "cc");

describe("patternToEvents", () => {
  it("emits a gated note plus a CC102=0 per non-sliding note", () => {
    const r = patternToEvents(pattern([note(36), rest(), note(38), rest()]), BPM);
    expect(r.loopMs).toBe(4 * STEP);
    expect(ons(r)).toEqual([
      { type: "on", time: 0, note: 36, velocity: 80 },
      { type: "on", time: 2 * STEP, note: 38, velocity: 80 },
    ]);
    expect(offs(r)).toEqual([
      { type: "off", time: STEP * 0.5, note: 36 },
      { type: "off", time: 2 * STEP + STEP * 0.5, note: 38 },
    ]);
    // every sounding note reports slide status; none slide here
    expect(ccs(r).every((e) => e.controller === SLIDE_CC && e.value === 0)).toBe(true);
  });

  it("uses accent velocity on accented steps", () => {
    const r = patternToEvents(pattern([note(36, { accent: true })]), BPM);
    expect(ons(r)[0]).toEqual({ type: "on", time: 0, note: 36, velocity: 127 });
  });

  it("extends a note through ties, gating only the last segment", () => {
    const r = patternToEvents(pattern([note(36), tie(), tie(), rest()]), BPM);
    expect(ons(r)).toEqual([{ type: "on", time: 0, note: 36, velocity: 80 }]);
    expect(offs(r)).toEqual([{ type: "off", time: 2 * STEP + STEP * 0.5, note: 36 }]);
  });

  it("overlaps into the next note and engages CC102 when sliding (different pitch)", () => {
    const r = patternToEvents(pattern([note(36, { slide: true }), note(38)]), BPM);
    expect(offs(r)).toContainEqual({ type: "off", time: STEP + SLIDE_OVERLAP_MS, note: 36 });
    expect(ccs(r)).toEqual([
      { type: "cc", time: 0, controller: SLIDE_CC, value: 127 },
      { type: "cc", time: STEP, controller: SLIDE_CC, value: 0 },
    ]);
    // CC at a note onset sorts AFTER the note-on so the engaged state spans the slide
    const atStep1 = r.events.filter((e) => e.time === STEP);
    expect(atStep1.map((e) => e.type)).toEqual(["on", "cc"]);
  });

  it("reads the slide bit from the tie END, not the note onset", () => {
    // slide lives on the tie step -> the note should glide out
    const slideOnTie = patternToEvents(pattern([note(36), tie({ slide: true }), note(38)]), BPM);
    expect(offs(slideOnTie)).toContainEqual({ type: "off", time: 2 * STEP + SLIDE_OVERLAP_MS, note: 36 });
    expect(ccs(slideOnTie).some((e) => e.value === 127)).toBe(true);

    // slide on the onset but cleared on the tie -> NO glide
    const slideOnOnset = patternToEvents(pattern([note(36, { slide: true }), tie({ slide: false }), note(38)]), BPM);
    expect(offs(slideOnOnset)).toContainEqual({ type: "off", time: STEP + STEP * 0.5, note: 36 });
    expect(ccs(slideOnOnset).every((e) => e.value === 0)).toBe(true);
  });

  it("gates same-pitch slides normally instead of overlap-cutting the retrigger", () => {
    const r = patternToEvents(pattern([note(36, { slide: true }), note(36)]), BPM);
    // first note gates at 62.5 (before the second onset at 125), not overlapping past it
    expect(offs(r)).toEqual([
      { type: "off", time: STEP * 0.5, note: 36 },
      { type: "off", time: STEP + STEP * 0.5, note: 36 },
    ]);
    // CC102 still engages so the device glides
    expect(ccs(r)[0]).toEqual({ type: "cc", time: 0, controller: SLIDE_CC, value: 127 });
  });

  it("slides across a rest into the next sounding note (consistent with the wrap path)", () => {
    const r = patternToEvents(pattern([note(36, { slide: true }), rest(), note(38)]), BPM);
    expect(offs(r)).toContainEqual({ type: "off", time: 2 * STEP + SLIDE_OVERLAP_MS, note: 36 });
  });

  it("slide on the last step wraps into the next loop's first note", () => {
    const r = patternToEvents(pattern([note(36), note(38, { slide: true })]), BPM);
    expect(r.loopMs).toBe(2 * STEP);
    expect(offs(r)).toContainEqual({ type: "off", time: 2 * STEP + SLIDE_OVERLAP_MS, note: 38 });
  });

  it("a lone sliding note gates normally (no wrap blips)", () => {
    const r = patternToEvents(pattern([note(36, { slide: true }), rest()]), BPM);
    expect(offs(r)).toEqual([{ type: "off", time: STEP * 0.5, note: 36 }]);
    expect(ccs(r)[0].value).toBe(127);
  });

  it("holds CC102 across a slide chain and clears it when the chain ends", () => {
    const r = patternToEvents(pattern([note(36, { slide: true }), note(38, { slide: true }), note(40)]), BPM);
    expect(ccs(r)).toEqual([
      { type: "cc", time: 0, controller: SLIDE_CC, value: 127 },
      { type: "cc", time: STEP, controller: SLIDE_CC, value: 127 },
      { type: "cc", time: 2 * STEP, controller: SLIDE_CC, value: 0 },
    ]);
  });

  it("ignores ties with no preceding note", () => {
    const r = patternToEvents(pattern([tie(), note(38)]), BPM);
    expect(ons(r)).toEqual([{ type: "on", time: STEP, note: 38, velocity: 80 }]);
  });

  it("plays only up to endStep", () => {
    const p = pattern([note(36), rest(), rest(), rest()]);
    p.steps[8] = { state: "note", note: 40, accent: false, slide: false };
    const r = patternToEvents(p, BPM);
    expect(r.loopMs).toBe(4 * STEP);
    expect(ons(r).some((e) => e.note === 40)).toBe(false);
  });

  it("lengthens steps to an 8th-note triplet (4/3) in triplet mode", () => {
    const r = patternToEvents(pattern([note(36), rest(), rest()], { triplet: true }), BPM);
    const tripletStep = (STEP * 4) / 3;
    expect(tripletStep).toBeGreaterThan(STEP); // triplet steps are LONGER than 16ths
    expect(r.loopMs).toBeCloseTo(3 * tripletStep);
    expect(offs(r)[0].time).toBeCloseTo(tripletStep * 0.5);
  });

  it("an empty pattern yields no events", () => {
    const r = patternToEvents(emptyPattern(), BPM);
    expect(r.events).toEqual([]);
    expect(r.loopMs).toBe(16 * STEP);
  });
});
