import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parsePatternPrm, serializePatternPrm } from "./prm";
import { emptyPattern } from "./model";

// Synthetic .PRM files in the exact device format, covering the features the
// codec must preserve. (The real-device corpus is exercised separately below,
// from the gitignored snapshots/ folder — see the final describe block.)
const SAMPLES: Record<string, string> = {
  "full 16-step with accent, slide, tie": [
    "END_STEP\t= 15",
    "TRIPLET\t= 0",
    ...Array.from({ length: 16 }, (_, i) => {
      const state = i === 5 ? 0 : i === 6 ? 2 : 1; // step 6 rest, step 7 tie
      const accent = i % 4 === 0 ? 1 : 0;
      const slide = i === 2 || i === 6 ? 1 : 0; // slide on a note and on a tie
      return `STEP ${i + 1}\t= STATE=${state} NOTE=${24 + i} ACCENT=${accent} SLIDE=${slide}`;
    }),
  ].join("\n") + "\n",

  "short pattern (END_STEP 7) with steps past the end": [
    "END_STEP\t= 7",
    "TRIPLET\t= 0",
    ...Array.from({ length: 16 }, (_, i) => `STEP ${i + 1}\t= STATE=${i < 8 ? 1 : 0} NOTE=${48} ACCENT=0 SLIDE=0`),
  ].join("\n") + "\n",

  "triplet grid": [
    "END_STEP\t= 11",
    "TRIPLET\t= 1",
    ...Array.from({ length: 16 }, (_, i) => `STEP ${i + 1}\t= STATE=1 NOTE=${36} ACCENT=0 SLIDE=0`),
  ].join("\n") + "\n",
};

describe("parsePatternPrm", () => {
  it("decodes fields from a representative pattern", () => {
    const p = parsePatternPrm(SAMPLES["full 16-step with accent, slide, tie"]);
    expect(p.endStep).toBe(15);
    expect(p.triplet).toBe(false);
    expect(p.steps[0]).toEqual({ state: "note", note: 24, accent: true, slide: false });
    expect(p.steps[2].slide).toBe(true);
    expect(p.steps[5].state).toBe("rest");
    expect(p.steps[6]).toEqual({ state: "tie", note: 30, accent: false, slide: true });
  });

  it("reads END_STEP as the 0-based last step and keeps steps past it", () => {
    const p = parsePatternPrm(SAMPLES["short pattern (END_STEP 7) with steps past the end"]);
    expect(p.endStep).toBe(7); // 8-step pattern
    expect(p.steps).toHaveLength(16);
  });

  it("decodes the triplet flag", () => {
    expect(parsePatternPrm(SAMPLES["triplet grid"]).triplet).toBe(true);
  });

  it("tolerates CRLF line endings", () => {
    const crlf = SAMPLES["triplet grid"].replace(/\n/g, "\r\n");
    expect(parsePatternPrm(crlf).endStep).toBe(11);
  });

  it.each([
    ["truncated", "END_STEP\t= 15\nTRIPLET\t= 0\n"],
    ["bad state", sampleWith("STATE=3 NOTE=36 ACCENT=0 SLIDE=0")],
    ["double space separators", sampleWith("STATE=1  NOTE=36 ACCENT=0 SLIDE=0")],
    ["note above 127", sampleWith("STATE=1 NOTE=200 ACCENT=0 SLIDE=0")],
  ])("rejects malformed input: %s", (_name, text) => {
    expect(() => parsePatternPrm(text)).toThrow();
  });
});

describe("serializePatternPrm", () => {
  it("round-trips every sample byte-identically", () => {
    for (const [name, text] of Object.entries(SAMPLES)) {
      expect(serializePatternPrm(parsePatternPrm(text)), name).toBe(text);
    }
  });

  it("serializes an empty pattern to the device shape", () => {
    const text = serializePatternPrm(emptyPattern());
    expect(text).toMatch(/^END_STEP\t= 15\nTRIPLET\t= 0\nSTEP 1\t= STATE=0 NOTE=48/);
    expect(parsePatternPrm(text)).toEqual(emptyPattern());
  });

  it("refuses to emit a file the hardware couldn't have written", () => {
    const bad = emptyPattern();
    bad.steps[0] = { state: "note", note: 200, accent: false, slide: false };
    expect(() => serializePatternPrm(bad)).toThrow(/NOTE/);

    const badEnd = emptyPattern();
    badEnd.endStep = 16;
    expect(() => serializePatternPrm(badEnd)).toThrow(/END_STEP/);

    const fractional = emptyPattern();
    fractional.steps[0] = { state: "note", note: 36.5, accent: false, slide: false };
    expect(() => serializePatternPrm(fractional)).toThrow(/NOTE/);
  });
});

// Exhaustive check against a real device dump when one exists locally
// (snapshots/ is gitignored, so this only runs on a machine with a dump).
const snapshotsRoot = join(import.meta.dirname, "../../../snapshots");
describe.skipIf(!existsSync(snapshotsRoot))("device snapshot round-trip", () => {
  it("round-trips every real pattern file byte-identically", () => {
    let checked = 0;
    for (const snapshot of readdirSync(snapshotsRoot)) {
      const backup = join(snapshotsRoot, snapshot, "BACKUP");
      if (!existsSync(backup)) continue;
      for (const file of readdirSync(backup).filter((f: string) => /^TB03_PTN\d_\d+\.PRM$/.test(f))) {
        const text = readFileSync(join(backup, file), "utf8");
        expect(serializePatternPrm(parsePatternPrm(text)), `${snapshot}/${file}`).toBe(text);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});

function sampleWith(stepBody: string): string {
  const steps = Array.from({ length: 16 }, (_, i) => `STEP ${i + 1}\t= ${stepBody}`);
  return `END_STEP\t= 15\nTRIPLET\t= 0\n${steps.join("\n")}\n`;
}
