import { useState } from "react";
import type { Pattern } from "../core/pattern/model";
import { PITCH_CLASS_NAMES } from "../core/pattern/notes";
import { randomPattern, mutate, type GenerateOptions } from "../core/pattern/generate";
import type { Scale } from "../core/music/scales";

const PITCH_CLASSES = PITCH_CLASS_NAMES;
/** Map a pitch class (0-11) to a MIDI note in a low octave, matching the device's acid range. */
const rootNote = (pitchClass: number) => 24 + pitchClass;

interface Props {
  pattern: Pattern;
  onApply(next: Pattern): void;
  scale: Scale | null;
}

export function Generate({ pattern, onApply, scale }: Props) {
  const [root, setRoot] = useState(9); // A
  const [octaves, setOctaves] = useState<1 | 2 | 3>(1);
  const [noteDensity, setNoteDensity] = useState(0.8);
  const [accentProb, setAccentProb] = useState(0.3);
  const [slideProb, setSlideProb] = useState(0.3);

  // When a scale is active it drives the root and constrains pitches.
  const effectiveRoot = scale ? scale.root : root;
  const opts = (): GenerateOptions => ({
    noteDensity,
    accentProb,
    slideProb,
    octaves,
    root: rootNote(effectiveRoot),
    scale,
  });

  return (
    <section className="generate" aria-label="Generate">
      <div className="generate-actions">
        <button className="gen-btn" onClick={() => onApply(randomPattern(pattern, opts(), Math.random))}>
          Randomize
        </button>
        <button className="gen-btn" onClick={() => onApply(mutate(pattern, opts(), Math.random))}>
          Mutate
        </button>
      </div>

      <div className="generate-controls">
        <Slider label="Notes" value={noteDensity} onChange={setNoteDensity} />
        <Slider label="Accents" value={accentProb} onChange={setAccentProb} />
        <Slider label="Slides" value={slideProb} onChange={setSlideProb} />

        <label className="gen-field">
          <span>Octaves</span>
          <span className="octave-toggle">
            {([1, 2, 3] as const).map((n) => (
              <button key={n} className={octaves === n ? "on" : ""} onClick={() => setOctaves(n)} aria-pressed={octaves === n}>
                {n}
              </button>
            ))}
          </span>
        </label>

        <label className="gen-field">
          <span>Root{scale ? " (scale)" : ""}</span>
          <select
            value={effectiveRoot}
            onChange={(e) => setRoot(Number(e.target.value))}
            disabled={scale !== null}
            title={scale ? "Driven by the active scale" : undefined}
          >
            {PITCH_CLASSES.map((name, i) => (
              <option key={i} value={i}>
                {name}
              </option>
            ))}
          </select>
        </label>
      </div>
    </section>
  );
}

function Slider({ label, value, onChange }: { label: string; value: number; onChange(v: number): void }) {
  return (
    <label className="gen-field">
      <span>
        {label} <span className="gen-pct">{Math.round(value * 100)}%</span>
      </span>
      <input
        type="range"
        min={0}
        max={1}
        step={0.05}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label={label}
      />
    </label>
  );
}
