# TB-03 Editor — Architecture

A browser app for programming and managing patterns and songs on the Roland
Boutique **TB-03**, and moving them on and off the hardware. This document maps
how the code is organized and why.

## At a glance

- **Stack:** Vite + React 19 + TypeScript. No runtime dependencies beyond React
  and `dseg` (the 7-segment display font). Tested with Vitest; linted with oxlint.
- **Runs in Chrome or Edge only** — it depends on two browser APIs that Firefox,
  Safari, and Brave (by default) don't provide: **Web MIDI** (live playback) and
  the **File System Access API** (reading/writing the device's backup drive).
- **Two independent links to the hardware:**
  - **MIDI** for live playback — the app sequences the TB-03 as a sound module.
  - **Device files** for pattern/song management — the TB-03 has *no SysEx*, so
    all pattern data moves through its USB mass-storage "backup mode" as plain
    `.PRM` text files. See [`research/tb03-sysex-protocol.md`](research/tb03-sysex-protocol.md)
    for the full protocol story and hardware-verified findings.

## The core idea: a framework-free domain, a thin React skin

Everything that *is* the app — the pattern model, the file codecs, the MIDI and
sequencing logic, scales, songs — lives in **`src/core/`** as pure TypeScript
with **zero React imports**. React (`src/app`, `src/editor`, `src/song`,
`src/library`) is only the view layer on top.

This separation is deliberate and load-bearing:

- The risky, correctness-critical code (the `.PRM` codecs, the device write path,
  the sequencer timing) is testable without a browser and is where the unit
  tests concentrate.
- Porting to a desktop shell (Electron) is mostly a packaging exercise — the two
  platform dependencies are each isolated behind one module (`core/midi/engine.ts`,
  `core/device/backupDrive.ts`), so a port touches very few files.

```
src/
├── core/                  pure domain logic — no React
│   ├── pattern/           the pattern model, .PRM codec, edits, generator
│   ├── sequencer/         pattern → timed MIDI events, lookahead playback engine
│   ├── midi/              Web MIDI wrapper, message helpers, Roland checksum
│   ├── device/            backup-drive file I/O (File System Access API)
│   ├── library/           IndexedDB wrapper + library types (patterns, sets)
│   ├── music/             scale definitions + snapping
│   ├── song/              song model, bar→pattern resolution, track-file codec
│   └── editor/            undo/redo history (pure, generic)
├── app/                   state stores + app shell (React)
│   ├── session.ts         current view + editor↔library hand-off
│   ├── midiStore.ts       MIDI connection, ports, traffic log, channel detect
│   ├── libraryStore.ts    patterns, sets, device backups, device read/write
│   ├── songStore.ts       saved songs
│   ├── ConnectionBar.tsx  the unified MIDI / Device-files status + connect
│   └── App.tsx            masthead, nav, view switch
├── editor/                the step editor (Edit view) + its sub-components
├── song/                  the arrangement editor (Song view)
├── library/               the pattern/set librarian (Library view)
├── spike/                 the Monitor — a raw-MIDI diagnostics page
└── types/                 File System Access API type shim
```

## Domain core (`src/core/`)

### `pattern/` — what a pattern is, and the device file format
- **`model.ts`** — `Pattern` = `{ endStep, triplet, steps: Step[16] }`; a `Step`
  is `{ state: "rest"|"note"|"tie", note, accent, slide }`. Note-range constants
  (playable 12–84, storable 0–127) live here.
- **`prm.ts`** — parse/serialize the device's `TB03_PTN{1-4}_{01-24}.PRM` files.
  `serialize(parse(text))` is byte-identical for real device files (round-trip
  tested). The serializer validates before emitting, so a malformed pattern can
  never reach a device slot.
- **`edit.ts`** — pure pattern transforms: `updateStep`, `cycleGate`, `transpose`,
  `rotate`, `reverse`, `clear`, `quantizeToScale`, `clonePattern`.
- **`generate.ts`** — `randomPattern` / `mutate`, root-centered and optionally
  scale-constrained, driven by an injectable RNG (seeded in tests).
- **`notes.ts`**, **`demoPattern.ts`** — note naming; the synthetic startup pattern.

### `sequencer/` — turning a pattern into sound
- **`events.ts`** — `patternToEvents(pattern, bpm)` renders one loop into timed
  MIDI events with correct 303 semantics: ties extend a note, slides overlap the
  next note *and* emit CC 102, accents ride velocity, triplet = 8th-note triplet.
  (All hardware-verified — see the research doc.)
- **`engine.ts`** — `PreviewEngine`, a lookahead scheduler. A coarse 25 ms timer
  dispatches only the events due within a 150 ms horizon, so stopping is instant
  (no bar-long queue to drain) and pattern/tempo edits take effect at the next
  loop. `playingPass()` exposes the current loop ordinal, which drives the Song
  view's live bar cursor. The engine reads its inputs through injected callbacks
  (`getPattern`, `getBpm`, `getChannel`, `send`), keeping it React-free.

### `midi/` — the Web MIDI boundary
- **`engine.ts`** — thin `MidiEngine` wrapper over `navigator.requestMIDIAccess`:
  port discovery, selected in/out, a tap on all traffic, scheduled `send`. This
  is the single file a native-MIDI backend would replace.
- **`messages.ts`**, **`roland.ts`**, **`hex.ts`** — Universal SysEx identity
  request/parse, the standard Roland checksum (present for completeness; the
  TB-03 ignores all SysEx), hex formatting.

### `device/` — the backup-drive file layer
- **`files.ts`** — slot/track index ↔ device filename mapping (`TB03_PTN…`,
  `TB03_TRACK…`).
- **`backupDrive.ts`** — backend-agnostic device I/O over a small `BackupFolder`
  interface (`readText`/`writeText`): `fingerprint` (proves the folder is a real
  TB-03 backup), `readDevice` (all 96 patterns + 7 tracks), and `writeSlots`.
  The write is **two-phase**: serialize/validate every target first (so bad data
  aborts before a byte is written), then write; a mid-write I/O failure throws
  `PartialWriteError` naming exactly which slots landed, for recovery guidance.
- **`webBackend.ts` / `electronBackend.ts` / `backend.ts`** — the two concrete
  `BackupFolder` implementations and the dispatcher that picks one. In the
  browser, `webBackend` uses the **File System Access API** (folder picker +
  permission). In Electron, `electronBackend` calls the main process over IPC,
  which uses **Node `fs`** and **auto-detects the mounted drive** — no picker, no
  permission prompt.

### `library/` — persistence + types
- **`db.ts`** — a small promise wrapper over IndexedDB (database `tb03-editor`,
  v2, stores `patterns` / `sets` / `songs`). Writes resolve on **transaction
  commit**, not request success, so a pre-write backup is durable before any
  overwrite.
- **`types.ts`** — `LibraryPattern`, `PatternSet` (a 96-slot map; `kind` is
  `"set"` or `"snapshot"`), and the slot/section/group math.

### `music/` — scales as a lens
- **`scales.ts`** — scale catalog (major, natural/harmonic minor, dorian,
  phrygian, mixolydian, pentatonic minor) plus `isInScale` / `snapToScale` /
  `scalePitchClasses`. A scale is an *editing lens*, never written to the device.

### `song/` — arrangements
- **`model.ts`** — `Song` = `{ setId, track (1–7), bars: {pattern 0–23, transpose}[], dsBar }`.
  `trackToGroup` encodes the hardware binding (tracks 1,2→group I, …, 7→IV).
- **`sequence.ts`** — `barPattern` resolves a bar to the set's slot pattern,
  transposed; this is what the preview engine chains.
- **`trackPrm.ts`** — parse/serialize `TB03_TRACK{n}.PRM` (round-trip tested
  byte-identical). Encodes `BARS` as the **0-based last-bar index** (count − 1),
  as verified on hardware.

### `editor/` — history
- **`history.ts`** — a pure, generic undo/redo (`apply`, `undo`, `redo`,
  `commitGesture`, `freshHistory`). Loading a pattern resets history so content
  and editing identity can't desync.

## App layer (`src/app/`)

**State lives in module-scope stores, exposed to React via `useSyncExternalStore`.**
Each store (`midiStore`, `libraryStore`, `songStore`, `session`) owns a plain
state object and a listener set; `setState` notifies subscribers. There is no
Redux/Context — the stores are singletons the whole app shares, which suits an
app driven by a single hardware device and a single library.

A few long-lived objects (the `PreviewEngine`, the editor's working pattern) also
live at module scope so they survive view switches and so the React-free engine
can read live values. Components mirror their React state into a plain `live`
object that the engine's callbacks read at schedule time.

- **`session.ts`** — current `view` (`edit`/`song`/`library`/`monitor`) and the
  library→editor "open this pattern" hand-off.
- **`midiStore.ts`** — Web MIDI access, port selection, the traffic log, and
  auto-detection of the device's MIDI channel from incoming messages.
- **`libraryStore.ts`** — the biggest store: patterns, user **sets**, device
  **backups** (kept separate; auto-pruned to the most recent 15), and all device
  operations (connect, back up, write a set, write a song's track, restore a
  backup). Every connect and every write takes a durable backup first.
- **`songStore.ts`** — saved songs.
- **`ConnectionBar.tsx` / `App.tsx`** — the masthead: nav (Edit/Song/Library),
  the unified connection area (MIDI + Device-files, each with purpose + status),
  and a gear that reveals the Monitor diagnostics view.

## Views

- **`editor/`** — the Edit view: `Transport`, `Grid` (the 6-lane step grid),
  `Keyboard`, `ScaleBar`, `Tools`, `Generate`. The grid is the open "pattern
  surface"; Tools + Generate are grouped into a contained operations panel.
- **`song/SongApp.tsx`** — the Song view: a saved-songs sidebar, a set/track
  source picker, transport, and a drag-reorderable bar list (native HTML5 DnD).
- **`library/`** — `LibraryApp` (patterns + sets panes, device panel with the
  restore-from-backup flow) and `WriteRitual` (the eject→TAP commit checklist).
- **`spike/`** — `MonitorApp` + `DeviceCheck`: raw MIDI log, hex send, and
  controlled test tones used to verify hardware behavior. Reached via the gear.

## How the hardware I/O works

**Live playback (MIDI):** the editor/song engines send note on/off, CC 102
(slide), and CC 123 (all-notes-off) to the selected MIDI output. The TB-03's
MIDI channel is auto-detected; accent = velocity ≥ 100; slide = overlapping
notes + CC 102. Nothing played over MIDI is *stored* on the device.

**Pattern/song management (files):** the user boots the TB-03 into backup mode
(hold RUN/STOP at power-on); it mounts as a drive. The app connects to that
folder via the File System Access API and reads/writes the `.PRM` files. Because
a write only lands in device memory after a manual **eject → TAP → power-cycle**,
the app surfaces that as the `WriteRitual` checklist.

### Safety model
Writing to the device is the one place the app can destroy a musician's work, so:
1. A full 96-pattern + 7-track **backup** is taken (and durably committed to
   IndexedDB) before every connect and every write.
2. Writes are **pre-validated and pre-serialized** — bad data aborts before any
   byte is written; a mid-write I/O error reports exactly what changed.
3. Restoring a backup is a first-class, snapshot-protected operation.

## Testing

Pure core logic is unit-tested with Vitest (11 test files). The highest-value
tests are the **round-trip codec tests**: parsing real device `.PRM` files and
re-serializing them byte-identically — proving the codec understands the format
exactly. These run against synthetic fixtures always, and against a full device
dump when one exists locally (the `snapshots/` folder is gitignored, so personal
pattern data never enters the repo). The sequencer semantics, edit operations,
scale math, generator, song resolution, and device write path are all covered.

## Constraints & notable decisions

- **Chrome/Edge only**, by necessity (Web MIDI + File System Access). A
  no-API fallback (file upload/download instead of direct drive access) is a
  possible future addition.
- **The TB-03 has no SysEx** — this shaped everything. Pattern I/O is file-based,
  not a MIDI protocol. The reverse-engineered format and hardware verifications
  are documented in `research/tb03-sysex-protocol.md`.
- **The library lives only in this browser's IndexedDB** — the current real
  durability gap. File export/import is the top backlog item (`ideas.md`).
## Desktop (Electron)

The app also runs as a desktop window via a thin Electron wrapper (`electron/`),
reusing the entire web build:
- **`main.cjs`** — creates the window, grants Web MIDI (incl. SysEx) in the main
  process (Electron has no permission UI), and implements the device-file IPC
  (`device:open` auto-detects the TB-03 under `/Volumes`, with a native folder
  dialog fallback; `device:read`/`device:write` are restricted to `TB03_*.PRM`).
- **`preload.cjs`** — exposes `window.tb03native` (an `isElectron` flag + the
  device bridge) to the renderer via `contextBridge`.
- The renderer is the same Vite app; `core/device/backend.ts` selects the Node-fs
  backend when `window.tb03native` is present. Vite's `base` is `./` so the built
  app loads under Electron's `file://` origin. Scripts: `electron:dev` (HMR),
  `electron:build` (dist). The web build is unaffected.
