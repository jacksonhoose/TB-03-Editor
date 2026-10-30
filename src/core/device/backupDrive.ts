import { SLOT_COUNT, emptySlots, slotLabel } from "../library/types";
import type { Pattern } from "../pattern/model";
import { parsePatternPrm, serializePatternPrm } from "../pattern/prm";
import { TRACK_COUNT, slotFilename, trackFilename } from "./files";

/**
 * File I/O against the TB-03's mounted backup drive (File System Access API).
 * The user picks either the volume root (containing BACKUP/) or the BACKUP
 * folder itself; everything here then works on the BACKUP directory handle.
 */

export interface DeviceContents {
  slots: Pattern[];
  /** Raw track file texts, preserved verbatim. */
  tracks: string[];
}

export async function resolveBackupDir(picked: FileSystemDirectoryHandle): Promise<FileSystemDirectoryHandle> {
  try {
    return await picked.getDirectoryHandle("BACKUP");
  } catch {
    // Maybe the user picked the BACKUP folder directly.
  }
  await picked.getFileHandle(slotFilename(0)); // throws if this isn't a backup dir
  return picked;
}

export async function readDevice(backup: FileSystemDirectoryHandle): Promise<DeviceContents> {
  const slots: Pattern[] = [];
  for (let i = 0; i < SLOT_COUNT; i++) {
    const text = await readText(backup, slotFilename(i));
    try {
      slots.push(parsePatternPrm(text));
    } catch (e) {
      throw new Error(`${slotFilename(i)}: ${e instanceof Error ? e.message : e}`);
    }
  }
  const tracks: string[] = [];
  for (let i = 0; i < TRACK_COUNT; i++) {
    tracks.push(await readText(backup, trackFilename(i)));
  }
  return { slots, tracks };
}

/** Writes the non-null slots; untouched slots keep whatever the device has. */
export async function writeSlots(
  backup: FileSystemDirectoryHandle,
  slots: (Pattern | null)[],
): Promise<number> {
  let written = 0;
  for (let i = 0; i < SLOT_COUNT; i++) {
    const pattern = slots[i];
    if (!pattern) continue;
    // The chart's recognized note range is 12-108; writing outside it is untested
    // territory on the hardware, so refuse rather than risk odd device behavior.
    const bad = pattern.steps.find((s) => s.note < 12 || s.note > 108);
    if (bad) throw new Error(`Slot ${slotLabel(i)}: note ${bad.note} is outside the device's 12-108 range`);
    // create:false — the file must already exist on a real device; its absence
    // means this is not a TB-03 backup folder, and we stop before damage.
    const handle = await backup.getFileHandle(slotFilename(i));
    const writable = await handle.createWritable();
    await writable.write(serializePatternPrm(pattern));
    await writable.close();
    written++;
  }
  return written;
}

async function readText(dir: FileSystemDirectoryHandle, name: string): Promise<string> {
  const handle = await dir.getFileHandle(name);
  const file = await handle.getFile();
  return file.text();
}

export function fromDeviceSlots(contents: DeviceContents): (Pattern | null)[] {
  const slots = emptySlots();
  contents.slots.forEach((p, i) => (slots[i] = p));
  return slots;
}
