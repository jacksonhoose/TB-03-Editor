import type { Pattern } from "../pattern/model";

export const GATE_RATIO = 0.5;
export const SLIDE_OVERLAP_MS = 25;
export const BASE_VELOCITY = 80;
/** The TB-03 treats incoming velocity >= 100 as an accented note. */
export const ACCENT_VELOCITY = 127;
/** CC 102 "SLIDE STATUS": the device needs this (127) engaged to glide, not just overlap. */
export const SLIDE_CC = 102;

export type NoteEvent =
  | { type: "on"; time: number; note: number; velocity: number }
  | { type: "off"; time: number; note: number }
  | { type: "cc"; time: number; controller: number; value: number };

export interface LoopEvents {
  /** Sorted by time; slide-wrap offs may land past loopMs (into the next pass). */
  events: NoteEvent[];
  loopMs: number;
}

interface Segment {
  onset: number;
  /** Last step index this note occupies (onset, or the end of its tie run). */
  extentEnd: number;
  note: number;
  accent: boolean;
  /** Slide bit of the note's LAST step — this is what glides out of the note. */
  slide: boolean;
}

/**
 * Render one loop of a pattern into timed MIDI events.
 *
 * 303 semantics, per docs/research/tb03-sysex-protocol.md:
 * - A tie extends the previous note by a full step (STATE=2).
 * - Slide makes a note glide into the NEXT sounding note. The device needs
 *   CC 102 = 127 engaged for the glide (§6.2), so we emit it alongside the
 *   legato overlap. The slide bit that matters is the one on the note's last
 *   step (its tie end), not its onset (§2.2, factory data puts slide on ties).
 * - Accent rides as velocity (>=100).
 * - Triplet mode: each step is an 8th-note triplet = 1/3 beat (§2.2), i.e. 4/3
 *   of a 16th. (Confirmed on hardware 2026-10-30: triplet mode slows the step
 *   rate, so steps are longer than a 16th, not shorter.)
 */
export function patternToEvents(pattern: Pattern, bpm: number): LoopEvents {
  const stepMs = (60000 / bpm / 4) * (pattern.triplet ? 4 / 3 : 1);
  const last = pattern.endStep;
  const loopMs = (last + 1) * stepMs;

  // Collapse steps into sounding segments (note + any following ties). Rests
  // and orphan ties are skipped, so "the next segment" is the next audible note.
  const segments: Segment[] = [];
  for (let i = 0; i <= last; i++) {
    const step = pattern.steps[i];
    if (step.state !== "note") continue;
    let extentEnd = i;
    while (extentEnd + 1 <= last && pattern.steps[extentEnd + 1].state === "tie") extentEnd++;
    segments.push({
      onset: i,
      extentEnd,
      note: step.note,
      accent: step.accent,
      slide: pattern.steps[extentEnd].slide,
    });
    i = extentEnd;
  }

  const events: NoteEvent[] = [];

  segments.forEach((seg, idx) => {
    const onTime = seg.onset * stepMs;
    events.push({ type: "on", time: onTime, note: seg.note, velocity: seg.accent ? ACCENT_VELOCITY : BASE_VELOCITY });
    // Per-note CC 102 at onset: 127 while this note slides, 0 otherwise. Sorted
    // AFTER the note-on (below) so the engaged state spans from this onset until
    // the next note-on clears it — including across the loop wrap.
    events.push({ type: "cc", time: onTime, controller: SLIDE_CC, value: seg.slide ? 127 : 0 });

    const gateOff = seg.extentEnd * stepMs + stepMs * GATE_RATIO;
    if (!seg.slide) {
      events.push({ type: "off", time: gateOff, note: seg.note });
      return;
    }
    const next = segments[(idx + 1) % segments.length];
    const wraps = idx + 1 >= segments.length;
    // Same pitch can't legato-overlap (the new note-on + old note-off on the
    // same number cancel) — gate it normally and let CC 102 do the glide.
    if (next.note === seg.note) {
      events.push({ type: "off", time: gateOff, note: seg.note });
    } else {
      const nextOnAbs = (wraps ? loopMs : 0) + next.onset * stepMs;
      events.push({ type: "off", time: nextOnAbs + SLIDE_OVERLAP_MS, note: seg.note });
    }
  });

  const order = { on: 0, cc: 1, off: 2 } as const;
  events.sort((a, b) => a.time - b.time || order[a.type] - order[b.type]);
  return { events, loopMs };
}
