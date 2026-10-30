import { describe, expect, it } from "vitest";
import { rolandChecksum } from "./roland";
import { parseHex, toHex } from "./hex";

describe("rolandChecksum", () => {
  it("matches the documented Roland example (address 01 00 00 23)", () => {
    // From Roland MIDI implementation manuals: 01+00+00+23 = 0x24 (36),
    // 128 - 36 = 92 = 0x5C.
    expect(rolandChecksum([0x01, 0x00, 0x00, 0x23])).toBe(0x5c);
  });

  it("wraps to 0 when the sum is a multiple of 128", () => {
    expect(rolandChecksum([0x40, 0x40])).toBe(0);
  });
});

describe("hex", () => {
  it("round-trips", () => {
    const bytes = parseHex("F0 41 10 00 F7");
    expect(toHex(bytes)).toBe("F0 41 10 00 F7");
  });

  it("tolerates 0x prefixes and commas", () => {
    expect(Array.from(parseHex("0xF0, 0x7E"))).toEqual([0xf0, 0x7e]);
  });

  it("rejects junk", () => {
    expect(() => parseHex("zz")).toThrow();
  });
});
