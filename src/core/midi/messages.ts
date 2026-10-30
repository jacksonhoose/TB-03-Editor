/** Universal SysEx Identity Request, broadcast device ID (0x7F). */
export function identityRequest(): Uint8Array {
  return Uint8Array.from([0xf0, 0x7e, 0x7f, 0x06, 0x01, 0xf7]);
}

export interface IdentityReply {
  deviceId: number;
  manufacturerId: number[];
  family: number;
  member: number;
  version: string;
}

/** Parse a Universal Identity Reply (F0 7E dev 06 02 ...). Returns null for anything else. */
export function parseIdentityReply(data: Uint8Array): IdentityReply | null {
  if (data.length < 8 || data[0] !== 0xf0 || data[1] !== 0x7e || data[3] !== 0x06 || data[4] !== 0x02) {
    return null;
  }
  // Manufacturer ID is 1 byte, or 3 bytes when the first is 0x00.
  const mfrLen = data[5] === 0x00 ? 3 : 1;
  const body = Array.from(data.slice(5 + mfrLen, data.length - 1));
  const [famLo = 0, famHi = 0, memLo = 0, memHi = 0, ...version] = body;
  return {
    deviceId: data[2],
    manufacturerId: Array.from(data.slice(5, 5 + mfrLen)),
    family: famLo | (famHi << 7),
    member: memLo | (memHi << 7),
    version: version.join("."),
  };
}

export function isSysEx(data: Uint8Array): boolean {
  return data[0] === 0xf0;
}
