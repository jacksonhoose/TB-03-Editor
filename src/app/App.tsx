import { useEffect } from "react";
import { libraryStore } from "./libraryStore";
import { session, useSession, type View } from "./session";
import { ConnectionBar } from "./ConnectionBar";
import { EditorApp } from "../editor/EditorApp";
import { SongApp } from "../song/SongApp";
import { LibraryApp } from "../library/LibraryApp";
import { MonitorApp } from "../spike/MonitorApp";

const VIEWS: { id: View; label: string }[] = [
  { id: "edit", label: "Edit" },
  { id: "song", label: "Song" },
  { id: "library", label: "Library" },
];

export function App() {
  const { view } = useSession();

  useEffect(() => {
    libraryStore.init();
  }, []);

  return (
    <div className="app">
      <header className="masthead">
        <h1>
          TeeBee-03 <span>editor</span>
        </h1>
        <nav className="views" aria-label="View">
          {VIEWS.map((v) => (
            <button key={v.id} className={view === v.id ? "current" : ""} onClick={() => session.setView(v.id)}>
              {v.label}
            </button>
          ))}
        </nav>
        <ConnectionBar />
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
