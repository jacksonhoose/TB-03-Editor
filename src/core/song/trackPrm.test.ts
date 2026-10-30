import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseTrackPrm, serializeTrackPrm, songToTrackText } from "./trackPrm";
import type { Song } from "./model";

function synthetic(barsUsed: number, dsBar: number, head: [number, number][]): string {
  const lines = [`BARS\t= ${barsUsed}`, `DS_BAR\t= ${dsBar}`];
  for (let i = 0; i < 256; i++) {
    const [p, t] = head[i] ?? [0, 0];
    lines.push(`BAR ${i + 1}\t= PATTERN=${p} TRANSPOSE=${t}`);
  }
  return lines.join("\n") + "\n";
}

describe("parseTrackPrm", () => {
  it("decodes header and bars", () => {
    const t = parseTrackPrm(synthetic(3, 2, [[20, 0], [10, 5], [0, -3]]));
    expect(t.barsUsed).toBe(3);
    expect(t.dsBar).toBe(2);
    expect(t.bars).toHaveLength(256);
    expect(t.bars[0]).toEqual({ pattern: 20, transpose: 0 });
    expect(t.bars[1]).toEqual({ pattern: 10, transpose: 5 });
    expect(t.bars[2]).toEqual({ pattern: 0, transpose: -3 });
  });

  it("tolerates CRLF", () => {
    const crlf = synthetic(1, 0, [[5, 0]]).replace(/\n/g, "\r\n");
    expect(parseTrackPrm(crlf).bars[0].pattern).toBe(5);
  });
});

describe("serializeTrackPrm", () => {
  it("round-trips synthetic tracks byte-identically", () => {
    const text = synthetic(4, 1, [[1, 0], [8, 2], [16, -1], [23, 12]]);
    expect(serializeTrackPrm(parseTrackPrm(text))).toBe(text);
  });

  it("refuses a pattern index outside 0-23", () => {
    const bad = parseTrackPrm(synthetic(1, 0, [[0, 0]]));
    bad.bars[0].pattern = 24;
    expect(() => serializeTrackPrm(bad)).toThrow(/PATTERN/);
  });
});

describe("songToTrackText", () => {
  const song: Song = {
    id: "s",
    name: "x",
    setId: "set",
    track: 1,
    bars: [{ pattern: 20, transpose: 0 }, { pattern: 10, transpose: 7 }],
    dsBar: 0,
    createdAt: 0,
  };

  it("writes BARS as the 0-based last-bar index, the song's bars first, zeros after, 256 bar lines", () => {
    const text = songToTrackText(song); // 2 bars → BARS=1
    expect(text).toMatch(/^BARS\t= 1\nDS_BAR\t= 0\nBAR 1\t= PATTERN=20 TRANSPOSE=0\nBAR 2\t= PATTERN=10 TRANSPOSE=7\n/);
    const parsed = parseTrackPrm(text);
    expect(parsed.barsUsed).toBe(1);
    expect(parsed.bars[2]).toEqual({ pattern: 0, transpose: 0 });
    expect(parsed.bars).toHaveLength(256);
  });

  it("encodes bar count as count-1 (device writes a 1-bar track as BARS=0)", () => {
    const oneBar = { ...song, bars: [{ pattern: 0, transpose: 0 }] };
    expect(songToTrackText(oneBar)).toMatch(/^BARS\t= 0\n/);
    const fourBars = { ...song, bars: Array.from({ length: 4 }, () => ({ pattern: 0, transpose: 0 })) };
    expect(songToTrackText(fourBars)).toMatch(/^BARS\t= 3\n/);
  });
});

// Byte-identical round-trip against real device track files, when present.
const snapshotsRoot = join(import.meta.dirname, "../../../snapshots");
describe.skipIf(!existsSync(snapshotsRoot))("device track round-trip", () => {
  it("round-trips every real TB03_TRACK file byte-identically", () => {
    let checked = 0;
    for (const snapshot of readdirSync(snapshotsRoot)) {
      const backup = join(snapshotsRoot, snapshot, "BACKUP");
      if (!existsSync(backup)) continue;
      for (const file of readdirSync(backup).filter((f: string) => /^TB03_TRACK\d\.PRM$/.test(f))) {
        const text = readFileSync(join(backup, file), "utf8");
        expect(serializeTrackPrm(parseTrackPrm(text)), `${snapshot}/${file}`).toBe(text);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});
