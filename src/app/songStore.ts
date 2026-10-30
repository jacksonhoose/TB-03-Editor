import { useSyncExternalStore } from "react";
import { dbDelete, dbGetAll, dbPut } from "../core/library/db";
import type { Song } from "../core/song/model";

export interface SongState {
  loaded: boolean;
  songs: Song[];
  error: string | null;
}

let state: SongState = { loaded: false, songs: [], error: null };
const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => (listeners.add(cb), () => void listeners.delete(cb));

function setState(patch: Partial<SongState>): void {
  state = { ...state, ...patch };
  for (const l of listeners) l();
}

function sorted(songs: Song[]): Song[] {
  return [...songs].sort((a, b) => b.createdAt - a.createdAt);
}

let initializing: Promise<void> | null = null;

export const songStore = {
  init(): Promise<void> {
    if (state.loaded) return Promise.resolve();
    initializing ??= (async () => {
      try {
        setState({ loaded: true, songs: sorted(await dbGetAll<Song>("songs")) });
      } catch (e) {
        setState({ loaded: true, error: message(e) });
      }
    })();
    return initializing;
  },

  async saveSong(song: Song): Promise<void> {
    try {
      await dbPut("songs", song);
      setState({ error: null, songs: sorted([...state.songs.filter((s) => s.id !== song.id), song]) });
    } catch (e) {
      setState({ error: `Couldn't save the song: ${message(e)}` });
    }
  },

  async deleteSong(id: string): Promise<void> {
    try {
      await dbDelete("songs", id);
      setState({ songs: state.songs.filter((s) => s.id !== id) });
    } catch (e) {
      setState({ error: `Couldn't delete the song: ${message(e)}` });
    }
  },
};

function message(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export function useSongs(): SongState {
  return useSyncExternalStore(subscribe, () => state);
}
