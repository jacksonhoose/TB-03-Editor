export const STEP_COUNT = 16;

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
      note: 36,
      accent: false,
      slide: false,
    })),
  };
}
