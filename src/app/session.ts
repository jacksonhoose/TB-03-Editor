import { useSyncExternalStore } from "react";
import type { Pattern } from "../core/pattern/model";

export type View = "edit" | "song" | "library" | "monitor";

export interface LoadRequest {
  pattern: Pattern;
  libraryId: string | null;
  name: string;
}

export interface SessionState {
  view: View;
  /** Library identity of the pattern in the editor, if it came from there. */
  editingId: string | null;
  editingName: string;
  loadRequest: LoadRequest | null;
}

let state: SessionState = {
  view: "edit",
  editingId: null,
  editingName: "Untitled",
  loadRequest: null,
};

const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => (listeners.add(cb), () => void listeners.delete(cb));

function setState(patch: Partial<SessionState>): void {
  state = { ...state, ...patch };
  for (const l of listeners) l();
}

export const session = {
  setView(view: View): void {
    setState({ view });
  },

  openInEditor(pattern: Pattern, meta: { libraryId: string | null; name: string }): void {
    setState({
      view: "edit",
      editingId: meta.libraryId,
      editingName: meta.name,
      loadRequest: { pattern, ...meta },
    });
  },

  consumeLoadRequest(): void {
    if (state.loadRequest) setState({ loadRequest: null });
  },

  setEditingName(name: string): void {
    setState({ editingName: name });
  },

  setEditingId(id: string | null): void {
    setState({ editingId: id });
  },
};

export function useSession(): SessionState {
  return useSyncExternalStore(subscribe, () => state);
}
