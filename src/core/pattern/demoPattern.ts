import type { Pattern } from "./model";

/**
 * A synthetic acid line shipped as the editor's starting point — deliberately
 * exercises every step feature (accents, a rest, a slide, a tie, octave jumps)
 * so a fresh load shows what the grid can do. Not device data.
 */
export function demoPattern(): Pattern {
  const n = (note: number, accent = false, slide = false): Pattern["steps"][number] => ({
    state: "note",
    note,
    accent,
    slide,
  });
  const rest = (): Pattern["steps"][number] => ({ state: "rest", note: 33, accent: false, slide: false });
  const tie = (note: number): Pattern["steps"][number] => ({ state: "tie", note, accent: false, slide: false });

  return {
    endStep: 15,
    triplet: false,
    steps: [
      n(33, true), // A1, accent
      n(33),
      n(45, false, true), // A2, slide up
      n(33),
      rest(),
      n(36, true), // C2, accent
      tie(36), // held
      n(33),
      n(33),
      n(48, false, true), // C3, slide
      n(45),
      rest(),
      n(40, true), // E2, accent
      n(33),
      n(44, false, true), // slide
      n(33),
    ],
  };
}
