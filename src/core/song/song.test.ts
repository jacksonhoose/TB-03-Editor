import { describe, expect, it } from "vitest";
import { groupSlotBase, trackToGroup, type Song } from "./model";
import { barPattern, resolveSong } from "./sequence";
import { emptyPattern, type Pattern } from "../pattern/model";
import { emptySlots } from "../library/types";

describe("track → group mapping", () => {
  it("binds track pairs to groups I-IV", () => {
    expect([1, 2, 3, 4, 5, 6, 7].map(trackToGroup)).toEqual([0, 0, 1, 1, 2, 2, 3]);
  });

  it("locates each group's 24-slot window in a 96-slot set", () => {
    expect([1, 3, 5, 7].map(groupSlotBase)).toEqual([0, 24, 48, 72]);
  });
});

function noteAt(n: number): Pattern {
  const p = emptyPattern();
  p.steps[0] = { state: "note", note: n, accent: false, slide: false };
  return p;
}

function song(over: Partial<Song> = {}): Song {
  return { id: "s", name: "Song", setId: "set", track: 1, bars: [], dsBar: 0, createdAt: 0, ...over };
}

describe("barPattern", () => {
  it("resolves a bar to the set slot at (group base + in-group index)", () => {
    const slots = emptySlots();
    slots[0] = noteAt(36); // group I (track 1), pattern index 0
    slots[10] = noteAt(48); // pattern index 10 (B-3)
    const s = song({ track: 1, bars: [{ pattern: 10, transpose: 0 }] });
    expect(barPattern(s, slots, 0)?.steps[0].note).toBe(48);
  });

  it("reads from the correct group window for higher tracks", () => {
    const slots = emptySlots();
    slots[48 + 5] = noteAt(40); // group III (tracks 5,6), pattern index 5
    const s = song({ track: 5, bars: [{ pattern: 5, transpose: 0 }] });
    expect(barPattern(s, slots, 0)?.steps[0].note).toBe(40);
  });

  it("applies the bar's transpose", () => {
    const slots = emptySlots();
    slots[0] = noteAt(36);
    const s = song({ bars: [{ pattern: 0, transpose: 7 }] });
    expect(barPattern(s, slots, 0)?.steps[0].note).toBe(43);
  });

  it("returns null for an empty slot or out-of-range bar", () => {
    const slots = emptySlots();
    const s = song({ bars: [{ pattern: 3, transpose: 0 }] });
    expect(barPattern(s, slots, 0)).toBeNull(); // slot 3 empty
    expect(barPattern(s, slots, 9)).toBeNull(); // no 10th bar
  });

  it("resolveSong maps every bar", () => {
    const slots = emptySlots();
    slots[0] = noteAt(36);
    const s = song({ bars: [{ pattern: 0, transpose: 0 }, { pattern: 5, transpose: 0 }] });
    expect(resolveSong(s, slots).map((p) => p?.steps[0].note ?? null)).toEqual([36, null]);
  });
});
