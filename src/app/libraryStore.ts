import { useSyncExternalStore } from "react";
import type { LibraryPattern, PatternSet } from "../core/library/types";
import { emptySlots } from "../core/library/types";
import { dbDelete, dbGetAll, dbPut } from "../core/library/db";
import type { Pattern } from "../core/pattern/model";
import { clonePattern } from "../core/pattern/edit";
import {
  fromDeviceSlots,
  readDevice,
  resolveBackupDir,
  writeSlots,
} from "../core/device/backupDrive";

export interface WriteRitual {
  written: number;
  setName: string;
}

export interface LibraryState {
  loaded: boolean;
  patterns: LibraryPattern[];
  sets: PatternSet[];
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
  deviceName: null,
  busy: null,
  notice: null,
  error: null,
  writeRitual: null,
};

let backupDir: FileSystemDirectoryHandle | null = null;
const listeners = new Set<() => void>();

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
  setState({ sets: sortedSets([...state.sets.filter((s) => s.id !== set.id), set]) });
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
  return snapshot;
}

export const libraryStore = {
  async init(): Promise<void> {
    if (state.loaded) return;
    try {
      const [patterns, sets] = await Promise.all([
        dbGetAll<LibraryPattern>("patterns"),
        dbGetAll<PatternSet>("sets"),
      ]);
      setState({ loaded: true, patterns: sortedPatterns(patterns), sets: sortedSets(sets) });
    } catch (e) {
      setState({ loaded: true, error: message(e) });
    }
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
    await dbPut("patterns", entry);
    setState({ patterns: sortedPatterns([...state.patterns.filter((p) => p.id !== entry.id), entry]) });
    return entry;
  },

  async updatePatternMeta(id: string, meta: { name?: string; tags?: string[] }): Promise<void> {
    const existing = state.patterns.find((p) => p.id === id);
    if (!existing) return;
    const entry = { ...existing, ...meta, updatedAt: Date.now() };
    await dbPut("patterns", entry);
    setState({ patterns: sortedPatterns([...state.patterns.filter((p) => p.id !== id), entry]) });
  },

  async deletePattern(id: string): Promise<void> {
    await dbDelete("patterns", id);
    setState({ patterns: state.patterns.filter((p) => p.id !== id) });
  },

  async createSet(name: string): Promise<void> {
    await persistSet({
      id: crypto.randomUUID(),
      name: name.trim() || "New set",
      kind: "set",
      createdAt: Date.now(),
      slots: emptySlots(),
      tracks: null,
    });
  },

  async renameSet(id: string, name: string): Promise<void> {
    const set = state.sets.find((s) => s.id === id);
    if (set) await persistSet({ ...set, name });
  },

  async deleteSet(id: string): Promise<void> {
    await dbDelete("sets", id);
    setState({ sets: state.sets.filter((s) => s.id !== id) });
  },

  async assignSlot(setId: string, slot: number, pattern: Pattern | null): Promise<void> {
    const set = state.sets.find((s) => s.id === setId);
    if (!set || set.kind === "snapshot") return;
    const slots = [...set.slots];
    slots[slot] = pattern ? clonePattern(pattern) : null;
    await persistSet({ ...set, slots });
  },

  async connectDevice(): Promise<void> {
    setState({ error: null, notice: null });
    if (typeof window.showDirectoryPicker !== "function") {
      setState({
        error:
          "This browser doesn't expose the File System Access API, which is needed to reach the TB-03 drive. Use Google Chrome or Edge (Brave and others ship without it).",
      });
      return;
    }
    let picked: FileSystemDirectoryHandle;
    try {
      picked = await window.showDirectoryPicker({ id: "tb03-backup", mode: "readwrite" });
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return; // user cancelled
      setState({ error: `Folder picker failed: ${message(e)}` });
      return;
    }
    setState({ busy: "Reading device…" });
    try {
      backupDir = await resolveBackupDir(picked);
      // Safety decision: every connect starts with a full snapshot.
      await snapshotDevice(`Device snapshot — ${stamp()} (connect)`);
      setState({
        busy: null,
        deviceName: picked.name,
        notice: "Device connected. A snapshot of its 96 patterns was saved.",
      });
    } catch (e) {
      backupDir = null;
      setState({ busy: null, deviceName: null, error: `Not a TB-03 backup folder: ${message(e)}` });
    }
  },

  disconnectDevice(): void {
    backupDir = null;
    setState({ deviceName: null, notice: null });
  },

  async pullSnapshot(): Promise<void> {
    setState({ busy: "Reading device…", error: null });
    try {
      await snapshotDevice(`Device snapshot — ${stamp()}`);
      setState({ busy: null, notice: "Snapshot saved." });
    } catch (e) {
      setState({ busy: null, error: message(e) });
    }
  },

  async writeSetToDevice(setId: string): Promise<void> {
    const set = state.sets.find((s) => s.id === setId);
    if (!set || !backupDir) return;
    setState({ busy: "Writing to device…", error: null, notice: null, writeRitual: null });
    try {
      // Safety decision: snapshot current device contents before any write.
      await snapshotDevice(`Device snapshot — ${stamp()} (before “${set.name}”)`);
      const written = await writeSlots(backupDir, set.slots);
      setState({ busy: null, writeRitual: { written, setName: set.name } });
    } catch (e) {
      setState({ busy: null, error: message(e) });
    }
  },

  dismissWriteRitual(): void {
    if (state.writeRitual) setState({ writeRitual: null });
  },
};

function stamp(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function message(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export function useLibrary(): LibraryState {
  return useSyncExternalStore(
    (cb) => (listeners.add(cb), () => listeners.delete(cb)),
    () => state,
  );
}
