import { useCallback, useEffect, useState } from "react";
import { emptyPattern, type Pattern } from "../core/pattern/model";
import { PreviewEngine } from "../core/sequencer/engine";
import { barPattern } from "../core/song/sequence";
import { groupSlotBase, newBar, SONG_TRACK_COUNT, type BarEntry } from "../core/song/model";
import { songToTrackText } from "../core/song/trackPrm";
import { SLOTS_PER_GROUP } from "../core/library/types";
import { midiStore, useMidi } from "../app/midiStore";
import { libraryStore, useLibrary } from "../app/libraryStore";
import { songStore, useSongs } from "../app/songStore";
import { WriteRitual } from "../library/WriteRitual";

const GROUP_LABELS = ["I", "II", "III", "IV"];
const SECTIONS = ["A", "B", "C"];
const inGroupLabel = (idx: number) => `${SECTIONS[Math.floor(idx / 8)]}${(idx % 8) + 1}`;

interface WorkingSong {
  id: string | null;
  name: string;
  setId: string;
  track: number;
  bars: BarEntry[];
  createdAt: number | null;
}

// Module-scope engine + live values it reads at schedule time (like the editor).
const live = { track: 1, bars: [] as BarEntry[], slots: [] as (Pattern | null)[], bpm: 130, channel: 2, barIndex: 0 };
const engine = new PreviewEngine({
  send: (data, at) => midiStore.send(data, at),
  clearQueue: () => midiStore.clearQueue(),
  now: () => performance.now(),
  getPattern: () => {
    if (live.bars.length === 0) return emptyPattern();
    const p = barPattern(live, live.slots, live.barIndex % live.bars.length) ?? emptyPattern();
    live.barIndex++;
    return p;
  },
  getBpm: () => live.bpm,
  getChannel: () => live.channel,
});

function freshSong(setId: string): WorkingSong {
  return { id: null, name: "Untitled song", setId, track: 1, bars: [newBar()], createdAt: null };
}

export function SongApp() {
  const midi = useMidi();
  const library = useLibrary();
  const songs = useSongs();
  const [song, setSong] = useState<WorkingSong | null>(null);
  const [bpm, setBpm] = useState(130);
  const [playing, setPlaying] = useState(false);
  const [currentBar, setCurrentBar] = useState<number | null>(null);
  const [confirmingWrite, setConfirmingWrite] = useState(false);
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);

  const channel = midi.detectedChannel ?? 2;
  const sets = library.sets;

  useEffect(() => {
    songStore.init();
  }, []);

  // Initialise the working song once the (async-loaded) sets are available —
  // synchronizing local editable state with the external library store.
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    if (!song && sets.length > 0) setSong(freshSong(sets[0].id));
  }, [song, sets]);

  // The picker lists only real sets, but resolve from snapshots too so a song
  // saved against an older source still plays.
  const selectedSet = song
    ? [...sets, ...library.snapshots].find((s) => s.id === song.setId) ?? null
    : null;

  useEffect(() => {
    if (!song) return;
    live.track = song.track;
    live.bars = song.bars;
    live.slots = selectedSet?.slots ?? [];
    live.bpm = bpm;
    live.channel = channel;
  }, [song, selectedSet, bpm, channel]);

  useEffect(() => () => engine.stop(), []);

  useEffect(() => {
    if (!playing) return;
    live.barIndex = 0;
    engine.start();
    let raf = 0;
    const frame = () => {
      const pass = engine.playingPass();
      setCurrentBar(pass === null || live.bars.length === 0 ? null : pass % live.bars.length);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      engine.stop();
      setCurrentBar(null);
    };
  }, [playing]);

  const patch = useCallback((change: Partial<WorkingSong>) => setSong((s) => (s ? { ...s, ...change } : s)), []);

  const setBar = (i: number, change: Partial<BarEntry>) =>
    patch({ bars: song!.bars.map((b, j) => (j === i ? { ...b, ...change } : b)) });

  const moveBar = (from: number, to: number) => {
    if (from === to) return;
    const bars = [...song!.bars];
    const [moved] = bars.splice(from, 1);
    bars.splice(to, 0, moved);
    patch({ bars });
  };

  const save = () => {
    if (!song) return;
    const toSave = {
      id: song.id ?? crypto.randomUUID(),
      name: song.name.trim() || "Untitled song",
      setId: song.setId,
      track: song.track,
      bars: song.bars,
      dsBar: 0,
      createdAt: song.createdAt ?? Date.now(),
    };
    songStore.saveSong(toSave);
    patch({ id: toSave.id, createdAt: toSave.createdAt });
  };

  const load = (id: string) => {
    const s = songs.songs.find((x) => x.id === id);
    if (s) {
      setPlaying(false);
      setSong({ id: s.id, name: s.name, setId: s.setId, track: s.track, bars: s.bars, createdAt: s.createdAt });
    }
  };

  if (sets.length === 0) {
    return <p className="song-empty">Create a set in the Library first — a song arranges the patterns in a set.</p>;
  }
  if (!song) return <p className="song-empty">Loading…</p>;

  const group = Math.floor((song.track - 1) / 2);
  const base = groupSlotBase(song.track);
  const hasNegativeTranspose = song.bars.some((b) => b.transpose < 0);
  const writeSong = () => {
    setConfirmingWrite(false);
    setPlaying(false);
    libraryStore.writeSongToDevice(song.setId, song.track - 1, songToTrackText({ ...song, id: song.id ?? "", createdAt: song.createdAt ?? 0, dsBar: 0 }), song.name || "Untitled song");
  };
  const filledInGroup = selectedSet
    ? Array.from({ length: SLOTS_PER_GROUP }, (_, i) => selectedSet.slots[base + i] !== null).filter(Boolean).length
    : 0;

  return (
    <div className="song-layout">
      <aside className="song-sidebar">
        <div className="sidebar-head">
          <h2>Songs</h2>
          <button className="small-action" onClick={() => setSong(freshSong(sets[0].id))}>
            New
          </button>
        </div>
        {songs.songs.length === 0 ? (
          <p className="sidebar-empty">No saved songs yet. Build one and press Save.</p>
        ) : (
          <ul className="song-sidebar-list">
            {songs.songs.map((s) => (
              <li key={s.id} className={`song-sidebar-row ${s.id === song.id ? "current" : ""}`}>
                <button className="song-sidebar-name" onClick={() => load(s.id)}>
                  <span className="song-sidebar-title">{s.name}</span>
                  <span className="song-sidebar-meta">
                    Track {s.track} · {s.bars.length} {s.bars.length === 1 ? "bar" : "bars"}
                  </span>
                </button>
                <button
                  className="icon-delete"
                  title="Delete song"
                  aria-label={`Delete ${s.name}`}
                  onClick={() => {
                    songStore.deleteSong(s.id);
                    if (s.id === song.id) setSong(freshSong(sets[0].id));
                  }}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
      </aside>

      <div className="song-main">
      <section className="song-head">
        <input
          className="pattern-name-input"
          value={song.name}
          onChange={(e) => patch({ name: e.target.value })}
          aria-label="Song name"
        />
        <button className="small-action" onClick={save}>
          {song.id ? "Save" : "Save song"}
        </button>
      </section>

      <div className="song-panel">
      <section className="song-source">
        <label className="gen-field">
          <span>Set</span>
          <select value={song.setId} onChange={(e) => patch({ setId: e.target.value })}>
            {sets.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label className="gen-field">
          <span>Track</span>
          <select value={song.track} onChange={(e) => patch({ track: Number(e.target.value) })}>
            {Array.from({ length: SONG_TRACK_COUNT }, (_, i) => i + 1).map((t) => (
              <option key={t} value={t}>
                Track {t} — group {GROUP_LABELS[Math.floor((t - 1) / 2)]}
              </option>
            ))}
          </select>
        </label>
        <span className="song-hint">
          Group {GROUP_LABELS[group]} · {filledInGroup}/24 patterns in this set
        </span>
      </section>

      <section className="song-transport">
        <button className={`run ${playing ? "lit" : ""}`} onClick={() => setPlaying((p) => !p)} aria-pressed={playing}>
          {playing ? "Stop" : "Play"}
        </button>
        <div className="display-block">
          <span className="display-label">Tempo</span>
          <div className="display-row">
            <button className="nudge" onClick={() => setBpm((b) => Math.max(40, b - 1))} aria-label="Tempo down">
              −
            </button>
            <output className="led-display seg7">{bpm.toFixed(1)}</output>
            <button className="nudge" onClick={() => setBpm((b) => Math.min(300, b + 1))} aria-label="Tempo up">
              +
            </button>
          </div>
        </div>
        {!midi.outputId && <span className="song-hint">Connect MIDI (top right) to hear playback.</span>}

        <span className="song-device">
          {!library.deviceName ? (
            <span className="song-hint">Connect the device folder (top right) to write this song.</span>
          ) : confirmingWrite ? (
            <span className="confirm-write">
              Writes this set's patterns + track {song.track} to the device (backup taken first)
              {hasNegativeTranspose ? " — note: negative transpose is unverified on hardware, check it after" : ""}.
              <button className="small-action danger" disabled={!!library.busy} onClick={writeSong}>
                Write now
              </button>
              <button className="small-action" onClick={() => setConfirmingWrite(false)}>
                Cancel
              </button>
            </span>
          ) : (
            <button
              className="small-action"
              disabled={!!library.busy || !selectedSet}
              onClick={() => setConfirmingWrite(true)}
            >
              Write to device…
            </button>
          )}
        </span>
      </section>
      </div>

      {library.busy && <p className="busy">{library.busy}</p>}
      {library.notice && <p className="notice">{library.notice}</p>}
      {library.error && <p className="error">{library.error}</p>}
      {library.writeRitual && <WriteRitual ritual={library.writeRitual} />}

      <section className="bar-list">
        <div className="bar-list-head">
          <h2>Bars</h2>
          <button className="small-action" onClick={() => patch({ bars: [...song.bars, newBar()] })}>
            Add bar
          </button>
          <span className="song-hint">drag ⠿ to reorder · each bar plays once · −/+ transposes it in semitones</span>
        </div>
        <ol className="bars">
          {song.bars.map((bar, i) => {
            const slotFilled = selectedSet?.slots[base + bar.pattern] != null;
            return (
              <li
                key={i}
                className={`bar-row ${i === currentBar ? "playing" : ""} ${dragFrom === i ? "dragging" : ""} ${
                  dragOver === i && dragFrom !== null && dragFrom !== i ? "drag-over" : ""
                }`}
                draggable
                onDragStart={(e) => {
                  setDragFrom(i);
                  e.dataTransfer.effectAllowed = "move";
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                  if (dragOver !== i) setDragOver(i);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragFrom !== null) moveBar(dragFrom, i);
                  setDragFrom(null);
                  setDragOver(null);
                }}
                onDragEnd={() => {
                  setDragFrom(null);
                  setDragOver(null);
                }}
              >
                <span className="bar-grip" aria-hidden title="Drag to reorder">
                  ⠿
                </span>
                <span className="bar-num">{i + 1}</span>
                <select
                  className={slotFilled ? "" : "empty-slot"}
                  value={bar.pattern}
                  onChange={(e) => setBar(i, { pattern: Number(e.target.value) })}
                  aria-label={`Bar ${i + 1} pattern`}
                >
                  {Array.from({ length: SLOTS_PER_GROUP }, (_, idx) => (
                    <option key={idx} value={idx}>
                      {inGroupLabel(idx)}
                      {selectedSet?.slots[base + idx] == null ? " (empty)" : ""}
                    </option>
                  ))}
                </select>
                <span className="bar-transpose">
                  <button className="nudge" onClick={() => setBar(i, { transpose: bar.transpose - 1 })} aria-label="Transpose down">
                    −
                  </button>
                  <span className="transpose-val">{bar.transpose > 0 ? `+${bar.transpose}` : bar.transpose}</span>
                  <button className="nudge" onClick={() => setBar(i, { transpose: bar.transpose + 1 })} aria-label="Transpose up">
                    +
                  </button>
                </span>
                <button
                  className="small-action danger"
                  onClick={() => patch({ bars: song.bars.filter((_, j) => j !== i) })}
                  disabled={song.bars.length === 1}
                >
                  ×
                </button>
              </li>
            );
          })}
        </ol>
      </section>

      {songs.error && <p className="error">{songs.error}</p>}
      </div>
    </div>
  );
}
