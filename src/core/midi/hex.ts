export function toHex(bytes: ArrayLike<number>): string {
  return Array.from(bytes, (b) => b.toString(16).toUpperCase().padStart(2, "0")).join(" ");
}

export function parseHex(text: string): Uint8Array {
  const tokens = text
    .replace(/0x/gi, "")
    .split(/[\s,]+/)
    .filter(Boolean);
  const bytes = tokens.map((t) => {
    const value = Number.parseInt(t, 16);
    if (Number.isNaN(value) || value < 0 || value > 0xff) {
      throw new Error(`Invalid hex byte: "${t}"`);
    }
    return value;
  });
  return Uint8Array.from(bytes);
}
