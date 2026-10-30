import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PreviewEngine, START_DELAY_MS } from "./engine";
import { emptyPattern } from "../pattern/model";
import type { Pattern } from "../pattern/model";

interface Sent {
  data: number[];
  at?: number;
}

function makeEngine(pattern: Pattern, bpm = 120, channel = 4) {
  const sent: Sent[] = [];
  let now = 1000;
  let cleared = 0;
  const engine = new PreviewEngine({
    send: (data, at) => sent.push({ data: [...data], at }),
    clearQueue: () => cleared++,
    now: () => now,
    getPattern: () => pattern,
    getBpm: () => bpm,
    getChannel: () => channel,
  });
  return { engine, sent, setNow: (t: number) => (now = t), clearedCount: () => cleared };
}

function twoNotePattern(): Pattern {
  const p = emptyPattern();
  p.steps[0] = { state: "note", note: 36, accent: false, slide: false };
  p.steps[1] = { state: "note", note: 48, accent: true, slide: false };
  p.endStep = 1;
  return p;
}

function slidePattern(): Pattern {
  const p = emptyPattern();
  p.steps[0] = { state: "note", note: 36, accent: false, slide: true };
  p.steps[1] = { state: "note", note: 48, accent: false, slide: false };
  p.endStep = 1;
  return p;
}

describe("PreviewEngine", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("schedules note on/off pairs on the configured channel with timestamps", () => {
    const { engine, sent } = makeEngine(twoNotePattern());
    engine.start();
    const first = sent[0];
    expect(first.data).toEqual([0x93, 36, 80]); // channel 4
    expect(first.at).toBe(1000 + START_DELAY_MS);
    expect(sent.map((s) => s.data[0] & 0xf0)).toContain(0x80);
    expect(sent.find((s) => s.data[1] === 48)?.data[2]).toBe(127);
    engine.stop();
  });

  it("keeps scheduling passes as time advances", () => {
    const { engine, sent, setNow } = makeEngine(twoNotePattern());
    engine.start();
    const after1 = sent.length;
    setNow(1000 + 500);
    engine.tick();
    expect(sent.length).toBeGreaterThan(after1);
    engine.stop();
  });

  it("never dispatches events beyond the lookahead horizon", () => {
    const pattern = emptyPattern(); // 16 steps -> 2000ms loop at 120bpm
    pattern.steps.forEach((s) => (s.state = "note"));
    const { engine, sent, setNow } = makeEngine(pattern);
    engine.start();
    const horizon = 1000 + 150;
    expect(sent.length).toBeGreaterThan(0);
    expect(sent.length).toBeLessThan(8);
    expect(sent.every((s) => (s.at ?? 0) < horizon)).toBe(true);
    setNow(2500);
    engine.tick();
    expect(sent.every((s) => (s.at ?? 0) < 2500 + 150)).toBe(true);
    expect(sent.length).toBeGreaterThan(16);
    engine.stop();
  });

  it("silences used notes, clears the platform queue, and sends all-notes-off on stop", () => {
    const { engine, sent, clearedCount } = makeEngine(twoNotePattern());
    engine.start();
    sent.length = 0;
    engine.stop();
    expect(clearedCount()).toBe(1);
    expect(sent).toContainEqual({ data: [0x83, 36, 0], at: undefined });
    expect(sent).toContainEqual({ data: [0x83, 48, 0], at: undefined });
    expect(sent.at(-1)?.data).toEqual([0xb3, 123, 0]);
  });

  it("sends a delayed safety flush for events already in flight", () => {
    const { engine, sent } = makeEngine(twoNotePattern());
    engine.start();
    engine.stop();
    sent.length = 0;
    vi.advanceTimersByTime(300);
    expect(sent.at(-1)?.data).toEqual([0xb3, 123, 0]);
  });

  it("cancels the safety flush when playback restarts quickly", () => {
    const { engine, sent } = makeEngine(twoNotePattern());
    engine.start();
    engine.stop();
    engine.start();
    sent.length = 0;
    vi.advanceTimersByTime(300);
    expect(sent.filter((s) => s.data[1] === 123)).toHaveLength(0);
    engine.stop();
  });

  it("reports the playhead step from the current pass", () => {
    const { engine, setNow } = makeEngine(twoNotePattern());
    engine.start(); // pass starts at 1080, step = 125ms
    setNow(1080 + 130);
    expect(engine.position()).toBe(1);
    engine.stop();
    expect(engine.position()).toBeNull();
  });

  it("reports null position before the first pass begins", () => {
    const { engine } = makeEngine(twoNotePattern());
    engine.start();
    expect(engine.position()).toBeNull();
  });

  it("reports the ordinal of the currently sounding pass (for the song cursor)", () => {
    const { engine, setNow } = makeEngine(twoNotePattern()); // 250ms loop, first pass at 1010
    engine.start();
    expect(engine.playingPass()).toBeNull(); // now=1000, before first pass
    setNow(1100);
    engine.tick();
    expect(engine.playingPass()).toBe(0);
    setNow(1300);
    engine.tick();
    expect(engine.playingPass()).toBe(1);
    engine.stop();
    expect(engine.playingPass()).toBeNull();
  });

  it("dispatches CC102 on the configured channel for slides", () => {
    const { engine, sent } = makeEngine(slidePattern());
    engine.start();
    const cc = sent.filter((s) => s.data[0] === 0xb3 && s.data[1] === 102);
    expect(cc.some((s) => s.data[2] === 127)).toBe(true); // engaged for the slide
    engine.stop();
  });

  it("clears slide state (CC102=0) and sends all-notes-off on stop", () => {
    const { engine, sent } = makeEngine(slidePattern());
    engine.start();
    sent.length = 0;
    engine.stop();
    expect(sent).toContainEqual({ data: [0xb3, 102, 0], at: undefined });
    expect(sent.at(-1)?.data).toEqual([0xb3, 123, 0]);
  });

  it("does not flush notes from a previous play session after restart", () => {
    const pattern = twoNotePattern();
    const { engine, sent } = makeEngine(pattern);
    engine.start();
    engine.stop();
    // switch to a pattern using a different note, play and stop again
    pattern.steps[0] = { state: "note", note: 60, accent: false, slide: false };
    pattern.steps[1] = { state: "rest", note: 48, accent: false, slide: false };
    engine.start();
    sent.length = 0;
    engine.stop();
    const offNotes = sent.filter((s) => (s.data[0] & 0xf0) === 0x80).map((s) => s.data[1]);
    expect(offNotes).toContain(60);
    expect(offNotes).not.toContain(36); // from the first session, already cleared
  });

  it("does not hang on a degenerate (zero) tempo", () => {
    const { engine } = makeEngine(twoNotePattern(), 0);
    expect(() => engine.start()).not.toThrow();
    engine.stop();
  });
});
