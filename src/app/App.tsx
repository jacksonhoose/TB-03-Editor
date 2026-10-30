import { useEffect } from "react";
import { midiStore, useMidi } from "./midiStore";
import { libraryStore } from "./libraryStore";
import { session, useSession, type View } from "./session";
import { EditorApp } from "../editor/EditorApp";
import { SongApp } from "../song/SongApp";
import { LibraryApp } from "../library/LibraryApp";
import { MonitorApp } from "../spike/MonitorApp";

const VIEWS: { id: View; label: string }[] = [
  { id: "edit", label: "Edit" },
  { id: "song", label: "Song" },
  { id: "library", label: "Library" },
  { id: "monitor", label: "Monitor" },
];

export function App() {
  const midi = useMidi();
  const { view } = useSession();

  useEffect(() => {
    libraryStore.init();
  }, []);

  return (
    <div className="app">
      <header className="masthead">
        <h1>
          TB-03 <span>pattern editor</span>
        </h1>
        <nav className="views" aria-label="View">
          {VIEWS.map((v) => (
            <button key={v.id} className={view === v.id ? "current" : ""} onClick={() => session.setView(v.id)}>
              {v.label}
            </button>
          ))}
        </nav>
        <div className="link-state">
          {midi.ready ? (
            <>
              <span className={`led-dot ${midi.outputId ? "lit" : ""}`} aria-hidden />
              {midi.outputs.find((p) => p.id === midi.outputId)?.name ?? "no output"}
            </>
          ) : (
            <button className="connect" onClick={() => midiStore.enable()}>
              Connect MIDI
            </button>
          )}
        </div>
      </header>
      {view === "edit" ? (
        <EditorApp />
      ) : view === "song" ? (
        <SongApp />
      ) : view === "library" ? (
        <LibraryApp />
      ) : (
        <MonitorApp />
      )}
    </div>
  );
}
