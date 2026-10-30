import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PreviewEngine } from "./engine";
import { emptyPattern } from "../pattern/model";
import type { Pattern } from "../pattern/model";

interface Sent {
  data: number[];
  at?: number;
}

function makeEngine(pattern: Pattern, bpm = 120, channel = 4) {
  const sent: Sent[] = [];
  let now = 1000;
  const engine = new PreviewEngine({
    send: (data, at) => sent.push({ data: [...data], at }),
    now: () => now,
    getPattern: () => pattern,
    getBpm: () => bpm,
    getChannel: () => channel,
  });
  return { engine, sent, setNow: (t: number) => (now = t) };
}

function twoNotePattern(): Pattern {
  const p = emptyPattern();
  p.steps[0] = { state: "note", note: 36, accent: false, slide: false };
  p.steps[1] = { state: "note", note: 48, accent: true, slide: false };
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
    expect(first.at).toBe(1000 + 80);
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

  it("silences used notes and sends all-notes-off on stop", () => {
    const { engine, sent } = makeEngine(twoNotePattern());
    engine.start();
    sent.length = 0;
    engine.stop();
    expect(sent).toContainEqual({ data: [0x83, 36, 0], at: undefined });
    expect(sent).toContainEqual({ data: [0x83, 48, 0], at: undefined });
    expect(sent.at(-1)?.data).toEqual([0xb3, 123, 0]);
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
});
