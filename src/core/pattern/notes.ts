export const PITCH_CLASS_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const NAMES = PITCH_CLASS_NAMES;

/** MIDI note number → display name (60 = C4). */
export function noteName(note: number): string {
  return `${NAMES[note % 12]}${Math.floor(note / 12) - 1}`;
}

/** Index of the note within its octave, 0-11. */
export function pitchClass(note: number): number {
  return note % 12;
}
