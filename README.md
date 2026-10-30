# TB-03 Editor

A browser-based pattern editor and librarian for the Roland Boutique TB-03.
It shows a whole pattern at once as a step grid in the hardware's visual
language, plays your edits live on the device as you make them, and manages an
unlimited local library that syncs to the TB-03's 96 pattern slots.

> Runs in **Chrome or Edge** — it needs the Web MIDI and File System Access
> APIs, which Firefox, Safari, and Brave (by default) don't provide.

## What it does

- **Step editor** — every step's pitch, octave, accent, slide, and rest/tie
  are visible and single-click editable; drag a note cell to change pitch.
  Undo/redo, transpose, rotate, reverse, copy/paste.
- **Live preview** — loops the pattern over MIDI on the real TB-03 while you
  edit (accent → velocity, slide → legato + CC 102), on an internal clock with
  lookahead scheduling.
- **Librarian** — unlimited patterns in the browser (IndexedDB) with names and
  tags, plus **sets**: named arrangements mapped to the device's 96 slots that
  you write in one action.
- **Safety** — a full snapshot of the device (96 patterns + 7 track files) is
  taken on every connect and before every write, so any write is one restore
  away from undo.

## How the device talks

The TB-03 has **no SysEx implementation** — pattern data moves through its USB
mass-storage *backup mode*, where the unit mounts as a drive of plain-text
`.PRM` files. The protocol research behind this project is in
[`docs/research/tb03-sysex-protocol.md`](docs/research/tb03-sysex-protocol.md).

**To sync:** power the TB-03 on while holding **[RUN/STOP]** so it mounts as a
drive, then in the app's Library view connect the drive. After a write, finish
on the hardware: **eject the drive first, then press [TAP]**, wait for the LEDs
to stop blinking, and power-cycle. (The app walks you through this.)

## Develop

```sh
npm install
npm run dev     # http://localhost:5180
npm test        # vitest (domain logic, codec, sequencer, device I/O)
npm run build   # typecheck + production build
npm run lint
```

The domain core under `src/core/` (pattern model, `.PRM` codec, MIDI, the
sequencer engine, device file I/O) is pure TypeScript with no React
dependency — it's unit-tested and portable (e.g. to an Electron shell later).
React is only the view layer.

## Known limitations

- A set or snapshot isn't bound to a specific TB-03 — the USB serial isn't
  exposed to web apps, so if you own two units, take care you're writing to the
  intended one (the write confirmation reminds you).
- v1 edits patterns only. Track/song data is snapshotted and restored but not
  editable in the app.
- The triplet grid and the CC 102 slide behavior follow Roland's documentation
  and community findings; confirm them against your own unit.
