import type { Pattern } from "../core/pattern/model";
import { setEndStep, setTriplet } from "../core/pattern/edit";

interface Props {
  playing: boolean;
  bpm: number;
  pattern: Pattern;
  channel: number;
  channelDetected: boolean;
  onTogglePlay(): void;
  onBpm(bpm: number): void;
  onPattern(next: Pattern): void;
}

export function Transport({ playing, bpm, pattern, channel, channelDetected, onTogglePlay, onBpm, onPattern }: Props) {
  return (
    <section className="transport">
      <button
        className={`run ${playing ? "lit" : ""}`}
        onClick={onTogglePlay}
        aria-pressed={playing}
        title="Run/stop (space)"
      >
        Run
      </button>

      <div className="display-block">
        <span className="display-label">Tempo</span>
        <div className="display-row">
          <button className="nudge" onClick={() => onBpm(Math.max(40, bpm - 1))} aria-label="Tempo down">
            −
          </button>
          <output className="led-display seg7">{bpm.toFixed(1)}</output>
          <button className="nudge" onClick={() => onBpm(Math.min(300, bpm + 1))} aria-label="Tempo up">
            +
          </button>
        </div>
      </div>

      <div className="display-block">
        <span className="display-label">Last step</span>
        <div className="display-row">
          <button
            className="nudge"
            onClick={() => onPattern(setEndStep(pattern, pattern.endStep - 1))}
            aria-label="Fewer steps"
          >
            −
          </button>
          <output className="led-display seg7">{String(pattern.endStep + 1).padStart(2, "0")}</output>
          <button
            className="nudge"
            onClick={() => onPattern(setEndStep(pattern, pattern.endStep + 1))}
            aria-label="More steps"
          >
            +
          </button>
        </div>
      </div>

      <button
        className={`panel-toggle ${pattern.triplet ? "lit" : ""}`}
        onClick={() => onPattern(setTriplet(pattern, !pattern.triplet))}
        aria-pressed={pattern.triplet}
      >
        <span className="led-dot" aria-hidden />
        Triplet
      </button>

      <div className="channel-badge" title="MIDI channel (auto-detected from the device)">
        <span className="display-label">Channel</span>
        <output className="led-display seg7 small">{channel}</output>
        <span className="detect-note">{channelDetected ? "from device" : "default"}</span>
      </div>
    </section>
  );
}
