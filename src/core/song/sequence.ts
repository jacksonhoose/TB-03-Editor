import type { Pattern } from "../pattern/model";
import { transpose } from "../pattern/edit";
import { groupSlotBase, type Song } from "./model";

/**
 * The pattern a bar should play: the set slot for the bar's in-group pattern
 * index, transposed by the bar's transpose. Null if the bar is out of range or
 * its slot is empty (a silent bar).
 */
type ArrangedSong = Pick<Song, "track" | "bars">;

export function barPattern(song: ArrangedSong, setSlots: (Pattern | null)[], barIndex: number): Pattern | null {
  const bar = song.bars[barIndex];
  if (!bar) return null;
  const slot = setSlots[groupSlotBase(song.track) + bar.pattern];
  if (!slot) return null;
  return bar.transpose === 0 ? slot : transpose(slot, bar.transpose);
}

/** All bars resolved to patterns (null = silent), for overview/testing. */
export function resolveSong(song: ArrangedSong, setSlots: (Pattern | null)[]): (Pattern | null)[] {
  return song.bars.map((_, i) => barPattern(song, setSlots, i));
}
