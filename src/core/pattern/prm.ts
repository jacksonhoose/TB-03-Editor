import { NOTE_MAX, NOTE_MIN, STEP_COUNT, type Pattern, type Step, type StepState } from "./model";

/**
 * Codec for the TB-03's backup-mode pattern files (TB03_PTN{1-4}_{01-24}.PRM).
 *
 * Format (verified byte-for-byte against a real device, firmware backup):
 *
 *   END_STEP\t= 15\n
 *   TRIPLET\t= 0\n
 *   STEP 1\t= STATE=1 NOTE=27 ACCENT=0 SLIDE=0\n
 *   ...all 16 STEP lines always present...
 *
 * serialize(parse(text)) must reproduce the input byte-identically.
 */

const STATE_TO_CODE: Record<StepState, number> = { rest: 0, note: 1, tie: 2 };
const CODE_TO_STATE: StepState[] = ["rest", "note", "tie"];

const STEP_LINE = /^STEP (\d+)\t= STATE=(\d+) NOTE=(\d+) ACCENT=([01]) SLIDE=([01])$/;

export function parsePatternPrm(text: string): Pattern {
  // Tolerate CRLF (a file round-tripped through a Windows editor) — device
  // files are LF, and serialize() always emits LF, so byte-identity holds there.
  const lines = text.split("\n").map((l) => (l.endsWith("\r") ? l.slice(0, -1) : l));
  if (lines.at(-1) === "") lines.pop();
  if (lines.length !== 2 + STEP_COUNT) {
    throw new Error(`Expected ${2 + STEP_COUNT} lines, got ${lines.length}`);
  }

  const endStep = parseKeyLine(lines[0], "END_STEP");
  if (endStep < 0 || endStep >= STEP_COUNT) throw new Error(`END_STEP out of range: ${endStep}`);

  const tripletCode = parseKeyLine(lines[1], "TRIPLET");
  if (tripletCode !== 0 && tripletCode !== 1) throw new Error(`TRIPLET out of range: ${tripletCode}`);

  const steps: Step[] = lines.slice(2).map((line, i) => {
    const m = STEP_LINE.exec(line);
    if (!m) throw new Error(`Malformed step line ${i + 1}: ${JSON.stringify(line)}`);
    if (Number(m[1]) !== i + 1) throw new Error(`Step line out of order: expected ${i + 1}, got ${m[1]}`);
    const state = CODE_TO_STATE[Number(m[2])];
    if (!state) throw new Error(`Unknown STATE=${m[2]} on step ${i + 1}`);
    const note = Number(m[3]);
    if (note > 127) throw new Error(`NOTE out of range on step ${i + 1}: ${note}`);
    return { state, note, accent: m[4] === "1", slide: m[5] === "1" };
  });

  return { endStep, triplet: tripletCode === 1, steps };
}

export function serializePatternPrm(pattern: Pattern): string {
  // Last line of defense before bytes reach a device slot: never emit a file
  // the hardware couldn't have written itself.
  if (pattern.steps.length !== STEP_COUNT) {
    throw new Error(`Pattern must have exactly ${STEP_COUNT} steps`);
  }
  if (!Number.isInteger(pattern.endStep) || pattern.endStep < 0 || pattern.endStep >= STEP_COUNT) {
    throw new Error(`END_STEP out of range: ${pattern.endStep}`);
  }
  pattern.steps.forEach((s, i) => {
    if (!Number.isInteger(s.note) || s.note < NOTE_MIN || s.note > NOTE_MAX) {
      throw new Error(`Step ${i + 1}: NOTE must be an integer ${NOTE_MIN}-${NOTE_MAX}, got ${s.note}`);
    }
  });
  const lines = [
    `END_STEP\t= ${pattern.endStep}`,
    `TRIPLET\t= ${pattern.triplet ? 1 : 0}`,
    ...pattern.steps.map(
      (s, i) =>
        `STEP ${i + 1}\t= STATE=${STATE_TO_CODE[s.state]} NOTE=${s.note} ACCENT=${s.accent ? 1 : 0} SLIDE=${s.slide ? 1 : 0}`,
    ),
  ];
  return lines.join("\n") + "\n";
}

function parseKeyLine(line: string | undefined, key: string): number {
  const m = new RegExp(`^${key}\t= (\\d+)$`).exec(line ?? "");
  if (!m) throw new Error(`Malformed ${key} line: ${JSON.stringify(line)}`);
  return Number(m[1]);
}
