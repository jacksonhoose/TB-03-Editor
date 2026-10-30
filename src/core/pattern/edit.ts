import { PLAYABLE_MAX, PLAYABLE_MIN, STEP_COUNT, type Pattern, type Step, type StepState } from "./model";
import { snapToScale, type Scale } from "../music/scales";

/** Pure pattern edits. Every function returns a new Pattern. */

export function updateStep(pattern: Pattern, index: number, change: Partial<Step>): Pattern {
  const steps = pattern.steps.map((s, i) => (i === index ? { ...s, ...change } : s));
  return { ...pattern, steps };
}

const GATE_CYCLE: Record<StepState, StepState> = { note: "tie", tie: "rest", rest: "note" };

export function cycleGate(pattern: Pattern, index: number): Pattern {
  return updateStep(pattern, index, { state: GATE_CYCLE[pattern.steps[index].state] });
}

export function transpose(pattern: Pattern, semitones: number): Pattern {
  // Clamp to the hardware's playable range so a transposed pattern stays
  // writable to the device (matches the editor's note entry).
  const steps = pattern.steps.map((s) => ({
    ...s,
    note: Math.min(PLAYABLE_MAX, Math.max(PLAYABLE_MIN, s.note + semitones)),
  }));
  return { ...pattern, steps };
}

/** Rotate the active steps (0..endStep); steps past the end stay put. */
export function rotate(pattern: Pattern, direction: 1 | -1): Pattern {
  const length = pattern.endStep + 1;
  const active = pattern.steps.slice(0, length);
  const moved =
    direction === 1
      ? [active[length - 1], ...active.slice(0, length - 1)]
      : [...active.slice(1), active[0]];
  return { ...pattern, steps: [...moved, ...pattern.steps.slice(length)] };
}

export function reverse(pattern: Pattern): Pattern {
  const length = pattern.endStep + 1;
  const active = pattern.steps.slice(0, length).reverse();
  return { ...pattern, steps: [...active, ...pattern.steps.slice(length)] };
}

export function clear(pattern: Pattern): Pattern {
  return {
    ...pattern,
    steps: pattern.steps.map((s) => ({ ...s, state: "rest" as StepState, accent: false, slide: false })),
  };
}

export function setEndStep(pattern: Pattern, endStep: number): Pattern {
  return { ...pattern, endStep: Math.min(STEP_COUNT - 1, Math.max(0, endStep)) };
}

export function setTriplet(pattern: Pattern, triplet: boolean): Pattern {
  return { ...pattern, triplet };
}

export function clonePattern(pattern: Pattern): Pattern {
  return { ...pattern, steps: pattern.steps.map((s) => ({ ...s })) };
}

/** Snap every step's pitch to the nearest note in the given scale. */
export function quantizeToScale(pattern: Pattern, scale: Scale): Pattern {
  return { ...pattern, steps: pattern.steps.map((s) => ({ ...s, note: snapToScale(s.note, scale) })) };
}
