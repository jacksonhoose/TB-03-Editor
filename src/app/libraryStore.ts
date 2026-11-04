import { useSyncExternalStore } from "react";
import type { LibraryPattern, PatternSet } from "../core/library/types";
import { emptySlots } from "../core/library/types";
import { dbDelete, dbGetAll, dbPut } from "../core/library/db";
import type { Pattern } from "../core/pattern/model";
import { clonePattern } from "../core/pattern/edit";
import {
  fingerprint,
  fromDeviceSlots,
  PartialWriteError,
  readDevice,
  writeSlots,
  type BackupFolder,
} from "../core/device/backupDrive";
import { openBackup } from "../core/device/backend";

export interface WriteRitual {
  written: number;
  setName: string;
}

/** Keep at most this many device backups; older ones are pruned automatically. */
export const SNAPSHOT_KEEP = 15;

export interface LibraryState {
  loaded: boolean;
  patterns: LibraryPattern[];
  /** User-made sets only. */
  sets: PatternSet[];
  /** Automatic device backups (kind "snapshot"), newest first. */
  snapshots: PatternSet[];
  deviceName: string | null;
  busy: string | null;
  notice: string | null;
  error: string | null;
  /** Set after a successful device write: the hardware commit steps to follow. */
  writeRitual: WriteRitual | null;
}

let state: LibraryState = {
  loaded: false,
  patterns: [],
  sets: [],
  snapshots: [],
  deviceName: null,
  busy: null,
  notice: null,
  error: null,
  writeRitual: null,
};

let backupDir: BackupFolder | null = null;
/** True while a device read/write is in flight — guards against overlapping ops. */
let deviceBusy = false;
let mountPoll: ReturnType<typeof setInterval> | null = null;
const MOUNT_POLL_MS = 4000;

function stopMountPoll(): void {
  if (mountPoll) {
    clearInterval(mountPoll);
    mountPoll = null;
  }
}

/** Watch the connected drive; when it unmounts (device powered off / ejected),
 * clear the connection so the UI stops showing it as connected. */
function startMountPoll(): void {
  stopMountPoll();
  mountPoll = setInterval(async () => {
    if (!backupDir || deviceBusy) return;
    let mounted: boolean;
    try {
      mounted = await backupDir.isMounted();
    } catch {
      mounted = false;
    }
    if (!mounted) {
      backupDir = null;
      stopMountPoll();
      setState({ deviceName: null, notice: "Device drive disconnected. Reconnect once it's mounted again." });
    }
  }, MOUNT_POLL_MS);
}
const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => (listeners.add(cb), () => void listeners.delete(cb));

function setState(patch: Partial<LibraryState>): void {
  state = { ...state, ...patch };
  for (const l of listeners) l();
}

function sortedPatterns(patterns: LibraryPattern[]): LibraryPattern[] {
  return [...patterns].sort((a, b) => b.updatedAt - a.updatedAt);
}

function sortedSets(sets: PatternSet[]): PatternSet[] {
  return [...sets].sort((a, b) => b.createdAt - a.createdAt);
}

async function persistSet(set: PatternSet): Promise<void> {
  await dbPut("sets", set);
  if (set.kind === "snapshot") {
    setState({ snapshots: sortedSets([...state.snapshots.filter((s) => s.id !== set.id), set]) });
  } else {
    setState({ sets: sortedSets([...state.sets.filter((s) => s.id !== set.id), set]) });
  }
}

/** Drop the oldest backups beyond SNAPSHOT_KEEP (clutter control; backups are only ever restored recently). */
async function pruneSnapshots(): Promise<void> {
  const excess = state.snapshots.slice(SNAPSHOT_KEEP); // sorted newest-first
  if (excess.length === 0) return;
  await Promise.all(excess.map((s) => dbDelete("sets", s.id)));
  setState({ snapshots: state.snapshots.slice(0, SNAPSHOT_KEEP) });
}

async function snapshotDevice(label: string): Promise<PatternSet> {
  if (!backupDir) throw new Error("No device folder connected");
  const contents = await readDevice(backupDir);
  const snapshot: PatternSet = {
    id: crypto.randomUUID(),
    name: label,
    kind: "snapshot",
    createdAt: Date.now(),
    slots: fromDeviceSlots(contents),
    tracks: contents.tracks,
  };
  await persistSet(snapshot);
  await pruneSnapshots();
  return snapshot;
}

/** Shared device write: snapshot first, then write the source's slots (and, for
 * a snapshot restore, its track files). Used by both set-write and restore. */
async function writeSource(source: PatternSet, snapshotReason: string): Promise<void> {
  if (deviceBusy || !backupDir) return;
  deviceBusy = true;
  setState({ busy: "Writing to device…", error: null, notice: null, writeRitual: null });
  try {
    // Safety: snapshot current device contents (durably committed) before the
    // first byte is overwritten, so recovery is always possible.
    await snapshotDevice(`Device backup — ${stamp()} (${snapshotReason})`);
    const trackFiles =
      source.kind === "snapshot" && source.tracks ? source.tracks.map((text, index) => ({ index, text })) : null;
    const written = await writeSlots(backupDir, source.slots, trackFiles);
    setState({ busy: null, writeRitual: { written, setName: source.name } });
  } catch (e) {
    if (e instanceof PartialWriteError) {
      setState({
        busy: null,
        error:
          `Write stopped partway: ${e.writtenLabels.join(", ") || "(none)"} were changed, then ${e.failedLabel} failed. ` +
          `A backup from just before this write is saved — use "Restore from a backup" to recover.`,
      });
    } else {
      setState({ busy: null, error: message(e) });
    }
  } finally {
    deviceBusy = false;
  }
}

let initializing: Promise<void> | null = null;

export const libraryStore = {
  init(): Promise<void> {
    if (state.loaded) return Promise.resolve();
    initializing ??= (async () => {
      // Ask the browser to keep the library (and the safety snapshots) durable.
      try {
        await navigator.storage?.persist?.();
      } catch {
        // best-effort
      }
      await loadFromDb();
      await pruneSnapshots(); // trim any backlog from before the cap existed
    })();
    return initializing;
  },

  async savePattern(pattern: Pattern, meta: { id?: string; name: string; tags?: string[] }): Promise<LibraryPattern> {
    const existing = meta.id ? state.patterns.find((p) => p.id === meta.id) : undefined;
    const entry: LibraryPattern = {
      id: meta.id ?? crypto.randomUUID(),
      name: meta.name.trim() || "Untitled",
      tags: meta.tags ?? existing?.tags ?? [],
      pattern: clonePattern(pattern),
      createdAt: existing?.createdAt ?? Date.now(),
      updatedAt: Date.now(),
    };
    try {
      await dbPut("patterns", entry);
      setState({
        error: null,
        patterns: sortedPatterns([...state.patterns.filter((p) => p.id !== entry.id), entry]),
      });
      return entry;
    } catch (e) {
      setState({ error: `Couldn't save the pattern: ${message(e)}` });
      throw e; // caller needs to know the save failed
    }
  },

  updatePatternMeta(id: string, meta: { name?: string; tags?: string[] }): Promise<void> {
    const existing = state.patterns.find((p) => p.id === id);
    if (!existing) return Promise.resolve();
    const entry = { ...existing, ...meta, updatedAt: Date.now() };
    return guard("update the pattern", async () => {
      await dbPut("patterns", entry);
      setState({ patterns: sortedPatterns([...state.patterns.filter((p) => p.id !== id), entry]) });
    });
  },

  deletePattern(id: string): Promise<void> {
    return guard("delete the pattern", async () => {
      await dbDelete("patterns", id);
      setState({ patterns: state.patterns.filter((p) => p.id !== id) });
    });
  },

  createSet(name: string): Promise<void> {
    return guard("create the set", () =>
      persistSet({
        id: crypto.randomUUID(),
        name: name.trim() || "New set",
        kind: "set",
        createdAt: Date.now(),
        slots: emptySlots(),
        tracks: null,
      }),
    );
  },

  renameSet(id: string, name: string): Promise<void> {
    const set = state.sets.find((s) => s.id === id);
    if (!set) return Promise.resolve();
    return guard("rename the set", () => persistSet({ ...set, name }));
  },

  deleteSet(id: string): Promise<void> {
    return guard("delete the set", async () => {
      await dbDelete("sets", id);
      setState({ sets: state.sets.filter((s) => s.id !== id) });
    });
  },

  assignSlot(setId: string, slot: number, pattern: Pattern | null): Promise<void> {
    const set = state.sets.find((s) => s.id === setId);
    if (!set || set.kind === "snapshot") return Promise.resolve();
    const slots = [...set.slots];
    slots[slot] = pattern ? clonePattern(pattern) : null;
    return guard("update the set", () => persistSet({ ...set, slots }));
  },

  async connectDevice(): Promise<void> {
    if (deviceBusy) return;
    setState({ error: null, notice: null });
    let folder: BackupFolder | null;
    try {
      folder = await openBackup(); // native auto-detect in Electron, folder picker in the browser
    } catch (e) {
      setState({ error: message(e) });
      return;
    }
    if (!folder) return; // user cancelled
    deviceBusy = true;
    setState({ busy: "Reading device…" });
    try {
      await fingerprint(folder);
      backupDir = folder;
      // Safety decision: every connect starts with a full snapshot.
      await snapshotDevice(`Device backup — ${stamp()} (connect)`);
      startMountPoll();
      setState({
        busy: null,
        deviceName: folder.name,
        notice: "Device connected. A backup of its 96 patterns and 7 tracks was saved.",
      });
    } catch (e) {
      backupDir = null;
      setState({ busy: null, deviceName: null, error: `Not a TB-03 backup folder: ${message(e)}` });
    } finally {
      deviceBusy = false;
    }
  },

  disconnectDevice(): void {
    stopMountPoll();
    backupDir = null;
    setState({ deviceName: null, notice: null });
  },

  async pullSnapshot(): Promise<void> {
    if (deviceBusy || !backupDir) return;
    deviceBusy = true;
    setState({ busy: "Reading device…", error: null });
    try {
      await snapshotDevice(`Device backup — ${stamp()}`);
      setState({ busy: null, notice: "Backup saved." });
    } catch (e) {
      setState({ busy: null, error: message(e) });
    } finally {
      deviceBusy = false;
    }
  },

  async writeSetToDevice(setId: string): Promise<void> {
    const set = state.sets.find((s) => s.id === setId);
    if (set) await writeSource(set, `before “${set.name}”`);
  },

  /** Write a device backup's full contents (patterns + tracks) back to the device. */
  async restoreSnapshot(snapshotId: string): Promise<void> {
    const snap = state.snapshots.find((s) => s.id === snapshotId);
    if (snap) await writeSource(snap, `before restoring “${snap.name}”`);
  },

  async clearSnapshots(): Promise<void> {
    const ids = state.snapshots.map((s) => s.id);
    await Promise.all(ids.map((id) => dbDelete("sets", id)));
    setState({ snapshots: [] });
  },

  /** Write a song: the set's patterns plus one track file, so the arrangement
   * is self-contained on the device. trackIndex is 0-based (track 1 = 0). */
  async writeSongToDevice(setId: string, trackIndex: number, trackText: string, songName: string): Promise<void> {
    if (deviceBusy) return;
    const set = [...state.sets, ...state.snapshots].find((s) => s.id === setId);
    if (!set || !backupDir) return;
    deviceBusy = true;
    setState({ busy: "Writing to device…", error: null, notice: null, writeRitual: null });
    try {
      await snapshotDevice(`Device backup — ${stamp()} (before song “${songName}”)`);
      const written = await writeSlots(backupDir, set.slots, [{ index: trackIndex, text: trackText }]);
      setState({ busy: null, writeRitual: { written, setName: `${songName} (track ${trackIndex + 1})` } });
    } catch (e) {
      if (e instanceof PartialWriteError) {
        setState({
          busy: null,
          error:
            `Write stopped partway: ${e.writtenLabels.join(", ") || "(none)"} were changed, then ${e.failedLabel} failed. ` +
            `A snapshot from just before this write is in your library — restore it to recover.`,
        });
      } else {
        setState({ busy: null, error: message(e) });
      }
    } finally {
      deviceBusy = false;
    }
  },

  dismissWriteRitual(): void {
    if (state.writeRitual) setState({ writeRitual: null });
  },
};

async function loadFromDb(): Promise<void> {
  try {
    const [patterns, stored] = await Promise.all([
      dbGetAll<LibraryPattern>("patterns"),
      dbGetAll<PatternSet>("sets"),
    ]);
    setState({
      loaded: true,
      patterns: sortedPatterns(patterns),
      sets: sortedSets(stored.filter((s) => s.kind !== "snapshot")),
      snapshots: sortedSets(stored.filter((s) => s.kind === "snapshot")),
    });
  } catch (e) {
    setState({ loaded: true, error: message(e) });
  }
}

/** Run a fire-and-forget library mutation, surfacing any IndexedDB failure to
 * the UI instead of leaving a silent unhandled rejection. */
async function guard(action: string, op: () => Promise<void>): Promise<void> {
  try {
    await op();
    if (state.error) setState({ error: null });
  } catch (e) {
    setState({ error: `Couldn't ${action}: ${message(e)}` });
  }
}

function stamp(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function message(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export function useLibrary(): LibraryState {
  return useSyncExternalStore(subscribe, () => state);
}
