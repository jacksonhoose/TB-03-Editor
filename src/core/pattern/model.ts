export const STEP_COUNT = 16;

/** Valid stored MIDI note values in a .PRM file (what the device can hold). */
export const NOTE_MIN = 0;
export const NOTE_MAX = 127;
/** The range the TB-03 actually plays; the editor clamps user entry to this. */
export const PLAYABLE_MIN = 12;
export const PLAYABLE_MAX = 84;
/** Placeholder pitch the device stores on rest steps. */
export const REST_NOTE = 48;

export type StepState = "rest" | "note" | "tie";

export interface Step {
  state: StepState;
  /** MIDI note number. Preserved even on rest/tie steps — the device stores it. */
  note: number;
  accent: boolean;
  slide: boolean;
}

export interface Pattern {
  /** 0-based index of the last played step (END_STEP). Length = endStep + 1. */
  endStep: number;
  triplet: boolean;
  /** Always exactly 16 steps; steps beyond endStep are stored but not played. */
  steps: Step[];
}

export function emptyPattern(): Pattern {
  return {
    endStep: STEP_COUNT - 1,
    triplet: false,
    steps: Array.from({ length: STEP_COUNT }, () => ({
      state: "rest" as StepState,
      note: REST_NOTE,
      accent: false,
      slide: false,
    })),
  };
}
