import { useState } from "react";
import { midiStore, useMidi } from "./midiStore";
import { EditorApp } from "../editor/EditorApp";
import { MonitorApp } from "../spike/MonitorApp";

export function App() {
  const midi = useMidi();
  const [view, setView] = useState<"edit" | "monitor">("edit");

  return (
    <div className="app">
      <header className="masthead">
        <h1>
          TB-03 <span>pattern editor</span>
        </h1>
        <nav className="views" aria-label="View">
          <button className={view === "edit" ? "current" : ""} onClick={() => setView("edit")}>
            Edit
          </button>
          <button className={view === "monitor" ? "current" : ""} onClick={() => setView("monitor")}>
            Monitor
          </button>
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
      {view === "edit" ? <EditorApp /> : <MonitorApp />}
    </div>
  );
}
