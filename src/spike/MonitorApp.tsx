import { useState } from "react";
import { midiStore, useMidi, useMidiLog } from "../app/midiStore";
import { toHex, parseHex } from "../core/midi/hex";
import { identityRequest } from "../core/midi/messages";
import { DeviceCheck } from "./DeviceCheck";

/** Raw MIDI console: port routing, hand-crafted sends, full traffic log. */
export function MonitorApp() {
  const midi = useMidi();
  const log = useMidiLog();
  const [hexInput, setHexInput] = useState("");
  const [hexError, setHexError] = useState<string | null>(null);

  const channel = midi.detectedChannel ?? 2;

  const sendHex = () => {
    try {
      midiStore.send(parseHex(hexInput));
      setHexError(null);
    } catch (e) {
      setHexError(e instanceof Error ? e.message : String(e));
    }
  };

  const sendTestNote = () => {
    const ch = channel - 1;
    midiStore.send(Uint8Array.from([0x90 | ch, 48, 80]));
    setTimeout(() => midiStore.send(Uint8Array.from([0x80 | ch, 48, 0])), 200);
  };

  if (!midi.ready) {
    return <p className="monitor-empty">Connect MIDI (top right) to open the monitor.</p>;
  }

  return (
    <div className="monitor">
      <section className="ports">
        <label>
          Input
          <select value={midi.inputId ?? ""} onChange={(e) => midiStore.selectInput(e.target.value || null)}>
            <option value="">— none —</option>
            {midi.inputs.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Output
          <select value={midi.outputId ?? ""} onChange={(e) => midiStore.selectOutput(e.target.value || null)}>
            <option value="">— none —</option>
            {midi.outputs.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      </section>

      <section className="actions">
        <button onClick={() => midiStore.send(identityRequest())}>Identity request</button>
        <button onClick={sendTestNote}>Test note (C3, ch {channel})</button>
        <button onClick={() => midiStore.clearLog()}>Clear log</button>
      </section>

      <DeviceCheck channel={channel} />

      <section className="manual">
        <input
          value={hexInput}
          onChange={(e) => setHexInput(e.target.value)}
          placeholder="Raw hex to send, e.g. B3 4A 40"
          spellCheck={false}
          onKeyDown={(e) => e.key === "Enter" && sendHex()}
        />
        <button onClick={sendHex}>Send</button>
      </section>

      <section className="log">
        {log.length === 0 && <p className="empty">No messages yet (clock and active-sense are hidden).</p>}
        {log.map((entry) => (
          <div key={entry.id} className={`entry ${entry.direction}`}>
            <span className="dir">{entry.direction === "in" ? "←" : "→"}</span>
            <span className="bytes">{toHex(entry.data)}</span>
            {entry.note && <span className="note">{entry.note}</span>}
          </div>
        ))}
      </section>

      {(hexError ?? midi.error) && <p className="error">{hexError ?? midi.error}</p>}
    </div>
  );
}
