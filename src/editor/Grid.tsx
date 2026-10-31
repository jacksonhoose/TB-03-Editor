import { useRef } from "react";
import { PLAYABLE_MAX, PLAYABLE_MIN, type Pattern, type Step } from "../core/pattern/model";
import { noteName } from "../core/pattern/notes";
import { snapToScale, type Scale } from "../core/music/scales";

interface Props {
  pattern: Pattern;
  playhead: number | null;
  selected: number;
  onSelect(index: number): void;
  onCycleGate(index: number): void;
  onToggle(index: number, key: "accent" | "slide"): void;
  onOctave(index: number, delta: number): void;
  onGestureStart(): void;
  onGesturePreview(index: number, change: Partial<Step>): void;
  onGestureEnd(): void;
  scale: Scale | null;
}

const DRAG_PX_PER_SEMITONE = 7;
const GATE_GLYPH = { note: "●", tie: "▬", rest: "·" } as const;

export function Grid(props: Props) {
  const { pattern, playhead, selected } = props;
  const steps = pattern.steps;

  return (
    <section className="grid" aria-label="Pattern steps">
      <Lane label="Step">
        {steps.map((_, i) => (
          <button
            key={i}
            className={`step-btn ${i === selected ? "selected" : ""} ${inactive(pattern, i)}`}
            onClick={() => props.onSelect(i)}
          >
            <span className={`led-dot ${i === playhead ? "lit" : ""}`} aria-hidden />
            {i + 1}
          </button>
        ))}
      </Lane>

      <Lane label="Note">
        {steps.map((step, i) => (
          <NoteCell key={i} index={i} step={step} playing={i === playhead} className={inactive(pattern, i)} {...props} />
        ))}
      </Lane>

      <Lane label="Oct">
        {steps.map((step, i) => (
          <span key={i} className={`oct-cell ${inactive(pattern, i)}`}>
            <button onClick={() => props.onOctave(i, 12)} disabled={step.note > 72} aria-label={`Step ${i + 1} octave up`}>
              ▲
            </button>
            <button onClick={() => props.onOctave(i, -12)} disabled={step.note < 24} aria-label={`Step ${i + 1} octave down`}>
              ▼
            </button>
          </span>
        ))}
      </Lane>

      <LedLane label="Accent" lane="accent" {...props} />
      <LedLane label="Slide" lane="slide" {...props} />

      <Lane label="Gate">
        {steps.map((step, i) => (
          <button
            key={i}
            className={`gate-cell gate-${step.state} ${inactive(pattern, i)}`}
            onClick={() => props.onCycleGate(i)}
            title={`${step.state} — click to change`}
          >
            {GATE_GLYPH[step.state]}
          </button>
        ))}
      </Lane>

      <p className="grid-legend">
        Gate (click to cycle): <span className="gate-key note">●</span> note
        <span className="gate-key tie">▬</span> tie <span className="gate-key rest">·</span> rest
      </p>
    </section>
  );
}

function inactive(pattern: Pattern, i: number): string {
  return i > pattern.endStep ? "inactive" : "";
}

function Lane({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="lane">
      <span className="lane-label">{label}</span>
      {children}
    </div>
  );
}

function LedLane(props: Props & { label: string; lane: "accent" | "slide" }) {
  return (
    <Lane label={props.label}>
      {props.pattern.steps.map((step, i) => (
        <button
          key={i}
          className={`led-btn ${inactive(props.pattern, i)}`}
          onClick={() => props.onToggle(i, props.lane)}
          aria-pressed={step[props.lane]}
          aria-label={`Step ${i + 1} ${props.lane}`}
        >
          <span className={`led-dot ${step[props.lane] ? "lit" : ""}`} aria-hidden />
        </button>
      ))}
    </Lane>
  );
}

function NoteCell({
  index,
  step,
  playing,
  className,
  onSelect,
  onGestureStart,
  onGesturePreview,
  onGestureEnd,
  scale,
}: Props & { index: number; step: Step; playing: boolean; className: string }) {
  const drag = useRef<{ startY: number; startNote: number } | null>(null);

  return (
    <button
      className={`note-cell ${step.state} ${playing ? "playing" : ""} ${className}`}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { startY: e.clientY, startNote: step.note };
        onGestureStart();
        onSelect(index);
        if (step.state === "rest") onGesturePreview(index, { state: "note" });
      }}
      onPointerMove={(e) => {
        if (!drag.current) return;
        const delta = Math.round((drag.current.startY - e.clientY) / DRAG_PX_PER_SEMITONE);
        // Chart-recognized range is 12-108, but the hardware itself plays 12-84.
        const chromatic = Math.min(PLAYABLE_MAX, Math.max(PLAYABLE_MIN, drag.current.startNote + delta));
        // When a scale is active the drag moves through scale degrees.
        const note = scale ? snapToScale(chromatic, scale) : chromatic;
        if (note !== step.note) onGesturePreview(index, { note });
      }}
      onPointerUp={() => {
        if (!drag.current) return;
        drag.current = null;
        onGestureEnd();
      }}
      // A cancelled pointer (touch interruption, OS gesture) still commits what
      // was previewed, so the edit stays a single undoable step.
      onPointerCancel={() => {
        if (!drag.current) return;
        drag.current = null;
        onGestureEnd();
      }}
      title="Drag up/down to change pitch"
    >
      {step.state === "tie" ? "‥" : noteName(step.note)}
    </button>
  );
}
