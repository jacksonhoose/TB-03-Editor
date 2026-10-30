# Ideas & backlog

Running list of improvements and features for the TB-03 editor. Not committed
to scope — a place to park and shape ideas. Roughly ordered by how much each
changes the project.

## Planned secondary goal

- **Generative tools** — randomize, mutate (small variations of the current
  pattern), and a classic 303 "acid dice-roll." Pure functions returning a
  `Pattern`; slot into the Tools row with undo. Foundation already in place.

## Editor depth

- **Scale-constrained note entry** (parked 2026-10-30). Pick a root + scale
  (e.g. A# natural minor, phrygian, pentatonic minor) and have note entry
  respect it. Design notes:
  - A scale is a **lens over editing, not pattern data** — the `.PRM` file has
    no scale concept. Store the chosen root+scale as editor UI state; make it
    toggleable (acid lines sometimes want a chromatic passing note).
  - Pure core helper, e.g. `src/core/music/scales.ts`: `isInScale(note, root,
    scale)`, `snapToScale(note, root, scale, dir)`. Testable, no React.
  - Surfaces it drives: dim/disable out-of-scale keys on the keyboard strip;
    pitch-drag snaps through scale degrees; a "quantize to scale" tool; and
    constraining the generative tools (scale + randomize = usable acid lines).
- Per-step **accent amount / shuffle-swing** control for preview.
- **More keyboard shortcuts** — step navigation, arrow-key pitch nudge, toggle
  accent/slide on the selected step.
- **Compare-to-device** — diff the editor pattern against a chosen slot before
  writing.
- **Draggable end-step marker** on the grid instead of the transport +/−.

## Library / workflow

- **Drag-and-drop** patterns into set slots (currently select-then-click). May
  also make set-placement its own explicit button for clarity.
- **Set reordering / duplicate**, and writing a subset of a set.
- **File export/import** of patterns and sets as JSON (scoped in the original
  plan, not yet built) — backup and sharing.

## Device realism (needs hardware verification)

- Confirm the open items in `research/tb03-sysex-protocol.md` §8 on a real
  unit: CC 102 slide behavior, the triplet value, and the A/B/C section→slot
  mapping. Turns "documented/assumed" into "verified."

## Bigger bets (reopen scope)

- **Track / song editing** (deferred from v1; model leaves room).
- **External MIDI clock sync** for preview (engine tick source is swappable).
