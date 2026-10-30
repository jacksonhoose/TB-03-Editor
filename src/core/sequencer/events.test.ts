import { describe, expect, it } from "vitest";
import { patternToEvents, SLIDE_OVERLAP_MS } from "./events";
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

describe("patternToEvents", () => {
  it("emits a gated note per note step", () => {
    const { events, loopMs } = patternToEvents(pattern([note(36), rest(), note(38), rest()]), BPM);
    expect(loopMs).toBe(4 * STEP);
    expect(events).toEqual([
      { type: "on", time: 0, note: 36, velocity: 80 },
      { type: "off", time: STEP * 0.5, note: 36 },
      { type: "on", time: 2 * STEP, note: 38, velocity: 80 },
      { type: "off", time: 2 * STEP + STEP * 0.5, note: 38 },
    ]);
  });

  it("uses accent velocity on accented steps", () => {
    const { events } = patternToEvents(pattern([note(36, { accent: true })]), BPM);
    expect(events[0]).toEqual({ type: "on", time: 0, note: 36, velocity: 127 });
  });

  it("extends a note through ties, gating only the last segment", () => {
    const { events } = patternToEvents(pattern([note(36), tie(), tie(), rest()]), BPM);
    expect(events).toEqual([
      { type: "on", time: 0, note: 36, velocity: 80 },
      { type: "off", time: 2 * STEP + STEP * 0.5, note: 36 },
    ]);
  });

  it("overlaps into the next note when slide is set (legato for the device)", () => {
    const { events } = patternToEvents(pattern([note(36, { slide: true }), note(38)]), BPM);
    expect(events).toEqual([
      { type: "on", time: 0, note: 36, velocity: 80 },
      { type: "on", time: STEP, note: 38, velocity: 80 },
      { type: "off", time: STEP + SLIDE_OVERLAP_MS, note: 36 },
      { type: "off", time: STEP + STEP * 0.5, note: 38 },
    ]);
  });

  it("slide reaches across ties to the note after them", () => {
    const { events } = patternToEvents(pattern([note(36, { slide: true }), tie(), note(38)]), BPM);
    expect(events).toEqual([
      { type: "on", time: 0, note: 36, velocity: 80 },
      { type: "on", time: 2 * STEP, note: 38, velocity: 80 },
      { type: "off", time: 2 * STEP + SLIDE_OVERLAP_MS, note: 36 },
      { type: "off", time: 2 * STEP + STEP * 0.5, note: 38 },
    ]);
  });

  it("slide on the last step wraps into the next loop's first note", () => {
    const { events, loopMs } = patternToEvents(pattern([note(36), note(38, { slide: true })]), BPM);
    expect(loopMs).toBe(2 * STEP);
    // 38's off lands after the next loop's 36 starts
    expect(events).toContainEqual({ type: "off", time: 2 * STEP + SLIDE_OVERLAP_MS, note: 38 });
  });

  it("slide with no following note falls back to a plain gate", () => {
    const { events } = patternToEvents(pattern([note(36, { slide: true }), rest()]), BPM);
    expect(events).toEqual([
      { type: "on", time: 0, note: 36, velocity: 80 },
      { type: "off", time: STEP * 0.5, note: 36 },
    ]);
  });

  it("ignores ties with no preceding note", () => {
    const { events } = patternToEvents(pattern([tie(), note(38)]), BPM);
    expect(events).toEqual([
      { type: "on", time: STEP, note: 38, velocity: 80 },
      { type: "off", time: STEP + STEP * 0.5, note: 38 },
    ]);
  });

  it("plays only up to endStep", () => {
    const p = pattern([note(36), rest(), rest(), rest()]);
    p.steps[8] = { state: "note", note: 40, accent: false, slide: false };
    const { events, loopMs } = patternToEvents(p, BPM);
    expect(loopMs).toBe(4 * STEP);
    expect(events.filter((e) => e.note === 40)).toHaveLength(0);
  });

  it("shortens steps to 2/3 in triplet mode", () => {
    const { events, loopMs } = patternToEvents(pattern([note(36), rest(), rest()], { triplet: true }), BPM);
    const tripletStep = (STEP * 2) / 3;
    expect(loopMs).toBeCloseTo(3 * tripletStep);
    expect(events[1].time).toBeCloseTo(tripletStep * 0.5);
  });

  it("an empty pattern yields no events", () => {
    const { events, loopMs } = patternToEvents(emptyPattern(), BPM);
    expect(events).toEqual([]);
    expect(loopMs).toBe(16 * STEP);
  });
});
