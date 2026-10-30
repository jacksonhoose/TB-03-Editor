import { useState } from "react";
import { libraryStore, type WriteRitual as Ritual } from "../app/libraryStore";

/**
 * After a successful device write, the files are on the drive but NOT yet in
 * the TB-03's memory — the hardware commit (eject, then [TAP]) is manual and
 * order-sensitive. This stays on screen until dismissed so the steps can't be
 * missed mid-flow.
 */
export function WriteRitual({ ritual }: { ritual: Ritual }) {
  const [done, setDone] = useState<boolean[]>([false, false, false, false]);
  const toggle = (i: number) => setDone((d) => d.map((v, j) => (j === i ? !v : v)));
  const allDone = done.every(Boolean);

  const steps = [
    {
      text: "Eject the TB-03 drive in Finder",
      detail: "Drag it to the Trash, or use the eject button. This flushes the files to the drive.",
    },
    {
      text: "Then press [TAP] on the device",
      detail: "The LEDs blink while it writes the patterns into memory.",
    },
    {
      text: "Wait for the LEDs to stop blinking",
      detail: "Don't power off while they're still blinking.",
    },
    { text: "Power the TB-03 off, then on", detail: "Your written patterns take effect on the next power-up." },
  ];

  return (
    <section className="write-ritual" role="status" aria-live="polite">
      <header>
        <strong>
          Wrote {ritual.written} pattern{ritual.written === 1 ? "" : "s"} to the drive
        </strong>
        <span>Now finish on the hardware — the patterns aren't in the TB-03's memory yet.</span>
      </header>

      <p className="order-warning">
        Order matters: <b>eject first, then TAP.</b> Pressing [TAP] before ejecting can corrupt the write.
      </p>

      <ol className="ritual-steps">
        {steps.map((step, i) => (
          <li key={i} className={done[i] ? "checked" : ""}>
            <label>
              <input type="checkbox" checked={done[i]} onChange={() => toggle(i)} />
              <span className="step-text">
                {step.text}
                <span className="step-detail">{step.detail}</span>
              </span>
            </label>
          </li>
        ))}
      </ol>

      <button className="small-action" onClick={() => libraryStore.dismissWriteRitual()}>
        {allDone ? "Done" : "Dismiss"}
      </button>
    </section>
  );
}
