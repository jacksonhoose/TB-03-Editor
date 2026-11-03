import { useEffect, useState } from "react";
import { libraryStore, useLibrary } from "../app/libraryStore";
import { session } from "../app/session";
import type { PatternSet } from "../core/library/types";
import { SLOTS_PER_GROUP, slotLabel } from "../core/library/types";
import { noteName } from "../core/pattern/notes";
import type { LibraryPattern } from "../core/library/types";
import { WriteRitual } from "./WriteRitual";

export function LibraryApp() {
  const library = useLibrary();
  const [selectedPatternId, setSelectedPatternId] = useState<string | null>(null);
  const [openSetId, setOpenSetId] = useState<string | null>(null);
  const [activeTags, setActiveTags] = useState<string[]>([]);

  useEffect(() => {
    libraryStore.init();
  }, []);

  const selectedPattern = library.patterns.find((p) => p.id === selectedPatternId) ?? null;

  const allTags = [...new Set(library.patterns.flatMap((p) => p.tags))].sort((a, b) => a.localeCompare(b));
  const toggleTag = (t: string) =>
    setActiveTags((ts) => (ts.includes(t) ? ts.filter((x) => x !== t) : [...ts, t]));
  // OR filter: a pattern matches if it carries any of the active tags.
  const visiblePatterns =
    activeTags.length === 0
      ? library.patterns
      : library.patterns.filter((p) => p.tags.some((t) => activeTags.includes(t)));

  // Esc cancels placing.
  useEffect(() => {
    if (!selectedPattern) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setSelectedPatternId(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedPattern]);

  if (!library.loaded) return <p className="library-empty">Loading library…</p>;

  const placing = selectedPattern !== null;
  const placeInto = (setId: string, slot: number) => {
    if (!selectedPattern) return;
    libraryStore.assignSlot(setId, slot, selectedPattern.pattern);
    setSelectedPatternId(null); // one placement per selection
  };

  return (
    <div className="library">
      {selectedPattern && (
        <div className="placing-banner" role="status">
          Placing <strong>{selectedPattern.name}</strong> — click a slot in a set below to drop it in.
          <button className="small-action" onClick={() => setSelectedPatternId(null)}>
            Cancel
          </button>
        </div>
      )}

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
              {activeTags.length > 0
                ? `${visiblePatterns.length} of ${library.patterns.length} shown`
                : "Load opens a pattern in the editor · click a row to place it into a set"}
            </span>
          </header>
          {allTags.length > 0 && (
            <div className="tag-filter" aria-label="Filter by tag">
              {allTags.map((t) => (
                <button
                  key={t}
                  className={`tag-chip ${activeTags.includes(t) ? "active" : ""}`}
                  onClick={() => toggleTag(t)}
                  aria-pressed={activeTags.includes(t)}
                >
                  {t}
                </button>
              ))}
              {activeTags.length > 0 && (
                <button className="tag-clear" onClick={() => setActiveTags([])}>
                  clear
                </button>
              )}
            </div>
          )}
          {library.patterns.length === 0 ? (
            <p className="library-empty">Nothing saved yet. Edit a pattern and press Save.</p>
          ) : visiblePatterns.length === 0 ? (
            <p className="library-empty">No patterns with these tags.</p>
          ) : (
            <ul className="pattern-list">
              {visiblePatterns.map((p) => (
                <PatternRow
                  key={p.id}
                  entry={p}
                  selected={p.id === selectedPatternId}
                  onSelect={() => setSelectedPatternId(p.id === selectedPatternId ? null : p.id)}
                />
              ))}
            </ul>
          )}
        </section>

        <section className="sets-pane">
          <header className="pane-header">
            <h2>Sets</h2>
            <button className="small-action" onClick={() => libraryStore.createSet("New set")}>
              New set
            </button>
          </header>
          {library.sets.length === 0 && (
            <p className="library-empty">
              No sets yet. “New set”, then place patterns into its slots to arrange what gets written to the device.
            </p>
          )}
          <ul className="set-list">
            {library.sets.map((s) => (
              <SetRow
                key={s.id}
                set={s}
                open={s.id === openSetId}
                onToggle={() => setOpenSetId(s.id === openSetId ? null : s.id)}
                placing={placing}
                onPlace={(slot) => placeInto(s.id, slot)}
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
  const [showBackups, setShowBackups] = useState(false);

  if (!library.deviceName) {
    return (
      <section className="device-panel">
        <span className="device-state">
          <span className="led-dot" aria-hidden /> Device files not connected
        </span>
        <span className="hint">
          Connect the TB-03 drive (top right) to back up, restore, or write patterns. Backup mode: hold [RUN/STOP]
          while powering on.
        </span>
      </section>
    );
  }

  return (
    <section className="device-panel">
      <span className="device-state">
        <span className="led-dot lit" aria-hidden /> Device: <strong>{library.deviceName}</strong>
      </span>
      <button className="small-action" disabled={!!library.busy} onClick={() => libraryStore.pullSnapshot()}>
        Back up now
      </button>
      <button className="small-action" onClick={() => setShowBackups((v) => !v)}>
        Restore from a backup… ({library.snapshots.length})
      </button>
      {showBackups && <BackupsList />}
    </section>
  );
}

function BackupsList() {
  const library = useLibrary();
  const [confirmId, setConfirmId] = useState<string | null>(null);

  return (
    <div className="backups">
      <div className="backups-head">
        <span className="hint">
          Restoring writes a backup's 96 patterns + 7 tracks back to the device (a fresh backup is taken first).
        </span>
        {library.snapshots.length > 0 && (
          <button className="small-action danger" onClick={() => libraryStore.clearSnapshots()}>
            Clear backups
          </button>
        )}
      </div>
      {library.snapshots.length === 0 ? (
        <p className="hint">No backups yet.</p>
      ) : (
        <ul className="backups-list">
          {library.snapshots.map((b) => (
            <li key={b.id} className="backup-row">
              <span className="backup-name">{b.name}</span>
              {confirmId === b.id ? (
                <span className="confirm-write">
                  Overwrite the device with this backup?
                  <button
                    className="small-action danger"
                    disabled={!!library.busy}
                    onClick={() => {
                      setConfirmId(null);
                      libraryStore.restoreSnapshot(b.id);
                    }}
                  >
                    Restore
                  </button>
                  <button className="small-action" onClick={() => setConfirmId(null)}>
                    Cancel
                  </button>
                </span>
              ) : (
                <button className="small-action" disabled={!!library.busy} onClick={() => setConfirmId(b.id)}>
                  Restore…
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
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
      title="Click to place into a set"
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
  placing,
  onPlace,
  deviceConnected,
  busy,
}: {
  set: PatternSet;
  open: boolean;
  onToggle(): void;
  placing: boolean;
  onPlace(slot: number): void;
  deviceConnected: boolean;
  busy: boolean;
}) {
  const [confirmingWrite, setConfirmingWrite] = useState(false);
  const [name, setName] = useState(set.name);
  const filled = set.slots.filter(Boolean).length;

  const commitName = () => {
    const next = name.trim() || "New set";
    if (next !== name) setName(next);
    if (next !== set.name) libraryStore.renameSet(set.id, next);
  };

  return (
    <li className={`set-row ${placing ? "placing" : ""}`}>
      <header className="set-header">
        <button
          className="set-toggle"
          onClick={onToggle}
          aria-expanded={open || placing}
          aria-label={open || placing ? "Collapse slots" : "Expand slots"}
        >
          {open || placing ? "▾" : "▸"}
        </button>
        <input
          className="set-name-input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={commitName}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          aria-label="Set name"
        />
        <span className="pattern-meta">{filled}/96</span>
        {deviceConnected &&
          (confirmingWrite ? (
            <span className="confirm-write">
              Overwrites {filled} slot{filled === 1 ? "" : "s"} on the connected device — make sure it's the right
              TB-03. A backup is taken first.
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
            <button className="small-action" disabled={filled === 0 || busy} onClick={() => setConfirmingWrite(true)}>
              Write to device…
            </button>
          ))}
        <button className="small-action danger" onClick={() => libraryStore.deleteSet(set.id)}>
          Delete
        </button>
      </header>
      {(open || placing) && (
        <SlotGrid
          set={set}
          placing={placing}
          onSlotClick={(i) => {
            if (placing) {
              onPlace(i);
              return;
            }
            const slot = set.slots[i];
            if (slot) session.openInEditor(slot, { libraryId: null, name: `${set.name} · ${slotLabel(i)}` });
          }}
          onSlotClear={(i) => libraryStore.assignSlot(set.id, i, null)}
        />
      )}
    </li>
  );
}

function SlotGrid({
  set,
  placing,
  onSlotClick,
  onSlotClear,
}: {
  set: PatternSet;
  placing: boolean;
  onSlotClick(i: number): void;
  onSlotClear(i: number): void;
}) {
  return (
    <div className={`slot-grid ${placing ? "placing" : ""}`}>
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
                  className={`slot ${filled ? "filled" : ""} ${placing ? "target" : ""}`}
                  title={`${slotLabel(index)}${placing ? " — place here" : filled ? " — click to open, ⌥-click to clear" : ""}`}
                  onClick={(e) => (!placing && e.altKey ? onSlotClear(index) : onSlotClick(index))}
                >
                  {String(n + 1).padStart(2, "0")}
                </button>
              );
            })}
          </div>
        </div>
      ))}
      <p className="hint">
        {placing
          ? "Click a slot to place the selected pattern. Empty slots are left untouched on the device."
          : "Click a filled slot to open it in the editor. ⌥-click clears a slot."}
      </p>
    </div>
  );
}
