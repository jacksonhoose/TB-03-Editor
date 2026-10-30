/**
 * Standard Roland SysEx checksum: the low 7 bits of (128 - sum(bytes) % 128).
 * Computed over the address + data bytes of a DT1/RQ1 message.
 */
export function rolandChecksum(bytes: ArrayLike<number>): number {
  let sum = 0;
  for (let i = 0; i < bytes.length; i++) sum += bytes[i];
  return (128 - (sum % 128)) & 0x7f;
}

export const ROLAND_ID = 0x41;

// TB-03-specific model ID, RQ1/DT1 framing, and the pattern address map are
// filled in from docs/research/tb03-sysex-protocol.md once verified against
// the real device.
