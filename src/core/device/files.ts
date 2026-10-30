import { GROUP_COUNT, SLOTS_PER_GROUP, SLOT_COUNT } from "../library/types";

export const TRACK_COUNT = 7;

/** Slot index (0-95) → the device's backup filename. */
export function slotFilename(index: number): string {
  if (index < 0 || index >= SLOT_COUNT) throw new Error(`Slot out of range: ${index}`);
  const group = Math.floor(index / SLOTS_PER_GROUP) + 1;
  const number = (index % SLOTS_PER_GROUP) + 1;
  return `TB03_PTN${group}_${String(number).padStart(2, "0")}.PRM`;
}

/** Backup filename → slot index, or null for non-pattern files. */
export function parseSlotFilename(name: string): number | null {
  const m = /^TB03_PTN([1-4])_(\d{2})\.PRM$/.exec(name);
  if (!m) return null;
  const group = Number(m[1]);
  const number = Number(m[2]);
  if (group > GROUP_COUNT || number < 1 || number > SLOTS_PER_GROUP) return null;
  return (group - 1) * SLOTS_PER_GROUP + (number - 1);
}

export function trackFilename(index: number): string {
  if (index < 0 || index >= TRACK_COUNT) throw new Error(`Track out of range: ${index}`);
  return `TB03_TRACK${index + 1}.PRM`;
}
