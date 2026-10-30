import type { Pattern } from "../pattern/model";
import { patternToEvents } from "./events";

export interface PreviewDeps {
  /** Send raw MIDI bytes, optionally at a scheduled high-res timestamp. */
  send(data: Uint8Array, atMs?: number): void;
  now(): number;
  getPattern(): Pattern;
  getBpm(): number;
  /** 1-16 */
  getChannel(): number;
}

interface Pass {
  start: number;
  stepMs: number;
  loopMs: number;
  endStep: number;
}

const TICK_MS = 25;
const HORIZON_MS = 150;
const START_DELAY_MS = 80;

/**
 * Loops the current pattern over MIDI using lookahead scheduling: a coarse
 * timer wakes every TICK_MS and schedules whole passes of the loop up to
 * HORIZON_MS ahead, with exact per-event timestamps handled by Web MIDI.
 * Pattern/tempo/channel edits are picked up at the next pass boundary.
 */
export class PreviewEngine {
  private timer: ReturnType<typeof setInterval> | null = null;
  private nextPassStart = 0;
  private passes: Pass[] = [];
  private notesUsed = new Set<number>();
  private lastChannel = 1;
  private deps: PreviewDeps;

  constructor(deps: PreviewDeps) {
    this.deps = deps;
  }

  get playing(): boolean {
    return this.timer !== null;
  }

  start(): void {
    if (this.timer) return;
    this.nextPassStart = this.deps.now() + START_DELAY_MS;
    this.passes = [];
    this.timer = setInterval(() => this.tick(), TICK_MS);
    this.tick();
  }

  stop(): void {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
    this.flushNotes();
  }

  /** Current playhead step, or null when stopped / between passes. */
  position(): number | null {
    const now = this.deps.now();
    this.passes = this.passes.filter((p) => p.start + p.loopMs > now);
    const pass = this.passes.find((p) => p.start <= now && now < p.start + p.loopMs);
    if (!this.timer || !pass) return null;
    return Math.min(Math.floor((now - pass.start) / pass.stepMs), pass.endStep);
  }

  /** Schedules pending passes. Public so tests can drive time manually. */
  tick(): void {
    const horizon = this.deps.now() + HORIZON_MS;
    while (this.nextPassStart < horizon) {
      const pattern = this.deps.getPattern();
      const bpm = this.deps.getBpm();
      const channel = this.deps.getChannel();
      this.lastChannel = channel;
      const { events, loopMs } = patternToEvents(pattern, bpm);
      const ch = channel - 1;
      for (const e of events) {
        const at = this.nextPassStart + e.time;
        if (e.type === "on") {
          this.notesUsed.add(e.note);
          this.deps.send(Uint8Array.from([0x90 | ch, e.note, e.velocity]), at);
        } else {
          this.deps.send(Uint8Array.from([0x80 | ch, e.note, 0]), at);
        }
      }
      this.passes.push({
        start: this.nextPassStart,
        stepMs: loopMs / (pattern.endStep + 1),
        loopMs,
        endStep: pattern.endStep,
      });
      this.nextPassStart += loopMs;
    }
  }

  private flushNotes(): void {
    const ch = this.lastChannel - 1;
    for (const note of this.notesUsed) {
      this.deps.send(Uint8Array.from([0x80 | ch, note, 0]));
    }
    this.notesUsed.clear();
    this.deps.send(Uint8Array.from([0xb0 | ch, 123, 0]));
  }
}
