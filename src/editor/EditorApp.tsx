import { useCallback, useEffect, useRef, useState } from "react";
import { PLAYABLE_MAX, PLAYABLE_MIN, type Pattern, type Step } from "../core/pattern/model";
import { clonePattern, cycleGate, quantizeToScale, updateStep } from "../core/pattern/edit";
import type { Scale } from "../core/music/scales";
import {
  apply as applyHistory,
  commitGesture,
  freshHistory,
  type History,
  previewPresent,
  redo as redoHistory,
  undo as undoHistory,
} from "../core/editor/history";
import { demoPattern } from "../core/pattern/demoPattern";
import { PreviewEngine } from "../core/sequencer/engine";
import { midiStore, useMidi } from "../app/midiStore";
import { libraryStore } from "../app/libraryStore";
import { session, useSession } from "../app/session";
import { Transport } from "./Transport";
import { Grid } from "./Grid";
import { Keyboard } from "./Keyboard";
import { Tools } from "./Tools";
import { Generate } from "./Generate";
import { ScaleBar, type ScaleLens } from "./ScaleBar";

// Module-scope so the engine can read live values with no React dependency, and
// so the working pattern + undo history survive leaving and re-entering the Edit
// view (the component remounts, but these persist).
const live = { pattern: demoPattern(), bpm: 130, channel: 2 };
let liveHistory: History<Pattern> = freshHistory(live.pattern);
let liveScale: ScaleLens = { enabled: false, root: 10, name: "naturalMinor" }; // default A# minor, off

const engine = new PreviewEngine({
  send: (data, at) => midiStore.send(data, at),
  clearQueue: () => midiStore.clearQueue(),
  now: () => performance.now(),
  getPattern: () => live.pattern,
  getBpm: () => live.bpm,
  getChannel: () => live.channel,
});

export function EditorApp() {
  const midi = useMidi();
  const { editingId, editingName, loadRequest } = useSession();
  const [savedMark, setSavedMark] = useState<{ pattern: Pattern; name: string } | null>(null);
  const [history, setHistory] = useState<History<Pattern>>(() => liveHistory);
  const [bpm, setBpm] = useState(() => live.bpm);
  const [playing, setPlaying] = useState(false);
  const [playhead, setPlayhead] = useState<number | null>(null);
  const [selected, setSelected] = useState(0);
  const [scaleLens, setScaleLens] = useState<ScaleLens>(() => liveScale);
  const presentRef = useRef(history.present);
  const gestureBase = useRef<Pattern | null>(null);
  const clipboard = useRef<Pattern | null>(null);

  const pattern = history.present;
  const channel = midi.detectedChannel ?? 2;
  const pickedScale: Scale = { root: scaleLens.root, name: scaleLens.name };
  const activeScale: Scale | null = scaleLens.enabled ? pickedScale : null;

  // Mirror React state out to the module singletons the engine reads, and keep
  // presentRef current for gesture capture (both updated after commit).
  useEffect(() => {
    live.pattern = pattern;
    live.bpm = bpm;
    live.channel = channel;
    liveHistory = history;
    liveScale = scaleLens;
    presentRef.current = pattern;
  }, [history, pattern, bpm, channel, scaleLens]);

  // Library hand-off: loading a pattern is a hard history boundary (you can't
  // undo back into the previously-edited pattern), which keeps editing identity
  // and content consistent — otherwise undo could desync them and a Save would
  // overwrite the wrong library entry.
  useEffect(() => {
    if (!loadRequest) return;
    // Synchronizing local editor state with the external session store is the
    // intended use of an effect; resetting history on load is deliberate.
    // oxlint-disable-next-line react/set-state-in-effect
    setHistory(freshHistory(clonePattern(loadRequest.pattern)));
    setSelected(0);
    setSavedMark(null);
    session.consumeLoadRequest();
  }, [loadRequest]);

  const save = useCallback(
    async (asCopy: boolean) => {
      const name = asCopy && editingId ? `${editingName} copy` : editingName;
      try {
        const entry = await libraryStore.savePattern(live.pattern, {
          id: asCopy ? undefined : (editingId ?? undefined),
          name,
        });
        session.setEditingId(entry.id);
        if (asCopy) session.setEditingName(entry.name);
        setSavedMark({ pattern: live.pattern, name: entry.name });
      } catch {
        // libraryStore already surfaced the error; don't mark as saved.
      }
    },
    [editingId, editingName],
  );

  const apply = useCallback((next: Pattern) => setHistory((h) => applyHistory(h, next)), []);
  const undo = useCallback(() => setHistory(undoHistory), []);
  const redo = useCallback(() => setHistory(redoHistory), []);

  // Gestures (pitch drags) preview directly onto `present`, then commit once as
  // a single undo step. Ref read/write happens in event handlers, never inside a
  // state updater, so React's double-invocation can't corrupt it.
  const beginGesture = useCallback(() => {
    gestureBase.current = presentRef.current;
  }, []);

  const previewStep = useCallback((index: number, change: Partial<Step>) => {
    setHistory((h) => previewPresent(h, updateStep(h.present, index, change)));
  }, []);

  const endGesture = useCallback(() => {
    const base = gestureBase.current;
    gestureBase.current = null;
    if (base == null) return;
    setHistory((h) => commitGesture(h, base));
  }, []);

  const togglePlay = useCallback(() => {
    setPlaying((was) => !was);
  }, []);

  // Drive the engine from the `playing` flag so start/stop happen outside a
  // state updater (keeping updaters pure).
  useEffect(() => {
    if (!playing) return;
    engine.start();
    let raf = 0;
    let last: number | null = null;
    const frame = () => {
      const pos = engine.position();
      if (pos !== last) {
        last = pos;
        setPlayhead(pos);
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      engine.stop();
      setPlayhead(null);
    };
  }, [playing]);

  useEffect(() => () => engine.stop(), []);

  const saved = savedMark !== null && savedMark.pattern === pattern && savedMark.name === editingName;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && /^(input|select|textarea)$/i.test(e.target.tagName)) return;
      if (e.code === "Space") {
        e.preventDefault();
        togglePlay();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [togglePlay, undo, redo]);

  const setNoteFromKeyboard = useCallback(
    (key: number) => {
      setHistory((h) => {
        const step = h.present.steps[selected];
        const note = Math.min(PLAYABLE_MAX, Math.max(PLAYABLE_MIN, Math.floor(step.note / 12) * 12 + key));
        return applyHistory(h, updateStep(h.present, selected, { state: "note", note }));
      });
      setSelected((s) => (s >= pattern.endStep ? 0 : s + 1));
    },
    [selected, pattern.endStep],
  );

  const quantize = useCallback(
    () => apply(quantizeToScale(pattern, { root: scaleLens.root, name: scaleLens.name })),
    [apply, pattern, scaleLens.root, scaleLens.name],
  );

  return (
    <div className="editor">
      <div className="editor-id">
        <input
          className="pattern-name-input"
          value={editingName}
          onChange={(e) => session.setEditingName(e.target.value)}
          aria-label="Pattern name"
        />
        <button className="small-action" onClick={() => save(false)}>
          {editingId ? "Save" : "Save to library"}
        </button>
        {editingId && (
          <button className="small-action" onClick={() => save(true)}>
            Save as copy
          </button>
        )}
        {saved && <span className="saved-note">saved</span>}
      </div>
      <Transport
        playing={playing}
        bpm={bpm}
        pattern={pattern}
        channel={channel}
        channelDetected={midi.detectedChannel !== null}
        onTogglePlay={togglePlay}
        onBpm={setBpm}
        onPattern={apply}
      />
      <Grid
        pattern={pattern}
        playhead={playhead}
        selected={selected}
        onSelect={setSelected}
        onCycleGate={(i) => apply(cycleGate(pattern, i))}
        onToggle={(i, key) => apply(updateStep(pattern, i, { [key]: !pattern.steps[i][key] }))}
        onOctave={(i, delta) =>
          apply(updateStep(pattern, i, { note: Math.min(PLAYABLE_MAX, Math.max(PLAYABLE_MIN, pattern.steps[i].note + delta)) }))
        }
        onGestureStart={beginGesture}
        onGesturePreview={previewStep}
        onGestureEnd={endGesture}
        scale={activeScale}
      />
      <Keyboard onKey={setNoteFromKeyboard} scale={activeScale} />
      <ScaleBar value={scaleLens} onChange={setScaleLens} onQuantize={quantize} />
      <Tools
        pattern={pattern}
        canUndo={history.past.length > 0}
        canRedo={history.future.length > 0}
        onApply={apply}
        onUndo={undo}
        onRedo={redo}
        onCopy={() => (clipboard.current = clonePattern(pattern))}
        onPaste={() => clipboard.current && apply(clonePattern(clipboard.current))}
      />
      <Generate pattern={pattern} onApply={apply} scale={activeScale} />
      {midi.error && <p className="error">{midi.error}</p>}
    </div>
  );
}
