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

/** Thrown mid-write so the caller can tell the user exactly what landed. */
export class PartialWriteError extends Error {
  readonly writtenLabels: string[];
  readonly failedLabel: string;
  constructor(writtenLabels: string[], failedLabel: string, cause: unknown) {
    super(
      `Write failed at slot ${failedLabel} after writing ${writtenLabels.length} slot(s): ` +
        (cause instanceof Error ? cause.message : String(cause)),
    );
    this.name = "PartialWriteError";
    this.writtenLabels = writtenLabels;
    this.failedLabel = failedLabel;
  }
}

/** A few slot files spread across the groups — a cheap TB-03 fingerprint. */
const FINGERPRINT_SLOTS = [0, 23, 24, 71, 95];

export async function resolveBackupDir(picked: FileSystemDirectoryHandle): Promise<FileSystemDirectoryHandle> {
  let backup = picked;
  try {
    backup = await picked.getDirectoryHandle("BACKUP");
  } catch {
    // Maybe the user picked the BACKUP folder directly — fall through.
  }
  // Prove it's really a TB-03 backup folder before we ever write into it.
  for (const slot of FINGERPRINT_SLOTS) {
    try {
      await backup.getFileHandle(slotFilename(slot));
    } catch {
      throw new Error(`missing ${slotFilename(slot)} — not a TB-03 BACKUP folder`);
    }
  }
  return backup;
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

/**
 * Writes the non-null slots (and, if given, the 7 track files). Untouched
 * slots keep whatever the device holds.
 *
 * Two-phase for safety: serialize every target FIRST (so a malformed pattern
 * aborts before a single byte is written — no data-driven partial writes),
 * then write. If an I/O error still occurs mid-write, throws PartialWriteError
 * naming exactly which slots landed so the caller can guide recovery.
 */
export async function writeSlots(
  backup: FileSystemDirectoryHandle,
  slots: (Pattern | null)[],
  trackFiles?: { index: number; text: string }[] | null,
): Promise<number> {
  await assertWritable(backup);

  // Phase 1: serialize + validate everything up front.
  const jobs: { name: string; label: string; text: string }[] = [];
  for (let i = 0; i < SLOT_COUNT; i++) {
    const pattern = slots[i];
    if (!pattern) continue;
    jobs.push({ name: slotFilename(i), label: slotLabel(i), text: serializePatternPrm(pattern) });
  }
  if (trackFiles) {
    for (const tf of trackFiles) {
      jobs.push({ name: trackFilename(tf.index), label: `track ${tf.index + 1}`, text: tf.text });
    }
  }

  // Phase 2: write. create:false means a missing file (not a TB-03 folder)
  // aborts — here, before any write, because fingerprinting ran in phase 1.
  const written: string[] = [];
  for (const job of jobs) {
    try {
      const handle = await backup.getFileHandle(job.name);
      const writable = await handle.createWritable();
      await writable.write(job.text);
      await writable.close();
      written.push(job.label);
    } catch (e) {
      throw new PartialWriteError(written, job.label, e);
    }
  }
  return written.filter((l) => !l.startsWith("track ")).length;
}

async function assertWritable(backup: FileSystemDirectoryHandle): Promise<void> {
  const handle = backup as FileSystemDirectoryHandle & {
    queryPermission?: (d: { mode: string }) => Promise<PermissionState>;
    requestPermission?: (d: { mode: string }) => Promise<PermissionState>;
  };
  if (!handle.queryPermission) return; // older browsers: let the write attempt surface failure
  let state = await handle.queryPermission({ mode: "readwrite" });
  if (state === "prompt") state = (await handle.requestPermission?.({ mode: "readwrite" })) ?? state;
  if (state !== "granted") throw new Error("Write permission for the device folder was not granted");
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
