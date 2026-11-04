import { describe, expect, it } from "vitest";
import { parseSlotFilename, slotFilename, trackFilename } from "./files";
import { fingerprint, PartialWriteError, readDevice, writeSlots, type BackupFolder } from "./backupDrive";
import { emptyPattern, type Pattern } from "../pattern/model";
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

/** Minimal in-memory BackupFolder. `failOn` makes a write to a given filename
 * throw, to exercise mid-write failure. Writing a missing file throws, matching
 * the web backend's create:false semantics. */
function fakeBackupDir(files: Map<string, string>, failOn?: string): BackupFolder {
  return {
    name: "TB-03",
    async isMounted() {
      return files.size > 0;
    },
    async readText(filename: string) {
      if (!files.has(filename)) throw new Error(`NotFound: ${filename}`);
      return files.get(filename)!;
    },
    async writeText(filename: string, text: string) {
      if (filename === failOn) throw new Error("simulated I/O failure");
      if (!files.has(filename)) throw new Error(`NotFound: ${filename}`);
      files.set(filename, text);
    },
  };
}

/** A pattern the editor can't produce (note out of 0-127) — for validation tests. */
function corruptPattern(): Pattern {
  const p = emptyPattern();
  p.steps[0] = { state: "note", note: 200, accent: false, slide: false };
  return p;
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

  it("writes the given track files (sparse) back", async () => {
    const files = fullDeviceFiles();
    const dir = fakeBackupDir(files);
    // write only track 3 (index 2), leaving the others untouched
    const before6 = files.get(trackFilename(5));
    await writeSlots(dir, emptySlots(), [{ index: 2, text: "BARS\t= 9\nDS_BAR\t= 0\n" }]);
    expect(files.get(trackFilename(2))).toBe("BARS\t= 9\nDS_BAR\t= 0\n");
    expect(files.get(trackFilename(5))).toBe(before6);
  });

  it("refuses to write into a folder missing the device files", async () => {
    const dir = fakeBackupDir(new Map());
    const slots = emptySlots();
    slots[0] = emptyPattern();
    await expect(writeSlots(dir, slots)).rejects.toThrow();
  });

  it("validates all patterns BEFORE writing any — a bad pattern causes no partial write", async () => {
    const files = fullDeviceFiles();
    const untouched = files.get(slotFilename(0))!;
    const dir = fakeBackupDir(files);
    const slots = emptySlots();
    slots[0] = emptyPattern(); // fine
    slots[50] = corruptPattern(); // note 200 -> serialize throws in phase 1
    await expect(writeSlots(dir, slots)).rejects.toThrow(/NOTE/);
    expect(files.get(slotFilename(0))).toBe(untouched); // nothing written
  });

  it("reports which slots were written when an I/O error hits mid-write", async () => {
    const files = fullDeviceFiles();
    const dir = fakeBackupDir(files, slotFilename(24)); // slot 2-01 fails
    const slots = emptySlots();
    slots[0] = emptyPattern();
    slots[1] = emptyPattern();
    slots[24] = emptyPattern();
    slots[25] = emptyPattern();
    const err = await writeSlots(dir, slots).catch((e) => e);
    expect(err).toBeInstanceOf(PartialWriteError);
    expect(err.writtenLabels).toEqual(["1-01", "1-02"]);
    expect(err.failedLabel).toBe("2-01");
  });

  it("fingerprint accepts a real backup folder and rejects decoys", async () => {
    await expect(fingerprint(fakeBackupDir(fullDeviceFiles()))).resolves.toBeUndefined();
    await expect(fingerprint(fakeBackupDir(new Map()))).rejects.toThrow();
    // a folder with only slot 0 is not enough (fuller fingerprint)
    const onlySlot0 = new Map([[slotFilename(0), serializePatternPrm(emptyPattern())]]);
    await expect(fingerprint(fakeBackupDir(onlySlot0))).rejects.toThrow();
  });
});
