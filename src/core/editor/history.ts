/** Undo/redo history for the editor's working pattern. Pure and generic. */

export interface History<T> {
  past: T[];
  present: T;
  future: T[];
}

export const HISTORY_LIMIT = 100;

export function freshHistory<T>(present: T): History<T> {
  return { past: [], present, future: [] };
}

function capPush<T>(stack: T[], value: T): T[] {
  return [...stack.slice(-(HISTORY_LIMIT - 1)), value];
}

/** Commit a new present, pushing the old one onto the undo stack. */
export function apply<T>(h: History<T>, next: T): History<T> {
  return { past: capPush(h.past, h.present), present: next, future: [] };
}

export function undo<T>(h: History<T>): History<T> {
  if (h.past.length === 0) return h;
  return { past: h.past.slice(0, -1), present: h.past[h.past.length - 1], future: [h.present, ...h.future] };
}

export function redo<T>(h: History<T>): History<T> {
  if (h.future.length === 0) return h;
  return { past: capPush(h.past, h.present), present: h.future[0], future: h.future.slice(1) };
}

/**
 * Commit a gesture (e.g. a pitch drag) whose intermediate states were previewed
 * directly onto `present`. `base` is the present captured when the gesture
 * began; we retroactively push it so the whole drag is one undo step.
 */
export function commitGesture<T>(h: History<T>, base: T): History<T> {
  if (base === h.present) return h;
  return { past: capPush(h.past, base), present: h.present, future: [] };
}

/** Replace the present without recording history (used by a gesture preview). */
export function previewPresent<T>(h: History<T>, present: T): History<T> {
  return { ...h, present };
}
