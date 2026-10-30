import { useCallback, useRef, useState } from "react";
import { MidiEngine, type MidiMessage, type MidiPortInfo } from "../core/midi/engine";
import { toHex, parseHex } from "../core/midi/hex";
import { identityRequest, parseIdentityReply, isSysEx } from "../core/midi/messages";

interface LogEntry extends MidiMessage {
  id: number;
  note?: string;
}

const TB03_NAME = /tb-?03|boutique/i;

let nextId = 0;
const engine = new MidiEngine();

export function SpikeApp() {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inputs, setInputs] = useState<MidiPortInfo[]>([]);
  const [outputs, setOutputs] = useState<MidiPortInfo[]>([]);
  const [inputId, setInputId] = useState<string>("");
  const [outputId, setOutputId] = useState<string>("");
  const [log, setLog] = useState<LogEntry[]>([]);
  const [hexInput, setHexInput] = useState("");
  const [hideClock, setHideClock] = useState(true);
  const hideClockRef = useRef(true);

  const appendLog = useCallback((message: MidiMessage) => {
    const status = message.data[0];
    if (hideClockRef.current && (status === 0xf8 || status === 0xfe)) return;
    const identity = isSysEx(message.data) ? parseIdentityReply(message.data) : null;
    const note = identity
      ? `Identity: mfr ${toHex(identity.manufacturerId)}, family ${identity.family}, member ${identity.member}, version ${identity.version}`
      : undefined;
    setLog((prev) => [...prev.slice(-199), { ...message, id: nextId++, note }]);
  }, []);

  const refreshPorts = useCallback(() => {
    setInputs(engine.inputs);
    setOutputs(engine.outputs);
  }, [engine]);

  const enable = async () => {
    try {
      await engine.init();
      engine.onMessage(appendLog);
      engine.onPortsChange(refreshPorts);
      refreshPorts();
      const input = engine.inputs.find((p) => TB03_NAME.test(p.name));
      const output = engine.outputs.find((p) => TB03_NAME.test(p.name));
      if (input) {
        engine.selectInput(input.id);
        setInputId(input.id);
      }
      if (output) {
        engine.selectOutput(output.id);
        setOutputId(output.id);
      }
      setReady(true);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const send = (bytes: Uint8Array) => {
    try {
      engine.send(bytes);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const sendHex = () => {
    try {
      send(parseHex(hexInput));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const sendTestNote = () => {
    send(Uint8Array.from([0x90, 48, 100]));
    setTimeout(() => send(Uint8Array.from([0x80, 48, 0])), 200);
  };

  return (
    <main className="spike">
      <h1>TB-03 protocol spike</h1>

      {!ready ? (
        <button onClick={enable}>Enable MIDI (SysEx)</button>
      ) : (
        <>
          <section className="ports">
            <label>
              Input
              <select
                value={inputId}
                onChange={(e) => {
                  setInputId(e.target.value);
                  engine.selectInput(e.target.value || null);
                }}
              >
                <option value="">— none —</option>
                {inputs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Output
              <select
                value={outputId}
                onChange={(e) => {
                  setOutputId(e.target.value);
                  engine.selectOutput(e.target.value || null);
                }}
              >
                <option value="">— none —</option>
                {outputs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          </section>

          <section className="actions">
            <button onClick={() => send(identityRequest())}>Identity request</button>
            <button onClick={sendTestNote}>Test note (C3)</button>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={hideClock}
                onChange={(e) => {
                  hideClockRef.current = e.target.checked;
                  setHideClock(e.target.checked);
                }}
              />
              Hide clock/active-sense
            </label>
          </section>

          <section className="manual">
            <input
              value={hexInput}
              onChange={(e) => setHexInput(e.target.value)}
              placeholder="Raw hex to send, e.g. F0 7E 7F 06 01 F7"
              spellCheck={false}
              onKeyDown={(e) => e.key === "Enter" && sendHex()}
            />
            <button onClick={sendHex}>Send</button>
            <button onClick={() => setLog([])}>Clear log</button>
          </section>

          <section className="log">
            {log.length === 0 && <p className="empty">No messages yet.</p>}
            {log.map((entry) => (
              <div key={entry.id} className={`entry ${entry.direction}`}>
                <span className="dir">{entry.direction === "in" ? "←" : "→"}</span>
                <span className="bytes">{toHex(entry.data)}</span>
                {entry.note && <span className="note">{entry.note}</span>}
              </div>
            ))}
          </section>
        </>
      )}

      {error && <p className="error">{error}</p>}
    </main>
  );
}
