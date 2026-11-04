import { SLOT_COUNT, emptySlots, slotLabel } from "../library/types";
import type { Pattern } from "../pattern/model";
import { parsePatternPrm, serializePatternPrm } from "../pattern/prm";
import { TRACK_COUNT, slotFilename, trackFilename } from "./files";

/**
 * Backend-agnostic I/O against the TB-03's mounted backup folder. A `BackupFolder`
 * reads/writes the device's `.PRM` files; concrete backends supply it:
 *  - web:      File System Access API (webBackend.ts)
 *  - electron: Node fs over IPC (electronBackend.ts)
 * Everything here operates on that interface, so the logic — and its safety —
 * is shared by both.
 */
export interface BackupFolder {
  /** Human-readable name of the drive/folder, for display. */
  readonly name: string;
  readText(filename: string): Promise<string>;
  writeText(filename: string, text: string): Promise<void>;
  /** Cheap check that the drive is still mounted (false once it unmounts). */
  isMounted(): Promise<boolean>;
  /** Optional pre-write check (e.g. the web permission prompt). */
  ensureWritable?(): Promise<void>;
}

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

/** Prove it's really a TB-03 backup folder before we ever write into it. */
export async function fingerprint(folder: BackupFolder): Promise<void> {
  for (const slot of FINGERPRINT_SLOTS) {
    try {
      await folder.readText(slotFilename(slot));
    } catch {
      throw new Error(`missing ${slotFilename(slot)} — not a TB-03 BACKUP folder`);
    }
  }
}

export async function readDevice(folder: BackupFolder): Promise<DeviceContents> {
  const slots: Pattern[] = [];
  for (let i = 0; i < SLOT_COUNT; i++) {
    const text = await folder.readText(slotFilename(i));
    try {
      slots.push(parsePatternPrm(text));
    } catch (e) {
      throw new Error(`${slotFilename(i)}: ${e instanceof Error ? e.message : e}`);
    }
  }
  const tracks: string[] = [];
  for (let i = 0; i < TRACK_COUNT; i++) {
    tracks.push(await folder.readText(trackFilename(i)));
  }
  return { slots, tracks };
}

/**
 * Writes the non-null slots (and, if given, specific track files). Untouched
 * slots keep whatever the device holds.
 *
 * Two-phase for safety: serialize every target FIRST (so a malformed pattern
 * aborts before a single byte is written — no data-driven partial writes),
 * then write. If an I/O error still occurs mid-write, throws PartialWriteError
 * naming exactly which slots landed so the caller can guide recovery.
 */
export async function writeSlots(
  folder: BackupFolder,
  slots: (Pattern | null)[],
  trackFiles?: { index: number; text: string }[] | null,
): Promise<number> {
  await folder.ensureWritable?.();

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

  // Phase 2: write. A missing file (not a TB-03 folder) aborts — but
  // fingerprinting already proved the folder, so this only sees real I/O errors.
  const written: string[] = [];
  for (const job of jobs) {
    try {
      await folder.writeText(job.name, job.text);
      written.push(job.label);
    } catch (e) {
      throw new PartialWriteError(written, job.label, e);
    }
  }
  return written.filter((l) => !l.startsWith("track ")).length;
}

export function fromDeviceSlots(contents: DeviceContents): (Pattern | null)[] {
  const slots = emptySlots();
  contents.slots.forEach((p, i) => (slots[i] = p));
  return slots;
}
