import type { Pattern } from "../pattern/model";

export const GATE_RATIO = 0.5;
export const SLIDE_OVERLAP_MS = 25;
export const BASE_VELOCITY = 80;
/** The TB-03 treats incoming velocity >= 100 as an accented note. */
export const ACCENT_VELOCITY = 127;

export type NoteEvent =
  | { type: "on"; time: number; note: number; velocity: number }
  | { type: "off"; time: number; note: number };

export interface LoopEvents {
  /** Sorted by time; slide-wrap offs may land past loopMs (into the next pass). */
  events: NoteEvent[];
  loopMs: number;
}

/**
 * Render one loop of a pattern into timed MIDI note events.
 *
 * 303 semantics: a tie extends the previous note by a full step; slide on a
 * note's onset step makes it overlap the next note (the device plays legato
 * with portamento); accent is carried as velocity.
 */
export function patternToEvents(pattern: Pattern, bpm: number): LoopEvents {
  const stepMs = (60000 / bpm / 4) * (pattern.triplet ? 2 / 3 : 1);
  const last = pattern.endStep;
  const loopMs = (last + 1) * stepMs;
  const events: NoteEvent[] = [];

  for (let i = 0; i <= last; i++) {
    const step = pattern.steps[i];
    if (step.state !== "note") continue;

    // Consume the run of ties that extend this note.
    let extentEnd = i;
    while (extentEnd + 1 <= last && pattern.steps[extentEnd + 1].state === "tie") extentEnd++;

    const onTime = i * stepMs;
    events.push({
      type: "on",
      time: onTime,
      note: step.note,
      velocity: step.accent ? ACCENT_VELOCITY : BASE_VELOCITY,
    });

    events.push({ type: "off", time: offTime(), note: step.note });

    function offTime(): number {
      const gateOff = extentEnd * stepMs + stepMs * GATE_RATIO;
      if (!step.slide) return gateOff;
      const next = extentEnd + 1;
      if (next <= last) {
        return pattern.steps[next].state === "note" ? next * stepMs + SLIDE_OVERLAP_MS : gateOff;
      }
      // Wrapping past the loop end: slide into the next pass's first note.
      const first = pattern.steps.findIndex((s, j) => j <= last && s.state === "note");
      return first >= 0 ? loopMs + first * stepMs + SLIDE_OVERLAP_MS : gateOff;
    }
  }

  events.sort((a, b) => a.time - b.time || (a.type === b.type ? 0 : a.type === "on" ? -1 : 1));
  return { events, loopMs };
}
