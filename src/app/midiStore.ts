import { useSyncExternalStore } from "react";
import { MidiEngine, type MidiMessage, type MidiPortInfo } from "../core/midi/engine";
import { isSysEx, parseIdentityReply } from "../core/midi/messages";
import { toHex } from "../core/midi/hex";

export interface LogEntry {
  id: number;
  direction: "in" | "out";
  data: Uint8Array;
  note?: string;
}

export interface MidiState {
  ready: boolean;
  error: string | null;
  inputs: MidiPortInfo[];
  outputs: MidiPortInfo[];
  inputId: string | null;
  outputId: string | null;
  /** Channel (1-16) observed on incoming channel-voice messages. */
  detectedChannel: number | null;
}

const TB03_NAME = /tb-?03|boutique/i;
const LOG_LIMIT = 200;

const engine = new MidiEngine();

let state: MidiState = {
  ready: false,
  error: null,
  inputs: [],
  outputs: [],
  inputId: null,
  outputId: null,
  detectedChannel: null,
};

let log: LogEntry[] = [];
let nextLogId = 0;

const stateListeners = new Set<() => void>();
const logListeners = new Set<() => void>();

// Stable identities (hoisted so useSyncExternalStore doesn't resubscribe each render).
const subscribeState = (cb: () => void) => (stateListeners.add(cb), () => void stateListeners.delete(cb));
const subscribeLog = (cb: () => void) => (logListeners.add(cb), () => void logListeners.delete(cb));
const onPortsChange = () => setState({ inputs: engine.inputs, outputs: engine.outputs });

function setState(patch: Partial<MidiState>): void {
  state = { ...state, ...patch };
  for (const l of stateListeners) l();
}

function pushLog(message: MidiMessage): void {
  const status = message.data[0];
  if (status === 0xf8 || status === 0xfe) return; // clock / active sensing
  const identity = isSysEx(message.data) ? parseIdentityReply(message.data) : null;
  if (message.direction === "in" && status >= 0x80 && status <= 0xef) {
    const channel = (status & 0x0f) + 1;
    if (state.detectedChannel !== channel) setState({ detectedChannel: channel });
  }
  log = [
    ...log.slice(-(LOG_LIMIT - 1)),
    {
      id: nextLogId++,
      direction: message.direction,
      data: message.data,
      note: identity ? `Identity: mfr ${toHex(identity.manufacturerId)}, version ${identity.version}` : undefined,
    },
  ];
  for (const l of logListeners) l();
}

let enabling: Promise<void> | null = null;

export const midiStore = {
  enable(): Promise<void> {
    if (state.ready) return Promise.resolve();
    // Coalesce concurrent callers (App effect + a user click under StrictMode)
    // so init and the listener wiring happen exactly once.
    enabling ??= (async () => {
      try {
        await engine.init();
        engine.onMessage(pushLog);
        engine.onPortsChange(onPortsChange);
        const input = engine.inputs.find((p) => TB03_NAME.test(p.name)) ?? null;
        const output = engine.outputs.find((p) => TB03_NAME.test(p.name)) ?? null;
        if (input) engine.selectInput(input.id);
        if (output) engine.selectOutput(output.id);
        setState({
          ready: true,
          error: null,
          inputs: engine.inputs,
          outputs: engine.outputs,
          inputId: input?.id ?? null,
          outputId: output?.id ?? null,
        });
      } catch (e) {
        enabling = null; // allow a retry after a failure
        setState({ error: e instanceof Error ? e.message : String(e) });
      }
    })();
    return enabling;
  },

  selectInput(id: string | null): void {
    engine.selectInput(id);
    setState({ inputId: id });
  },

  selectOutput(id: string | null): void {
    engine.selectOutput(id);
    setState({ outputId: id });
  },

  send(data: Uint8Array, atMs?: number): void {
    try {
      engine.send(data, atMs);
      if (state.error) setState({ error: null });
    } catch (e) {
      setState({ error: e instanceof Error ? e.message : String(e) });
    }
  },

  clearQueue(): void {
    engine.clearQueue();
  },

  clearLog(): void {
    log = [];
    for (const l of logListeners) l();
  },
};

export function useMidi(): MidiState {
  return useSyncExternalStore(subscribeState, () => state);
}

export function useMidiLog(): LogEntry[] {
  return useSyncExternalStore(subscribeLog, () => log);
}
