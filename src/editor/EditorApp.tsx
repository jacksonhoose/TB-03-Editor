import { useCallback, useEffect, useRef, useState } from "react";
import type { Pattern, Step } from "../core/pattern/model";
import { parsePatternPrm } from "../core/pattern/prm";
import { clonePattern, cycleGate, updateStep } from "../core/pattern/edit";
import { PreviewEngine } from "../core/sequencer/engine";
import { midiStore, useMidi } from "../app/midiStore";
import { libraryStore } from "../app/libraryStore";
import { session, useSession } from "../app/session";
import { Transport } from "./Transport";
import { Grid } from "./Grid";
import { Keyboard } from "./Keyboard";
import { Tools } from "./Tools";
import factoryPattern from "../core/pattern/fixtures/TB03_PTN1_01.PRM?raw";

interface History {
  past: Pattern[];
  present: Pattern;
  future: Pattern[];
}

const HISTORY_LIMIT = 100;

// The engine pulls live values at schedule time; the component mirrors its
// state into this object so the core stays free of React.
const live = { pattern: parsePatternPrm(factoryPattern), bpm: 130, channel: 2 };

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
  const [history, setHistory] = useState<History>({ past: [], present: live.pattern, future: [] });
  const [bpm, setBpm] = useState(130);
  const [playing, setPlaying] = useState(false);
  const [playhead, setPlayhead] = useState<number | null>(null);
  const [selected, setSelected] = useState(0);
  const gestureBase = useRef<Pattern | null>(null);
  const clipboard = useRef<Pattern | null>(null);

  const pattern = history.present;
  const channel = midi.detectedChannel ?? 2;

  useEffect(() => {
    live.pattern = pattern;
    live.bpm = bpm;
    live.channel = channel;
  }, [pattern, bpm, channel]);

  // Hand-off from the library: a loadRequest in the session store replaces the
  // working pattern (through history, so it's undoable). This synchronizes with
  // an external store, which is exactly what effects are for.
  useEffect(() => {
    if (!loadRequest) return;
    // oxlint-disable-next-line react/set-state-in-effect
    setHistory((h) => ({
      past: [...h.past.slice(-(HISTORY_LIMIT - 1)), h.present],
      present: clonePattern(loadRequest.pattern),
      future: [],
    }));
    setSelected(0);
    setSavedMark(null);
    session.consumeLoadRequest();
  }, [loadRequest]);

  const save = useCallback(
    async (asCopy: boolean) => {
      const name = asCopy && editingId ? `${editingName} copy` : editingName;
      const entry = await libraryStore.savePattern(live.pattern, {
        id: asCopy ? undefined : (editingId ?? undefined),
        name,
      });
      session.setEditingId(entry.id);
      if (asCopy) session.setEditingName(entry.name);
      setSavedMark({ pattern: live.pattern, name: entry.name });
    },
    [editingId, editingName],
  );

  const apply = useCallback((next: Pattern) => {
    setHistory((h) => ({
      past: [...h.past.slice(-(HISTORY_LIMIT - 1)), h.present],
      present: next,
      future: [],
    }));
  }, []);

  const undo = useCallback(() => {
    setHistory((h) =>
      h.past.length
        ? { past: h.past.slice(0, -1), present: h.past.at(-1)!, future: [h.present, ...h.future] }
        : h,
    );
  }, []);

  const redo = useCallback(() => {
    setHistory((h) =>
      h.future.length
        ? { past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1) }
        : h,
    );
  }, []);

  // Gestures (pitch drags) preview without flooding history, then commit once.
  const beginGesture = useCallback(() => {
    setHistory((h) => {
      gestureBase.current = h.present;
      return h;
    });
  }, []);

  const previewStep = useCallback((index: number, change: Partial<Step>) => {
    setHistory((h) => ({ ...h, present: updateStep(h.present, index, change) }));
  }, []);

  const endGesture = useCallback(() => {
    setHistory((h) => {
      const base = gestureBase.current;
      gestureBase.current = null;
      if (!base || base === h.present) return h;
      return { past: [...h.past.slice(-(HISTORY_LIMIT - 1)), base], present: h.present, future: [] };
    });
  }, []);

  const togglePlay = useCallback(() => {
    setPlaying((was) => {
      if (was) {
        engine.stop();
        setPlayhead(null);
      } else {
        engine.start();
      }
      return !was;
    });
  }, []);

  useEffect(() => {
    if (!playing) return;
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
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  useEffect(() => () => engine.stop(), []);

  const saved = savedMark !== null && savedMark.pattern === pattern && savedMark.name === editingName;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && /input|select|textarea/i.test(e.target.tagName)) return;
      if (e.code === "Space") {
        e.preventDefault();
        togglePlay();
      } else if (e.metaKey && e.key === "z") {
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
        const note = Math.min(84, Math.max(12, Math.floor(step.note / 12) * 12 + key));
        const next = updateStep(h.present, selected, { state: "note", note });
        return { past: [...h.past.slice(-(HISTORY_LIMIT - 1)), h.present], present: next, future: [] };
      });
      setSelected((s) => (s >= pattern.endStep ? 0 : s + 1));
    },
    [selected, pattern.endStep],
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
          apply(updateStep(pattern, i, { note: Math.min(84, Math.max(12, pattern.steps[i].note + delta)) }))
        }
        onGestureStart={beginGesture}
        onGesturePreview={previewStep}
        onGestureEnd={endGesture}
      />
      <Keyboard onKey={setNoteFromKeyboard} />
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
      {midi.error && <p className="error">{midi.error}</p>}
    </div>
  );
}
