import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parsePatternPrm, serializePatternPrm } from "./prm";
import { emptyPattern } from "./model";

const FIXTURES = join(import.meta.dirname, "fixtures");

describe("parsePatternPrm", () => {
  it("decodes a real factory pattern", () => {
    const pattern = parsePatternPrm(readFileSync(join(FIXTURES, "TB03_PTN1_01.PRM"), "utf8"));
    expect(pattern.endStep).toBe(15);
    expect(pattern.triplet).toBe(false);
    expect(pattern.steps).toHaveLength(16);
    expect(pattern.steps[0]).toEqual({ state: "note", note: 27, accent: false, slide: false });
    expect(pattern.steps[2]).toEqual({ state: "note", note: 41, accent: true, slide: true });
    // Rest steps keep their stored note value.
    expect(pattern.steps[3]).toEqual({ state: "rest", note: 48, accent: false, slide: false });
  });

  it("decodes ties", () => {
    const pattern = parsePatternPrm(readFileSync(join(FIXTURES, "TB03_PTN1_06.PRM"), "utf8"));
    expect(pattern.steps.some((s) => s.state === "tie")).toBe(true);
  });

  it.each([
    ["truncated", "END_STEP\t= 15\nTRIPLET\t= 0\n"],
    ["bad state", sampleWith("STATE=3 NOTE=36 ACCENT=0 SLIDE=0")],
    ["space separators", sampleWith("STATE=1  NOTE=36 ACCENT=0 SLIDE=0")],
  ])("rejects malformed input: %s", (_name, text) => {
    expect(() => parsePatternPrm(text)).toThrow();
  });
});

describe("serializePatternPrm", () => {
  it("round-trips fixtures byte-identically", () => {
    for (const file of readdirSync(FIXTURES)) {
      const text = readFileSync(join(FIXTURES, file), "utf8");
      expect(serializePatternPrm(parsePatternPrm(text)), file).toBe(text);
    }
  });

  it("serializes an empty pattern to the device shape", () => {
    const text = serializePatternPrm(emptyPattern());
    expect(text).toMatch(/^END_STEP\t= 15\nTRIPLET\t= 0\nSTEP 1\t= STATE=0/);
    expect(parsePatternPrm(text)).toEqual(emptyPattern());
  });
});

// Exhaustive check against a full device snapshot when one exists locally
// (snapshots/ is gitignored, so this only runs on machines with a dump).
const snapshotsRoot = join(import.meta.dirname, "../../../snapshots");
describe.skipIf(!existsSync(snapshotsRoot))("device snapshot round-trip", () => {
  it("round-trips every pattern file in every snapshot byte-identically", () => {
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
