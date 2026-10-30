import { SLOTS_PER_GROUP } from "../library/types";

export const SONG_TRACK_COUNT = 7;
export const MAX_BARS = 256;

export interface BarEntry {
  /** Pattern index 0-23 within the track's group. */
  pattern: number;
  /** Per-bar transpose in semitones. */
  transpose: number;
}

export interface Song {
  id: string;
  name: string;
  setId: string;
  /** 1-7; selects the group via trackToGroup. */
  track: number;
  bars: BarEntry[];
  /** Dal-segno loop bar; 0 = none. Preserved but not edited in v1. */
  dsBar: number;
  createdAt: number;
}

/** Group index 0-3 (I-IV) a track is bound to: tracks 1,2→I, 3,4→II, 5,6→III, 7→IV. */
export function trackToGroup(track: number): number {
  return Math.floor((track - 1) / 2);
}

/** Index into a 96-slot set where this track's group begins (0, 24, 48, 72). */
export function groupSlotBase(track: number): number {
  return trackToGroup(track) * SLOTS_PER_GROUP;
}

export function newBar(): BarEntry {
  return { pattern: 0, transpose: 0 };
}
