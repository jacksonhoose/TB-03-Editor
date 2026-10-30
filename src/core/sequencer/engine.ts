import type { Pattern } from "../pattern/model";
import { patternToEvents, SLIDE_CC, type NoteEvent } from "./events";

function midiBytes(e: NoteEvent, ch: number): Uint8Array {
  if (e.type === "on") return Uint8Array.from([0x90 | ch, e.note, e.velocity]);
  if (e.type === "off") return Uint8Array.from([0x80 | ch, e.note, 0]);
  return Uint8Array.from([0xb0 | ch, e.controller, e.value]);
}

export interface PreviewDeps {
  /** Send raw MIDI bytes, optionally at a scheduled high-res timestamp. */
  send(data: Uint8Array, atMs?: number): void;
  /** Drop queued future-timestamped output, where the platform supports it. */
  clearQueue?(): void;
  now(): number;
  getPattern(): Pattern;
  getBpm(): number;
  /** 1-16 */
  getChannel(): number;
}

interface Pass {
  ordinal: number;
  start: number;
  stepMs: number;
  loopMs: number;
  endStep: number;
}

interface Scheduled {
  at: number;
  data: Uint8Array;
}

const TICK_MS = 25;
const HORIZON_MS = 150;
/** Just enough headroom that the first pass's timestamps are never in the past. */
export const START_DELAY_MS = 10;

/**
 * Loops the current pattern over MIDI using lookahead scheduling: a coarse
 * timer wakes every TICK_MS and dispatches only the events due within
 * HORIZON_MS, so stopping never leaves more than a horizon's worth of notes
 * in the platform queue. Pattern/tempo/channel edits are picked up at the
 * next pass boundary.
 */
export class PreviewEngine {
  private timer: ReturnType<typeof setInterval> | null = null;
  private stopFlush: ReturnType<typeof setTimeout> | null = null;
  private nextPassStart = 0;
  private pending: Scheduled[] = [];
  private passes: Pass[] = [];
  private notesUsed = new Set<number>();
  private lastChannel = 1;
  private passCounter = 0;
  private deps: PreviewDeps;

  constructor(deps: PreviewDeps) {
    this.deps = deps;
  }

  get playing(): boolean {
    return this.timer !== null;
  }

  start(): void {
    if (this.timer) return;
    if (this.stopFlush) {
      clearTimeout(this.stopFlush);
      this.stopFlush = null;
    }
    this.nextPassStart = this.deps.now() + START_DELAY_MS;
    this.pending = [];
    this.passes = [];
    this.passCounter = 0;
    // Fresh session: don't carry note-offs from a previous play. (flushNotes
    // can't clear this itself — the delayed safety flush needs it to persist.)
    this.notesUsed.clear();
    this.timer = setInterval(() => this.tick(), TICK_MS);
    this.tick();
  }

  stop(): void {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
    this.pending = [];
    this.deps.clearQueue?.();
    this.flushNotes();
    // Anything dispatched just before stop may still fire within the horizon
    // (platforms without clearQueue support); silence it once it has.
    this.stopFlush = setTimeout(() => {
      this.stopFlush = null;
      this.flushNotes();
    }, HORIZON_MS + 50);
  }

  /** Current playhead step, or null when stopped / between passes. */
  position(): number | null {
    const now = this.deps.now();
    this.passes = this.passes.filter((p) => p.start + p.loopMs > now);
    const pass = this.passes.find((p) => p.start <= now && now < p.start + p.loopMs);
    if (!this.timer || !pass) return null;
    return Math.min(Math.floor((now - pass.start) / pass.stepMs), pass.endStep);
  }

  /**
   * Ordinal of the pass (loop) currently sounding, counting from 0 at start.
   * For song playback where each pass is one bar, `ordinal % barCount` is the
   * current bar. Null when stopped or between passes.
   */
  playingPass(): number | null {
    if (!this.timer) return null;
    const now = this.deps.now();
    const pass = this.passes.find((p) => p.start <= now && now < p.start + p.loopMs);
    return pass ? pass.ordinal : null;
  }

  /** Generates and dispatches due events. Public so tests can drive time manually. */
  tick(): void {
    const now = this.deps.now();
    const horizon = now + HORIZON_MS;
    // Guard against a zero/negative loop length (bad tempo) spinning forever.
    let guard = 0;
    while (this.nextPassStart < horizon && guard++ < 10000) this.generatePass();
    this.passes = this.passes.filter((p) => p.start + p.loopMs > now);
    let dispatched = 0;
    while (dispatched < this.pending.length && this.pending[dispatched].at < horizon) {
      const e = this.pending[dispatched++];
      if ((e.data[0] & 0xf0) === 0x90) this.notesUsed.add(e.data[1]);
      this.deps.send(e.data, e.at);
    }
    if (dispatched) this.pending = this.pending.slice(dispatched);
  }

  private generatePass(): void {
    const pattern = this.deps.getPattern();
    const channel = this.deps.getChannel();
    this.lastChannel = channel;
    const bpm = this.deps.getBpm();
    const { events, loopMs } = patternToEvents(pattern, bpm);
    if (!(loopMs > 0)) {
      // Degenerate tempo; advance past the horizon so the loop in tick() ends.
      this.nextPassStart += HORIZON_MS + 1;
      return;
    }
    const ch = channel - 1;
    for (const e of events) {
      this.pending.push({ at: this.nextPassStart + e.time, data: midiBytes(e, ch) });
    }
    this.pending.sort((a, b) => a.at - b.at);
    this.passes.push({
      ordinal: this.passCounter++,
      start: this.nextPassStart,
      stepMs: loopMs / (pattern.endStep + 1),
      loopMs,
      endStep: pattern.endStep,
    });
    this.nextPassStart += loopMs;
  }

  private flushNotes(): void {
    const ch = this.lastChannel - 1;
    for (const note of this.notesUsed) {
      this.deps.send(Uint8Array.from([0x80 | ch, note, 0]));
    }
    this.deps.send(Uint8Array.from([0xb0 | ch, SLIDE_CC, 0])); // clear slide state
    this.deps.send(Uint8Array.from([0xb0 | ch, 123, 0])); // all notes off
  }
}
