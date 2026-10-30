import { midiStore } from "../app/midiStore";
import { SLIDE_CC } from "../core/sequencer/events";

/**
 * Controlled experiments for verifying unproven device behavior (research doc
 * §8): does slide need CC 102, note overlap, or both? where's the accent
 * velocity threshold? Each button plays one precise phrase on the detected
 * channel; you listen and report what the hardware does.
 */
export function DeviceCheck({ channel }: { channel: number }) {
  const ch = channel - 1;
  const send = (bytes: number[], atMs: number) => midiStore.send(Uint8Array.from(bytes), atMs);
  const on = (note: number, vel: number, at: number) => send([0x90 | ch, note, vel], at);
  const off = (note: number, at: number) => send([0x80 | ch, note, 0], at);
  const cc = (value: number, at: number) => send([0xb0 | ch, SLIDE_CC, value], at);

  const LOW = 33; // A1
  const HIGH = 45; // A2 — an octave, so a glide is unmistakable

  // Overlapping notes, NO CC102.
  const slideOverlapOnly = () => {
    const t = performance.now() + 20;
    on(LOW, 80, t);
    on(HIGH, 80, t + 400);
    off(LOW, t + 440); // LOW still sounding when HIGH starts
    off(HIGH, t + 900);
  };

  // CC102 engaged, notes NOT overlapping (clean gap).
  const slideCcOnly = () => {
    const t = performance.now() + 20;
    cc(127, t);
    on(LOW, 80, t + 10);
    off(LOW, t + 380);
    on(HIGH, 80, t + 430); // gap — no overlap
    off(HIGH, t + 850);
    cc(0, t + 900);
  };

  // Both: CC102 engaged AND notes overlapping (what the editor currently does).
  const slideBoth = () => {
    const t = performance.now() + 20;
    cc(127, t);
    on(LOW, 80, t + 10);
    on(HIGH, 80, t + 410);
    off(LOW, t + 450);
    off(HIGH, t + 850);
    cc(0, t + 900);
  };

  const playAt = (vel: number) => {
    const t = performance.now() + 20;
    on(LOW, vel, t);
    off(LOW, t + 400);
  };

  const panic = () => {
    cc(0, performance.now());
    midiStore.send(Uint8Array.from([0xb0 | ch, 123, 0]));
  };

  return (
    <section className="device-check">
      <h3>Device check (channel {channel})</h3>

      <div className="check-group">
        <span className="check-label">Slide — does A1 glide up to A2?</span>
        <button onClick={slideOverlapOnly}>Overlap only</button>
        <button onClick={slideCcOnly}>CC102 only</button>
        <button onClick={slideBoth}>Overlap + CC102</button>
      </div>

      <div className="check-group">
        <span className="check-label">Accent threshold — which sounds accented?</span>
        <button onClick={() => playAt(99)}>Velocity 99</button>
        <button onClick={() => playAt(100)}>Velocity 100</button>
        <button onClick={() => playAt(64)}>Velocity 64</button>
      </div>

      <div className="check-group">
        <button onClick={panic}>Panic (all notes off)</button>
      </div>
    </section>
  );
}
