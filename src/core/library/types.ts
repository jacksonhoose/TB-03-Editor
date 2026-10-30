import type { Pattern } from "../pattern/model";

export const SLOT_COUNT = 96;
export const GROUP_COUNT = 4;
export const SLOTS_PER_GROUP = 24;

export interface LibraryPattern {
  id: string;
  name: string;
  tags: string[];
  pattern: Pattern;
  createdAt: number;
  updatedAt: number;
}

/**
 * A named arrangement of patterns against the device's 96 slots.
 * Snapshots are sets captured from the device: same shape, read-only in the
 * UI, and they additionally preserve the raw track files verbatim.
 */
export interface PatternSet {
  id: string;
  name: string;
  kind: "set" | "snapshot";
  createdAt: number;
  /** Index = (group-1)*24 + (number-1). Null = leave that device slot untouched. */
  slots: (Pattern | null)[];
  /** Raw TB03_TRACK{1-7}.PRM contents, snapshots only. */
  tracks: string[] | null;
}

export function emptySlots(): (Pattern | null)[] {
  return Array.from({ length: SLOT_COUNT }, () => null);
}

/** "1-01" … "4-24", matching the device's file naming. */
export function slotLabel(index: number): string {
  const group = Math.floor(index / SLOTS_PER_GROUP) + 1;
  const number = (index % SLOTS_PER_GROUP) + 1;
  return `${group}-${String(number).padStart(2, "0")}`;
}

/**
 * Panel section within a group. The A=01-08 / B=09-16 / C=17-24 mapping is
 * inferred from slot counts (research doc §2.4) and not yet device-verified.
 */
export function slotSection(index: number): "A" | "B" | "C" {
  return (["A", "B", "C"] as const)[Math.floor((index % SLOTS_PER_GROUP) / 8)];
}
