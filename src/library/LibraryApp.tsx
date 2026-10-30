import { useEffect, useState } from "react";
import { libraryStore, useLibrary } from "../app/libraryStore";
import { session } from "../app/session";
import type { LibraryPattern, PatternSet } from "../core/library/types";
import { SLOTS_PER_GROUP, slotLabel } from "../core/library/types";
import { noteName } from "../core/pattern/notes";
import { WriteRitual } from "./WriteRitual";

export function LibraryApp() {
  const library = useLibrary();
  const [selectedPatternId, setSelectedPatternId] = useState<string | null>(null);
  const [openSetId, setOpenSetId] = useState<string | null>(null);

  useEffect(() => {
    libraryStore.init();
  }, []);

  if (!library.loaded) return <p className="library-empty">Loading library…</p>;

  const selectedPattern = library.patterns.find((p) => p.id === selectedPatternId) ?? null;

  return (
    <div className="library">
      <DevicePanel />
      {library.busy && <p className="busy">{library.busy}</p>}
      {library.notice && <p className="notice">{library.notice}</p>}
      {library.error && <p className="error">{library.error}</p>}
      {library.writeRitual && <WriteRitual ritual={library.writeRitual} />}

      <div className="library-columns">
        <section className="patterns-pane">
          <header className="pane-header">
            <h2>Patterns</h2>
            <span className="hint">
              {selectedPattern
                ? `“${selectedPattern.name}” selected — click a set slot to place it`
                : "Load opens a pattern in the editor; click a row to select it for set building"}
            </span>
          </header>
          {library.patterns.length === 0 && (
            <p className="library-empty">
              Nothing saved yet. Edit a pattern and press Save, or open one from a snapshot below.
            </p>
          )}
          <ul className="pattern-list">
            {library.patterns.map((p) => (
              <PatternRow
                key={p.id}
                entry={p}
                selected={p.id === selectedPatternId}
                onSelect={() => setSelectedPatternId(p.id === selectedPatternId ? null : p.id)}
              />
            ))}
          </ul>
        </section>

        <section className="sets-pane">
          <header className="pane-header">
            <h2>Sets &amp; snapshots</h2>
            <button className="small-action" onClick={() => libraryStore.createSet("New set")}>
              New set
            </button>
          </header>
          <ul className="set-list">
            {library.sets.map((s) => (
              <SetRow
                key={s.id}
                set={s}
                open={s.id === openSetId}
                onToggle={() => setOpenSetId(s.id === openSetId ? null : s.id)}
                selectedPattern={selectedPattern}
                deviceConnected={library.deviceName !== null}
                busy={!!library.busy}
              />
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

function DevicePanel() {
  const library = useLibrary();
  return (
    <section className="device-panel">
      <div className="device-state">
        <span className={`led-dot ${library.deviceName ? "lit" : ""}`} aria-hidden />
        {library.deviceName ? (
          <>
            Device folder: <strong>{library.deviceName}</strong>
          </>
        ) : (
          "No device folder connected"
        )}
      </div>
      {library.deviceName ? (
        <>
          <button className="small-action" disabled={!!library.busy} onClick={() => libraryStore.pullSnapshot()}>
            Snapshot device
          </button>
          <button className="small-action" disabled={!!library.busy} onClick={() => libraryStore.disconnectDevice()}>
            Disconnect
          </button>
        </>
      ) : (
        <button className="small-action" disabled={!!library.busy} onClick={() => libraryStore.connectDevice()}>
          Connect device folder
        </button>
      )}
      <span className="hint">
        Backup mode: hold [RUN/STOP] while powering on, then pick the TB-03 drive here.
      </span>
    </section>
  );
}

function PatternRow({
  entry,
  selected,
  onSelect,
}: {
  entry: LibraryPattern;
  selected: boolean;
  onSelect(): void;
}) {
  const [tags, setTags] = useState(entry.tags.join(", "));

  const firstNote = entry.pattern.steps.find((s) => s.state === "note");
  return (
    <li
      className={`pattern-row ${selected ? "selected" : ""}`}
      onClick={onSelect}
      title="Click to select for set building"
    >
      <span className="pattern-name">{entry.name}</span>
      <span className="pattern-meta">
        {entry.pattern.endStep + 1} steps
        {firstNote ? ` · ${noteName(firstNote.note)}` : ""}
      </span>
      <input
        className="tags-input"
        value={tags}
        placeholder="tags…"
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => setTags(e.target.value)}
        onBlur={() =>
          libraryStore.updatePatternMeta(entry.id, {
            tags: tags.split(",").map((t) => t.trim()).filter(Boolean),
          })
        }
      />
      <button
        className="small-action"
        onClick={(e) => {
          e.stopPropagation();
          session.openInEditor(entry.pattern, { libraryId: entry.id, name: entry.name });
        }}
      >
        Load
      </button>
      <button
        className="small-action danger"
        onClick={(e) => {
          e.stopPropagation();
          libraryStore.deletePattern(entry.id);
        }}
      >
        Delete
      </button>
    </li>
  );
}

function SetRow({
  set,
  open,
  onToggle,
  selectedPattern,
  deviceConnected,
  busy,
}: {
  set: PatternSet;
  open: boolean;
  onToggle(): void;
  selectedPattern: LibraryPattern | null;
  deviceConnected: boolean;
  busy: boolean;
}) {
  const [confirmingWrite, setConfirmingWrite] = useState(false);
  const filled = set.slots.filter(Boolean).length;

  return (
    <li className={`set-row ${set.kind}`}>
      <header className="set-header">
        <button className="set-name" onClick={onToggle} aria-expanded={open}>
          {set.kind === "snapshot" ? "◼" : "▦"} {set.name}
        </button>
        <span className="pattern-meta">
          {filled}/{set.slots.length}
        </span>
        {deviceConnected &&
          (confirmingWrite ? (
            <span className="confirm-write">
              Overwrites {filled} slot{filled === 1 ? "" : "s"} on the connected device
              {set.kind === "snapshot" ? " (patterns + tracks)" : ""} — make sure it's the right TB-03. A snapshot is
              taken first.
              <button
                className="small-action danger"
                disabled={busy}
                onClick={() => {
                  setConfirmingWrite(false);
                  libraryStore.writeSetToDevice(set.id);
                }}
              >
                Write now
              </button>
              <button className="small-action" onClick={() => setConfirmingWrite(false)}>
                Cancel
              </button>
            </span>
          ) : (
            <button
              className="small-action"
              disabled={filled === 0 || busy}
              onClick={() => setConfirmingWrite(true)}
            >
              Write to device…
            </button>
          ))}
        {set.kind === "set" && (
          <button className="small-action danger" onClick={() => libraryStore.deleteSet(set.id)}>
            Delete
          </button>
        )}
      </header>
      {open && (
        <SlotGrid
          set={set}
          onSlotClick={(i) => {
            const slot = set.slots[i];
            if (set.kind === "snapshot") {
              if (slot) session.openInEditor(slot, { libraryId: null, name: `${set.name} · ${slotLabel(i)}` });
              return;
            }
            if (selectedPattern) libraryStore.assignSlot(set.id, i, selectedPattern.pattern);
            else if (slot) session.openInEditor(slot, { libraryId: null, name: `${set.name} · ${slotLabel(i)}` });
          }}
          onSlotClear={(i) => set.kind === "set" && libraryStore.assignSlot(set.id, i, null)}
        />
      )}
    </li>
  );
}

function SlotGrid({
  set,
  onSlotClick,
  onSlotClear,
}: {
  set: PatternSet;
  onSlotClick(i: number): void;
  onSlotClear(i: number): void;
}) {
  return (
    <div className="slot-grid">
      {[0, 1, 2, 3].map((group) => (
        <div className="slot-group" key={group}>
          <span className="slot-group-label">{["I", "II", "III", "IV"][group]}</span>
          <div className="slot-cells">
            {Array.from({ length: SLOTS_PER_GROUP }, (_, n) => {
              const index = group * SLOTS_PER_GROUP + n;
              const filled = set.slots[index] !== null;
              return (
                <button
                  key={n}
                  className={`slot ${filled ? "filled" : ""}`}
                  title={`${slotLabel(index)}${filled ? " — click to open/assign, ⌥-click to clear" : ""}`}
                  onClick={(e) => (e.altKey ? onSlotClear(index) : onSlotClick(index))}
                >
                  {String(n + 1).padStart(2, "0")}
                </button>
              );
            })}
          </div>
        </div>
      ))}
      <p className="hint">
        {set.kind === "snapshot"
          ? "Click a slot to open that pattern in the editor."
          : "Select a library pattern, then click a slot to place it. ⌥-click clears a slot. Empty slots are left untouched on the device."}
      </p>
    </div>
  );
}
