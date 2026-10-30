import { PITCH_CLASS_NAMES } from "../core/pattern/notes";
import { SCALES, type ScaleName } from "../core/music/scales";

export interface ScaleLens {
  enabled: boolean;
  root: number;
  name: ScaleName;
}

interface Props {
  value: ScaleLens;
  onChange(next: ScaleLens): void;
  onQuantize(): void;
}

const SCALE_NAMES = Object.keys(SCALES) as ScaleName[];

export function ScaleBar({ value, onChange, onQuantize }: Props) {
  return (
    <section className="scale-bar" aria-label="Scale">
      <button
        className={`scale-toggle ${value.enabled ? "lit" : ""}`}
        onClick={() => onChange({ ...value, enabled: !value.enabled })}
        aria-pressed={value.enabled}
      >
        <span className="led-dot" aria-hidden />
        Scale
      </button>

      <select
        value={value.root}
        onChange={(e) => onChange({ ...value, root: Number(e.target.value) })}
        aria-label="Scale root"
      >
        {PITCH_CLASS_NAMES.map((name, i) => (
          <option key={i} value={i}>
            {name}
          </option>
        ))}
      </select>

      <select
        value={value.name}
        onChange={(e) => onChange({ ...value, name: e.target.value as ScaleName })}
        aria-label="Scale type"
      >
        {SCALE_NAMES.map((name) => (
          <option key={name} value={name}>
            {SCALES[name].label}
          </option>
        ))}
      </select>

      <button className="small-action" onClick={onQuantize} title="Snap all notes to this scale">
        Quantize to scale
      </button>

      {value.enabled && <span className="scale-hint">entry, drag &amp; generate stay in {PITCH_CLASS_NAMES[value.root]} {SCALES[value.name].label.toLowerCase()}</span>}
    </section>
  );
}
