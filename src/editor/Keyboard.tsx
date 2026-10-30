const KEYS = [
  { pc: 0, name: "C", black: false },
  { pc: 1, name: "C#", black: true },
  { pc: 2, name: "D", black: false },
  { pc: 3, name: "D#", black: true },
  { pc: 4, name: "E", black: false },
  { pc: 5, name: "F", black: false },
  { pc: 6, name: "F#", black: true },
  { pc: 7, name: "G", black: false },
  { pc: 8, name: "G#", black: true },
  { pc: 9, name: "A", black: false },
  { pc: 10, name: "A#", black: true },
  { pc: 11, name: "B", black: false },
  { pc: 12, name: "C", black: false },
];

/**
 * One-octave entry strip: sets the selected step's pitch class and advances
 * to the next step, like the hardware's pitch-entry flow but visible.
 */
export function Keyboard({ onKey }: { onKey(pitchIndex: number): void }) {
  return (
    <section className="keyboard" aria-label="Pitch entry keyboard">
      {KEYS.map((key, i) => (
        <button
          key={i}
          className={`key ${key.black ? "black" : "white"}`}
          onClick={() => onKey(key.pc)}
          aria-label={`Set pitch ${key.name}`}
        >
          {key.name}
        </button>
      ))}
    </section>
  );
}
