import { describe, expect, it } from "vitest";
import { apply, commitGesture, freshHistory, HISTORY_LIMIT, previewPresent, redo, undo } from "./history";

describe("editor history", () => {
  it("applies, undoes, and redoes", () => {
    let h = freshHistory("a");
    h = apply(h, "b");
    h = apply(h, "c");
    expect(h.present).toBe("c");
    h = undo(h);
    expect(h.present).toBe("b");
    h = undo(h);
    expect(h.present).toBe("a");
    h = redo(h);
    expect(h.present).toBe("b");
  });

  it("apply clears the redo future", () => {
    let h = apply(freshHistory("a"), "b");
    h = undo(h); // present a, future [b]
    h = apply(h, "x");
    expect(h.future).toEqual([]);
    expect(redo(h).present).toBe("x"); // no-op redo
  });

  it("undo/redo are no-ops at the ends", () => {
    const h = freshHistory("a");
    expect(undo(h)).toBe(h);
    expect(redo(h)).toBe(h);
  });

  it("freshHistory drops prior undo stack (loading a pattern is a hard boundary)", () => {
    let h = apply(apply(freshHistory("a"), "b"), "c");
    h = freshHistory("loaded");
    expect(h.past).toEqual([]);
    expect(undo(h).present).toBe("loaded"); // can't undo back into the old pattern
  });

  it("caps the undo stack at HISTORY_LIMIT and still rewinds the most recent edit", () => {
    let h = freshHistory(0);
    for (let i = 1; i <= HISTORY_LIMIT + 50; i++) h = apply(h, i);
    expect(h.past.length).toBe(HISTORY_LIMIT);
    expect(h.present).toBe(HISTORY_LIMIT + 50);
    expect(undo(h).present).toBe(HISTORY_LIMIT + 49);
  });

  it("commitGesture records the base as one undo step, ignoring no-op gestures", () => {
    let h = freshHistory("a");
    h = previewPresent(h, "a-dragging"); // preview mutates present without history
    expect(h.past).toEqual([]);
    h = commitGesture(h, "a"); // base was "a"
    expect(h.present).toBe("a-dragging");
    expect(h.past).toEqual(["a"]);
    expect(undo(h).present).toBe("a");

    // a gesture that didn't change anything commits nothing
    const stable = freshHistory("z");
    expect(commitGesture(stable, "z")).toBe(stable);
  });
});
