import { midiStore, useMidi } from "./midiStore";
import { libraryStore, useLibrary } from "./libraryStore";
import { session, useSession } from "./session";

/**
 * One always-visible place to understand how the app is linked to the TB-03:
 * MIDI (for live playback) and the device files (for loading & saving patterns)
 * are genuinely separate connections, shown side by side with their purpose.
 */
export function ConnectionBar() {
  const midi = useMidi();
  const library = useLibrary();
  const { view } = useSession();
  const midiOut = midi.outputs.find((p) => p.id === midi.outputId);
  const midiConnected = midi.ready && !!midi.outputId;

  return (
    <div className="connection-bar">
      <div className="conn-item">
        <span className="conn-label">
          MIDI <em>live playback</em>
        </span>
        {midiConnected ? (
          <span className="conn-status">
            <span className="led-dot lit" aria-hidden />
            {midiOut?.name ?? "output"}
            {midi.detectedChannel ? ` · ch ${midi.detectedChannel}` : ""}
          </span>
        ) : (
          <button className="conn-connect" onClick={() => midiStore.enable()}>
            Connect
          </button>
        )}
      </div>

      <div className="conn-item">
        <span className="conn-label">
          Device files <em>load &amp; save</em>
        </span>
        {library.deviceName ? (
          <span className="conn-status">
            <span className="led-dot lit" aria-hidden />
            {library.deviceName}
            <button className="conn-x" title="Disconnect device folder" onClick={() => libraryStore.disconnectDevice()}>
              ×
            </button>
          </span>
        ) : (
          <button className="conn-connect" disabled={!!library.busy} onClick={() => libraryStore.connectDevice()}>
            Connect
          </button>
        )}
      </div>

      <button
        className={`diag-link ${view === "monitor" ? "active" : ""}`}
        title="Diagnostics — MIDI monitor"
        aria-label="Diagnostics"
        onClick={() => session.setView(view === "monitor" ? "edit" : "monitor")}
      >
        ⚙
      </button>
    </div>
  );
}
