import { describe, expect, it } from "vitest";
import { parseSlotFilename, slotFilename, trackFilename } from "./files";
import { readDevice, resolveBackupDir, writeSlots } from "./backupDrive";
import { emptyPattern } from "../pattern/model";
import { serializePatternPrm } from "../pattern/prm";
import { emptySlots, slotLabel, slotSection } from "../library/types";

describe("slot filenames", () => {
  it("maps slot indexes to device filenames", () => {
    expect(slotFilename(0)).toBe("TB03_PTN1_01.PRM");
    expect(slotFilename(23)).toBe("TB03_PTN1_24.PRM");
    expect(slotFilename(24)).toBe("TB03_PTN2_01.PRM");
    expect(slotFilename(95)).toBe("TB03_PTN4_24.PRM");
    expect(trackFilename(0)).toBe("TB03_TRACK1.PRM");
    expect(trackFilename(6)).toBe("TB03_TRACK7.PRM");
  });

  it("round-trips through parseSlotFilename", () => {
    for (let i = 0; i < 96; i++) expect(parseSlotFilename(slotFilename(i))).toBe(i);
    expect(parseSlotFilename("TB03_TRACK1.PRM")).toBeNull();
    expect(parseSlotFilename("TB03_PTN5_01.PRM")).toBeNull();
  });

  it("labels slots like the device", () => {
    expect(slotLabel(0)).toBe("1-01");
    expect(slotLabel(95)).toBe("4-24");
    expect(slotSection(0)).toBe("A");
    expect(slotSection(8)).toBe("B");
    expect(slotSection(23)).toBe("C");
  });
});

/** Minimal in-memory stand-in for a FileSystemDirectoryHandle. */
function fakeBackupDir(files: Map<string, string>) {
  return {
    async getFileHandle(name: string, opts?: { create?: boolean }) {
      if (!files.has(name) && !opts?.create) throw new DOMException("NotFound", "NotFoundError");
      if (!files.has(name)) files.set(name, "");
      return {
        async getFile() {
          return { text: async () => files.get(name)! };
        },
        async createWritable() {
          return {
            async write(text: string) {
              files.set(name, text);
            },
            async close() {},
          };
        },
      };
    },
    async getDirectoryHandle() {
      throw new DOMException("NotFound", "NotFoundError");
    },
  } as unknown as FileSystemDirectoryHandle;
}

function fullDeviceFiles(): Map<string, string> {
  const files = new Map<string, string>();
  for (let i = 0; i < 96; i++) {
    const p = emptyPattern();
    p.steps[0] = { state: "note", note: 24 + (i % 48), accent: false, slide: false };
    files.set(slotFilename(i), serializePatternPrm(p));
  }
  for (let t = 0; t < 7; t++) files.set(trackFilename(t), `BARS\t= 16\nDS_BAR\t= 0\n`);
  return files;
}

describe("backup drive IO", () => {
  it("reads all 96 patterns and 7 raw track files", async () => {
    const dir = fakeBackupDir(fullDeviceFiles());
    const contents = await readDevice(dir);
    expect(contents.slots).toHaveLength(96);
    expect(contents.slots[1].steps[0].note).toBe(25);
    expect(contents.tracks).toHaveLength(7);
    expect(contents.tracks[0]).toContain("BARS");
  });

  it("writes only assigned slots and reports the count", async () => {
    const files = fullDeviceFiles();
    const before = files.get(slotFilename(1))!;
    const dir = fakeBackupDir(files);
    const slots = emptySlots();
    const edited = emptyPattern();
    edited.steps[0] = { state: "note", note: 60, accent: true, slide: true };
    slots[0] = edited;
    const written = await writeSlots(dir, slots);
    expect(written).toBe(1);
    expect(files.get(slotFilename(0))).toContain("NOTE=60 ACCENT=1 SLIDE=1");
    expect(files.get(slotFilename(1))).toBe(before);
  });

  it("refuses to write into a folder missing the device files", async () => {
    const dir = fakeBackupDir(new Map());
    const slots = emptySlots();
    slots[0] = emptyPattern();
    await expect(writeSlots(dir, slots)).rejects.toThrow();
  });

  it("resolveBackupDir accepts the BACKUP folder itself", async () => {
    const dir = fakeBackupDir(fullDeviceFiles());
    expect(await resolveBackupDir(dir)).toBe(dir);
    await expect(resolveBackupDir(fakeBackupDir(new Map()))).rejects.toThrow();
  });
});
