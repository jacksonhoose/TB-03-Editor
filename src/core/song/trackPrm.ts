import { MAX_BARS, type BarEntry, type Song } from "./model";

export interface Track {
  /** BARS value — the playback length. */
  barsUsed: number;
  dsBar: number;
  /** Exactly 256 bar entries. */
  bars: BarEntry[];
}

const BAR_LINE = /^BAR (\d+)\t= PATTERN=(\d+) TRANSPOSE=(-?\d+)$/;

export function parseTrackPrm(text: string): Track {
  const lines = text.split("\n").map((l) => (l.endsWith("\r") ? l.slice(0, -1) : l));
  if (lines.at(-1) === "") lines.pop();
  if (lines.length !== 2 + MAX_BARS) {
    throw new Error(`Expected ${2 + MAX_BARS} lines, got ${lines.length}`);
  }
  const barsUsed = parseKey(lines[0], "BARS");
  const dsBar = parseKey(lines[1], "DS_BAR");
  const bars: BarEntry[] = lines.slice(2).map((line, i) => {
    const m = BAR_LINE.exec(line);
    if (!m) throw new Error(`Malformed bar line ${i + 1}: ${JSON.stringify(line)}`);
    if (Number(m[1]) !== i + 1) throw new Error(`Bar line out of order: expected ${i + 1}, got ${m[1]}`);
    return { pattern: Number(m[2]), transpose: Number(m[3]) };
  });
  return { barsUsed, dsBar, bars };
}

export function serializeTrackPrm(track: Track): string {
  if (track.bars.length !== MAX_BARS) throw new Error(`Track must have exactly ${MAX_BARS} bars`);
  if (!Number.isInteger(track.barsUsed) || track.barsUsed < 0 || track.barsUsed > MAX_BARS) {
    throw new Error(`BARS out of range: ${track.barsUsed}`);
  }
  if (!Number.isInteger(track.dsBar) || track.dsBar < 0) throw new Error(`DS_BAR out of range: ${track.dsBar}`);
  track.bars.forEach((b, i) => {
    if (!Number.isInteger(b.pattern) || b.pattern < 0 || b.pattern > 23) {
      throw new Error(`Bar ${i + 1}: PATTERN must be 0-23, got ${b.pattern}`);
    }
    if (!Number.isInteger(b.transpose)) throw new Error(`Bar ${i + 1}: TRANSPOSE must be an integer`);
  });
  const lines = [
    `BARS\t= ${track.barsUsed}`,
    `DS_BAR\t= ${track.dsBar}`,
    ...track.bars.map((b, i) => `BAR ${i + 1}\t= PATTERN=${b.pattern} TRANSPOSE=${b.transpose}`),
  ];
  return lines.join("\n") + "\n";
}

/**
 * Build a track file from a Song: its bars first, zeros to 256. BARS is the
 * 0-based index of the last bar (verified on hardware: the device encodes a
 * 1-bar track as BARS=0), so an N-bar song writes BARS = N-1.
 */
export function songToTrackText(song: Song): string {
  const bars: BarEntry[] = Array.from({ length: MAX_BARS }, (_, i) => song.bars[i] ?? { pattern: 0, transpose: 0 });
  const used = Math.min(song.bars.length, MAX_BARS);
  return serializeTrackPrm({ barsUsed: Math.max(0, used - 1), dsBar: song.dsBar || 0, bars });
}

function parseKey(line: string | undefined, key: string): number {
  const m = new RegExp(`^${key}\t= (-?\\d+)$`).exec(line ?? "");
  if (!m) throw new Error(`Malformed ${key} line: ${JSON.stringify(line)}`);
  return Number(m[1]);
}
