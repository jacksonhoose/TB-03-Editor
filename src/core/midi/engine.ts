export interface MidiPortInfo {
  id: string;
  name: string;
  manufacturer: string;
}

export interface MidiMessage {
  direction: "in" | "out";
  timestamp: number;
  data: Uint8Array;
}

type Listener = (message: MidiMessage) => void;
type PortsListener = () => void;

/**
 * Thin wrapper around Web MIDI: port discovery, one selected input/output
 * pair, and a tap on every message in both directions.
 */
export class MidiEngine {
  private access: MIDIAccess | null = null;
  private input: MIDIInput | null = null;
  private output: MIDIOutput | null = null;
  private listeners = new Set<Listener>();
  private portsListeners = new Set<PortsListener>();

  async init(): Promise<void> {
    this.access = await navigator.requestMIDIAccess({ sysex: true });
    this.access.onstatechange = () => {
      for (const l of this.portsListeners) l();
    };
  }

  get ready(): boolean {
    return this.access !== null;
  }

  get inputs(): MidiPortInfo[] {
    return this.access ? [...this.access.inputs.values()].map(describePort) : [];
  }

  get outputs(): MidiPortInfo[] {
    return this.access ? [...this.access.outputs.values()].map(describePort) : [];
  }

  get selectedInputId(): string | null {
    return this.input?.id ?? null;
  }

  get selectedOutputId(): string | null {
    return this.output?.id ?? null;
  }

  selectInput(id: string | null): void {
    if (this.input) this.input.onmidimessage = null;
    this.input = id ? (this.access?.inputs.get(id) ?? null) : null;
    if (this.input) {
      this.input.onmidimessage = (e: MIDIMessageEvent) => {
        if (!e.data) return;
        this.emit({ direction: "in", timestamp: e.timeStamp, data: new Uint8Array(e.data) });
      };
    }
  }

  selectOutput(id: string | null): void {
    this.output = id ? (this.access?.outputs.get(id) ?? null) : null;
  }

  send(data: Uint8Array, atMs?: number): void {
    if (!this.output) throw new Error("No MIDI output selected");
    this.output.send(data, atMs);
    this.emit({ direction: "out", timestamp: atMs ?? performance.now(), data });
  }

  /** Drop queued future-timestamped output. Not implemented on all platforms. */
  clearQueue(): void {
    const output = this.output as (MIDIOutput & { clear?: () => void }) | null;
    try {
      output?.clear?.();
    } catch {
      // Unsupported — the caller's safety flush covers it.
    }
  }

  onMessage(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  onPortsChange(listener: PortsListener): () => void {
    this.portsListeners.add(listener);
    return () => this.portsListeners.delete(listener);
  }

  private emit(message: MidiMessage): void {
    for (const l of this.listeners) l(message);
  }
}

function describePort(port: MIDIPort): MidiPortInfo {
  return {
    id: port.id,
    name: port.name ?? "(unnamed)",
    manufacturer: port.manufacturer ?? "",
  };
}
