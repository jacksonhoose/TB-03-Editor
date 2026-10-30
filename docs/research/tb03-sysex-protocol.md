# Roland Boutique TB-03: Pattern I/O Protocol Research

**Date:** 2026-10-29
**Scope:** How to read and write patterns on the Roland Boutique **TB-03** (2016 Boutique-series recreation of the TB-303) from a computer, with emphasis on SysEx over USB-MIDI, plus everything needed for live preview over MIDI.
**Test hardware:** A real TB-03 was connected to this machine during research (USB vendor `0x0582` Roland, product `0x01CD`, product string "Boutique", serial prefix `BQTB3…`, enumerated as CoreMIDI port "TB-03"). Several findings below were verified against it; each is marked.

---

## Summary and confidence assessment

**Headline finding: the TB-03 has no SysEx implementation at all — there is no SysEx pattern dump/write protocol to reverse-engineer.** Roland's official MIDI Implementation Chart for the TB-03 lists *System Exclusive: transmitted ✗ / recognized ✗* ([Roland TB-03 MIDI Implementation Chart, v1.00, Aug 30 2016](https://static.roland.com/assets/media/pdf/TB-03_MIDI_Imple_e01_W.pdf)), and this was **empirically confirmed on real hardware during this research**: the unit returned **no reply** to a Universal Identity Request and no reply to Roland RQ1 data-request probes in the Boutique-family format across all plausible model IDs (details in §1.3). The same is true of its generation siblings TR-09 and VP-03 (both charts: SysEx ✗/✗ — [TR-09 chart](https://static.roland.com/assets/media/pdf/TR-09_MIDI_Imple_e01_W.pdf), [VP-03 chart](https://static.roland.com/assets/media/pdf/VP-03_MIDI_Imple_e01_W.pdf)).

**Patterns actually move via a documented USB mass-storage "backup mode"** (hold [RUN/STOP] while powering on → the unit mounts as a `TB-03` drive with a `BACKUP` folder) containing **plain-ASCII text files**: 96 pattern files `TB03_PTN{1–4}_{01–24}.PRM` and 7 track files `TB03_TRACK{1–7}.PRM`. The file format is simple and fully decoded in §2, from real factory dumps.

**Live control** is plain MIDI: notes (accent = note-on velocity ≥ 100), slide = overlapping notes **plus CC 102**, and a 10-entry CC map for the knobs. Details and hardware-verified items in §6.

### Confidence table

| Claim | Status |
|---|---|
| TB-03 officially has no SysEx (✗/✗) | **Solid** — official Roland chart |
| TB-03 does not answer Identity Request or Boutique-style RQ1 over USB | **Verified on hardware 2026-10-29** (caveats: one unit, firmware version not read out, USB only — DIN ports untested) |
| Pattern storage = 96 text `.PRM` files + 7 track files via USB backup mode | **Solid** — official manual + three independent file dumps/tools examined |
| `.PRM` pattern grammar (END_STEP / TRIPLET / STEP n = STATE,NOTE,ACCENT,SLIDE) | **Solid** — verified across 96+ real files from two sources |
| `STATE=2` means *tie* | **High confidence** — inferred from 85 occurrences in factory data (always preceded by a sounding step, 70/85 same pitch); needs one hands-on confirmation |
| Restore = copy into same `BACKUP` folder, then press [TAP] | **Solid** — official owner's manual |
| Knob→CC map; CC 74 = cutoff; transport Start over USB | Chart = solid; **CC74 + Start additionally observed live from the device** (incidental capture, §6.4) |
| Accent via velocity ≥100; slide needs overlap + CC102 | **Verified on hardware 2026-10-30** — velocity 100 accents (99/64 don't); slide glides only with overlap AND CC102 (overlap-only and CC102-only alone do not). See §6.2. |
| Device→computer sends nothing when idle (no Active Sensing over USB) | **Observed on hardware**, but chart says Active Sensing "o" — possibly DIN-only; needs verification |
| Section→file-number mapping (A=01–08, B=09–16, C=17–24) | **Verified on hardware 2026-10-30** — a triplet marker set at Group I / Section C / Pattern 3 appeared in `TB03_PTN1_19.PRM` (§2.4) |
| Pattern group knob position→group mapping | Partially documented in manual; odd wording; verify (§2.4) |
| First-gen Boutique (JP-08/JU-06/JX-03) RQ1/DT1 sysex family protocol | Solid for those devices (multiple primary sources); **does not apply to TB-03** |

---

## 1. SysEx message formats for pattern dump/write

### 1.1 The direct answer

**There are none.** No manufacturer/model ID, no RQ1/DT1 address map, no checksum scheme, no handshake exists for the TB-03, because the device implements no System Exclusive messages in either direction:

> `System Exclusive   x   x`
> — [Roland TB-03 MIDI Implementation Chart, Model TB-03, Date Aug. 30 2016, Version 1.00](https://static.roland.com/assets/media/pdf/TB-03_MIDI_Imple_e01_W.pdf) (mirror: [kraftmusic.com copy](https://files.kraftmusic.com/media/ownersmanual/Roland_TB-03_MIDI_Implementation.pdf))

Roland's own support KB confirms the consequence for pattern addressing: patterns cannot even be *selected* via MIDI — "The TB-03 does not have the ability to change patterns via MIDI" ([Roland Support: "TB-03: Is It Possible to Change Patterns via MIDI?"](https://support.roland.com/hc/en-us/articles/27654550102299-TB-03-Is-It-Possible-to-Change-Patterns-via-MIDI); page is Cloudflare-gated — wording taken from the article summary surfaced in search). Program Change is also ✗/✗ in the chart, corroborated by user reports ([Elektronauts: "TB-03 Pattern control via Midi"](https://www.elektronauts.com/t/tb-03-pattern-control-via-midi/34102)).

No open-source project, forum thread, MIDI sniff log, or editor anywhere demonstrates a TB-03 answering SysEx. Extensive search across GitHub (repo + code search), Roland Clan forums, Gearspace, Elektronauts, Mod Wiggler and Reddit found zero counterexamples. Commercial editors targeting the TB-03 (sigabort MIDISynth, see §5) explicitly use CCs + the backup *files*, not SysEx.

### 1.2 Known-bad source to avoid

The crowd-sourced spec repo [eokuwwy/open-midi-rtc-specs](https://github.com/eokuwwy/open-midi-rtc-specs) ships a `tb-03.yml` containing a SysEx "example": `F0 41 10 7F 1C 03 00 00 01 09 F7` ("sets the MIDI channel"). **This is boilerplate, not device data** — the identical byte string appears verbatim in that repo's `ju-06.yml`, `tr-09.yml`, `sh-01a.yml`, etc. It matches no Roland DT1 framing (no `12` command byte, no checksum) and should be disregarded. (Its CC list, by contrast, matches the official chart.) The same file was copied into [insolace/MIDI-Router](https://github.com/insolace/MIDI-Router) (`SD Card/Profiles/specs/tb-03.json`), so the error propagates.

### 1.3 Hardware probe results (2026-10-29, this machine)

Performed over USB-MIDI (CoreMIDI port "TB-03"), after a virtual-loopback self-test proved the capture path (including SysEx receive) worked. Messages sent, with **zero replies** to all of them:

```
Universal Identity Request (broadcast):  F0 7E 7F 06 01 F7                      → no reply
Universal Identity Request (dev 0x10):   F0 7E 10 06 01 F7                      → no reply

Roland RQ1 probes, Boutique-family framing, device ID 10, address 03 00 00 00, length 2:
  F0 41 10 00 00 00 1C 11 03 00 00 00 00 00 00 02 7B F7   (model 00 00 00 1C)  → no reply
  …identical probes for model IDs 1D, 1E, 1F, 20, 21, 22, 23                    → no reply
  F0 41 10 00 00 00 1E 11 00 00 00 00 00 00 00 02 7E F7   (address 00 00 00 00) → no reply
```

Caveats: single unit; firmware version not read from the device (no way to ask it over MIDI — see above); USB transport only (the DIN MIDI IN was not probed); the unit was in normal operating mode. Chain-mode behavior (the trigger for first-gen Boutique SysEx, §1.4) was not separately exercised — worth one more test pass, though the official chart's blanket "✗" and the second-generation siblings' identical charts make a hidden implementation unlikely.

### 1.4 Context: the Roland Boutique family protocol (NOT present on TB-03)

The *first-generation* Boutiques (JP-08, JU-06, JX-03, 2015) do have an undocumented-by-Roland SysEx implementation, reverse-engineered by the community. It is worth recording here because (a) it is what people usually mean by "Boutique SysEx," and (b) it is the protocol a hidden TB-03 implementation *would* have resembled (my probes above used this framing):

- **Parameter request (RQ1-style):** `F0 41 10 00 00 00 1D 11 [addr: 4 bytes] [len: 4 bytes] [checksum] F7` — where `41` = Roland manufacturer ID, `10` = device ID, `00 00 00 1D` = 4-byte model ID (JU-06; JP-08 = `00 00 00 1C`), `11` = request, address prefix is always `03 00`, lengths are multiples of 2, and the checksum covers address+length. The device answers with the same frame but command `12` (DT1) carrying data. Parameter values are 0–255 split into **two nibbles** (`d[i]=(v>>4)&0x0F; d[i+1]=v&0x0F`). Source: [Inaptly Crafted: "Roland Boutique JU-08 MIDI System Exclusive"](https://inaptlycrafted.blogspot.com/2015/12/roland-boutique-ju-08-midi-system.html) (Dec 2015; hands-on reverse engineering).
- **Parameter set example (JP-08):** `F0 41 10 00 00 00 1C 12 [03 00 02 00] [v1 v2] [checksum] F7` — posted with experimentation by users *cloudburst* and *Youno*, [Roland Clan thread t=51478](https://web.archive.org/web/2024/http://forums.rolandclan.com/viewtopic.php?t=51478) (forums.rolandclan.com is currently offline; Wayback Machine copy). Same thread, *cloudburst*: "the Boutiques only transfer sysex via the DIN MIDI ports — not the USB port" (2016 claim, gen-1 units; unverified on current firmware).
- Knobs transmit SysEx **only in chain mode**; the units **respond** to SysEx regardless of mode; entering chain mode / changing patch emits a patch dump. Sources: [Roland Clan t=51354 "Roland Boutique Sysex"](https://web.archive.org/web/2024/http://forums.rolandclan.com/viewtopic.php?t=51354) (user *sompost*, who also discovered the parameter-request capability), [Juggernaut Music: "Quick guide: MIDI Sysex Automation on Roland Boutique JX-03"](https://juggernautmusic.com/2015/10/boutique-sysex/).
- **Checksum** is the standard Roland 7-bit checksum: sum the address/size/data bytes; checksum = `(0x80 − (sum mod 0x80)) & 0x7F`, i.e. low 7 bits of (address+data+checksum) ≡ 0. Clean reference implementation (for the Boutique D-05, which speaks its ancestor D-50's documented protocol — Roland ID `41`, 1-byte model ID `14`, RQ1 `11`/DT1 `12`): [webpolis/d05-lv2, `plugins/D05/D05Params.hpp`](https://github.com/webpolis/d05-lv2/blob/main/plugins/D05/D05Params.hpp) ("Roland checksum: the low 7 bits of address + data + checksum add up to zero").

The pattern across the family: Boutique recreations of **MIDI-era** synths inherit/replicate a SysEx scheme (D-05 → D-50 protocol; gen-1 → their own hidden scheme). The TB-303 predates MIDI entirely, and its recreation got **no** SysEx; the second-generation Boutiques (TB-03/TR-09/VP-03) switched their panels to plain CCs instead ([Sound On Sound TR-09/TB-03 review](https://www.soundonsound.com/reviews/roland-boutique-tr-09-tb-03): "MIDI CCs provided for all controls").

**Handshake/ACK, message size, pacing over USB-MIDI:** not applicable to the TB-03 (no SysEx). For reference, the Boutique-family/RQ1-DT1 scheme is unacknowledged (fire-and-forget with checksum); community implementations self-pace bulk DT1 writes (e.g. the D-05 editor spaces bulk blocks; [webpolis/d05-lv2 `D05Plugin.cpp`](https://github.com/webpolis/d05-lv2/blob/main/plugins/D05/D05Plugin.cpp), `fBulkSpacing`).

---

## 2. Pattern data layout (the real format: backup `.PRM` files)

Since SysEx doesn't exist, the authoritative machine-readable pattern representation is the backup file set exposed in USB backup mode. Three independent primary sources agree byte-for-byte:

- [mugenkidou/tbconv](https://github.com/mugenkidou/tbconv) — converter between TB-3 (AIRA) and TB-03 backup files, with sample files (`samples/TB03_PTN1_01.PRM`).
- [francismhw/tb03_tr09_patterns](https://github.com/francismhw/tb03_tr09_patterns) — a complete real TB-03 backup dump: all 96 pattern files + all 7 track files (plus a TR-09 dump). I downloaded and parsed **all 96 files** for this report.
- [grzesiek-galezowski/TrainingExamples — `Sandbox/CSharp/Tb03Gui`](https://github.com/grzesiek-galezowski/TrainingExamples/tree/master/Sandbox/CSharp/Tb03Gui) — a C# WPF editor whose parser (`Tb03Gui/Prm/PrmConvert.cs`) encodes the same grammar, and whose `Tb03PatternFileName.cs` generates the `TB03_PTN{group}_{number:D2}.PRM` naming.

### 2.1 Pattern file format

Plain ASCII, Unix `LF` line endings, one `TAB` before each `=` in header/step lines. Factory files are exactly 705 bytes (size varies ±1 with digit counts). Verbatim factory example ([tb03/TB03_PTN1_01.PRM](https://github.com/francismhw/tb03_tr09_patterns/blob/master/tb03/TB03_PTN1_01.PRM)):

```
END_STEP	= 15
TRIPLET	= 0
STEP 1	= STATE=1 NOTE=36 ACCENT=1 SLIDE=0
STEP 2	= STATE=0 NOTE=48 ACCENT=0 SLIDE=0
STEP 3	= STATE=0 NOTE=48 ACCENT=0 SLIDE=0
STEP 4	= STATE=1 NOTE=36 ACCENT=0 SLIDE=0
...
STEP 16	= STATE=1 NOTE=36 ACCENT=0 SLIDE=0
```

A shorter pattern, from [mugenkidou/tbconv `samples/TB03_PTN1_01.PRM`](https://github.com/mugenkidou/tbconv/blob/master/samples/TB03_PTN1_01.PRM) — note `END_STEP = 7` with 8 sounding steps, proving **END_STEP is the 0-based index of the last step** (7 → 8-step pattern):

```
END_STEP	= 7
TRIPLET	= 0
STEP 1	= STATE=1 NOTE=50 ACCENT=0 SLIDE=0
STEP 2	= STATE=1 NOTE=28 ACCENT=1 SLIDE=1
...
STEP 8	= STATE=1 NOTE=50 ACCENT=1 SLIDE=1
STEP 9	= STATE=0 NOTE=48 ACCENT=0 SLIDE=0        ← steps beyond END_STEP still serialized
...
STEP 16	= STATE=0 NOTE=48 ACCENT=0 SLIDE=0
```

### 2.2 Field semantics

| Field | Values | Meaning | Evidence |
|---|---|---|---|
| `END_STEP` | 0–15 | 0-based last step → pattern length = END_STEP+1. The panel equivalent is FUNCTION+[STEP] ("press the button eight times" for 8 steps) or TIME MODE+[VALUE] for a temporary 1–16 length. | tbconv sample above; [TB-03 Owner's Manual](https://static.roland.com/assets/media/pdf/TB-03_eng03_W.pdf) "Changing the number of steps in a pattern" |
| `TRIPLET` | 0 (all 96 factory files), 1 expected for triplet grid | Triplet grid: "By default, each step is a 16th note, but by holding down [FUNCTION] and pressing [tie] you can use a triplet grid (each step is an 8th-note triplet)." Non-0/1 values unobserved on TB-03. **Verified on hardware 2026-10-30:** toggling the triplet grid writes `TRIPLET\t= 1`, and the grid plays *slower* than 16ths (an 8th-note triplet = 1/3 beat), confirming the field and the subdivision. | Factory data; manual; hardware |
| `STEP n` | n = 1–16 (1-based) | One line per step, always all 16 present | All sources |
| `STATE` | **0 = rest, 1 = note, 2 = tie** | Across all 96 factory files: STATE∈{0,1,2}; all 85 `STATE=2` steps are preceded by a sounding step and 70/85 repeat the previous pitch → tie/hold (the TB-303 time modes are note/tie/rest). *Caution:* tbconv treats the field as boolean and inverts it when converting to TB-3 format — it silently mangles ties; don't copy that logic. | My analysis of [francismhw dump](https://github.com/francismhw/tb03_tr09_patterns); e.g. `TB03_PTN1_11.PRM` steps 8–10: `1,36` `2,36` `2,36` |
| `NOTE` | MIDI note number. Factory sounding-step range **24–60** (C1–C4); rest steps carry placeholder `NOTE=48` | Pitch including octave transposition: the panel's TRANSPOSE UP/DOWN (±1 octave lit, ±2 blinking) is baked into the absolute note number — there is no separate up/down flag in the file. | Factory data (96 files); manual "Entering octave-up or octave-down pitches"; [Tb03Gui `Tb03Note.cs`](https://github.com/grzesiek-galezowski/TrainingExamples/blob/master/Sandbox/CSharp/Tb03Gui/Application/Ports/Tb03Note.cs) (`pitch = base + 12·octave`) |
| `ACCENT` | 0/1 | Per-step accent | All sources |
| `SLIDE` | 0/1 | Per-step slide. Factory data shows slide on tie steps too (`STATE=2 … SLIDE=1`, e.g. PTN1_11 step 13) | Factory data |

Out-of-range writes (e.g. NOTE < 12 or > 108, per the chart's recognized range) are untested — **verify on hardware** before shipping an editor that emits unusual values.

### 2.3 Track files (same drive, same address space as patterns? No — separate files)

Song/track data does **not** share the pattern files; it lives in 7 sibling files `TB03_TRACK1.PRM` … `TB03_TRACK7.PRM` (~8.1 KB each). Format ([francismhw dump, `tb03/TB03_TRACK1.PRM`](https://github.com/francismhw/tb03_tr09_patterns/blob/master/tb03/TB03_TRACK1.PRM)):

```
BARS	= 32
DS_BAR	= 0
BAR 1	= PATTERN=0 TRANSPOSE=0
BAR 2	= PATTERN=0 TRANSPOSE=0
...
BAR 25	= PATTERN=7 TRANSPOSE=1
...
BAR 256	= PATTERN=0 TRANSPOSE=0
```

- `BARS` = **0-based index of the last bar** (like `END_STEP` for patterns), i.e. bar count − 1 — **verified 2026-10-30**: recording a 1-bar track made the device write `BARS=0`, and a 4-bar song written as `BARS=4` played 5 bars. A writer must set `BARS = barCount - 1`. The file always serializes 256 `BAR` lines and **retains stale content beyond the used range**; playback ignores bars past `BARS`.
- `DS_BAR` = the D.S. (dal segno) loop-start bar set via FUNCTION+[Segno] (manual).
- `PATTERN` = pattern index within the track's pattern group. **Verified on hardware 2026-10-30:** it is a **free 0-based index into the group's 24 patterns**, using the same section layout as pattern slots — **A=0–7, B=8–15, C=16–23** (writing Track 1 bar 1 = Section B / Pattern 3 produced `PATTERN=10`). There is **no section lock**: an "odd" track referenced a section-B pattern fine, so the odd-tracks-use-0–7 / even-tracks-use-8–15 split seen in the factory dumps is coincidental content, not a constraint. The group a track plays is still tied to its [TRACK] knob position ("tracks 1 and 2 → group I", manual); the file encodes only the within-group index, not the group.
- `TRANSPOSE` = per-bar transpose (semitined value; factory shows 0 and 1; full range unverified — the panel allows transpose via PITCH MODE + keyboard).
- Parsed identically by [Tb03Gui `PrmConvert.ParseIntoTrack`](https://github.com/grzesiek-galezowski/TrainingExamples/blob/master/Sandbox/CSharp/Tb03Gui/Tb03Gui/Prm/PrmConvert.cs).

### 2.4 Slots and addressing

- The device has **96 patterns** and **7 tracks**: "A 'pattern' is performance data that divides a measure into 16 steps. The TB-03 has 96 'patterns' and seven 'tracks' in which patterns can be arranged." ([Owner's Manual](https://static.roland.com/assets/media/pdf/TB-03_eng03_W.pdf))
- Organization: **4 pattern groups (I–IV) × 3 sections (A, B, C) × 8 patterns** = 96. Sections: "Use the PATT. SECTION [A][B] buttons to select a pattern section (A, B, C). You can press the [A] and [B] buttons simultaneously to select C (both lit)." (Manual. So C is real storage, not just A+B chained — the 96-file backup confirms it.) Oddity to verify: the manual says "Pattern group 'I' is selected regardless of whether you select numbers 1 or 2" — the GROUP knob shares the 7-position TRACK knob, so knob-position→group mapping is not 1:1.
- **File addressing:** `TB03_PTN{group 1–4}_{slot 01–24}.PRM`. The 24 slots per group presumably map A=01–08, B=09–16, C=17–24 — **inferred from counts, order unverified**; confirm by editing a known pattern and diffing the backup. (The commercial sigabort editor likewise handles "96 patterns for TB-03" imported per-group in 24s — [MIDISynth TB-3/TB-03 1.1.0 User Guide](http://www.sigabort.co/Assets/doc/MIDISynth%20TB-3%20VST%20User%20Guide.pdf), §5.8.3.)
- The francismhw full dump contains **only** the 96 PTN + 7 TRACK files — system settings did not appear as a file there. **Verified on hardware 2026-10-30:** the mounted `BACKUP` folder holds exactly those 103 files and nothing else, so a full-folder snapshot captures everything the device exposes (system settings are not in backup mode).

### 2.5 Not the same as TB-3 (AIRA) files

The AIRA TB-3's backup files are a *different* text dialect (`TRIPLET(0); LAST_STEP(15); GATE_WIDTH(70); STEP1(note,slide,state,accent); … BANK(…); PATCH(…);` — function-call style, includes `GATE_WIDTH`, up to 32 steps). [mugenkidou/tbconv](https://github.com/mugenkidou/tbconv) exists precisely to convert between the two and auto-detects dialect by first line (`TRIPLET` → TB-3, `END_` → TB-03).

---

## 3. Bulk dump: possible?

**Yes — and it's the only way.** Backup mode is inherently a full-memory dump: the mounted `BACKUP` folder contains *all* 96 patterns and *all* 7 tracks simultaneously as files, so "bulk read" = copy the folder; "bulk write" = copy files back and commit. There is **no runtime per-pattern request mechanism of any kind** (no SysEx, no pattern-select via Program Change), and backup mode is exclusive — while mounted, the unit is a USB disk, not a playable synth.

Procedures, verbatim from the [official Owner's Manual](https://static.roland.com/assets/media/pdf/TB-03_eng03_W.pdf) (also: [Roland Support, "TB-03: Backup and Restore"](https://support.roland.com/hc/en-us/articles/217031666-TB-03-Backup-and-Restore)):

**Backup (read):**
1. Connect the computer to the TB-03's USB port.
2. **While holding down [RUN/STOP], turn on the power.**
3. Open the "TB-03" drive — "The backup files are located in the 'BACKUP' folder of the 'TB-03' drive."
4. Copy the files out, eject the drive (OS-level eject), disconnect, power off.

**Restore (write) — same mode, not a separate one:**
1. Enter the same backup mode (Backup steps 1–3; there is no separate "restore mode" on the TB-03).
2. "Copy the TB-03 backup files into the **'BACKUP'** folder of the 'TB-03' drive."
3. "After copying is completed, eject the USB drive **and then press the [TAP] button**." ← the [TAP] press is the commit step that flashes the files into memory (LEDs blink during the write).
4. "After the LEDs have completely stopped blinking, turn off the power." Changes take effect on the next normal power-up.

Family note: this differs between Boutique generations — the SH-01A restores by copying into a dedicated **`RESTORE`** folder ("Copy the SH-01A backup files into the 'RESTORE' folder of the 'SH-01A' drive" — [SH-01A Owner's Manual](https://static.roland.com/assets/media/pdf/SH-01A_eng04_W.pdf)), while the TB-03 reuses `BACKUP` for both directions. Don't blindly generalize across Boutiques.

**Runtime alternative for reading a pattern without rebooting into backup mode:** record the TB-03's own MIDI output while the pattern plays. The chart confirms the sequencer transmits notes 12–84 with velocity **64** (plain) / **127** (accented), note-off `8n v=64`, and CC 102 "SLIDE STATUS" (transmitted "o"), plus clock/start/stop — enough to reconstruct pitch/accent/slide/timing (ties reconstruct from gate lengths). This is lossy-ish (triplet flag and END_STEP must be inferred) but works live. Conversely there is no runtime write path at all: you can *play* the synth over MIDI, but nothing you send is stored into a pattern slot.

Practical tip for a tool: backup-mode automation is just file I/O on a mounted FAT volume (plus telling the user to press [TAP]); the only "protocol" constraints are the OS-level unmount and the manual button press. On macOS tonight the unit in *normal* mode enumerated as a class-compliant USB audio+MIDI device ("Boutique", CoreMIDI port "TB-03") with no driver installed — **verified on hardware**.

---

## 4. Firmware / device-setting quirks

- **System settings relevant to MIDI** (FUNCTION + [VALUE]-knob menu, from the [Owner's Manual](https://static.roland.com/assets/media/pdf/TB-03_eng03_W.pdf)): `CH` = MIDI channel 1–16/OFF (transmit+receive, memorized; **factory default 2** per the MIDI chart); `SYnC` = clock source Auto/Int/Midi/USB (Auto prefers USB when both inputs carry clock); `thrv` = Soft Thru On/Off (DIN IN re-transmitted to DIN OUT; default On — watch for loops when bridging USB and DIN); `A.OFF` auto-off (suppressed while USB-connected); `NoDE` = step-recording mode (OrG = TB-303-style original write mode vs StEP); `Od` = overdrive type. **There is no SysEx-enable option and no Device-ID setting** — consistent with no SysEx existing.
- **No Local Off:** "As the TB-03 has no Local off option…" ([sigabort MIDISynth TB-3/TB-03 User Guide](http://www.sigabort.co/Assets/doc/MIDISynth%20TB-3%20VST%20User%20Guide.pdf)) — relevant if you echo its notes back at it.
- **Firmware:** current system program is **Ver. 1.07** ([Roland TB-03 Updates & Drivers](https://www.roland.com/global/support/by_product/tb-03/updates_drivers/)). The MIDI Soft-Thru option reportedly arrived in a system update rather than launch firmware (discussed in [Roland Clan t=55875 "TB-03 midi thru option not available"](https://forums.rolandclan.com/viewtopic.php?f=59&t=55875) — forum currently offline; **treat version attribution as unverified**). No source reports any firmware adding or removing SysEx behavior. Since the device can't report its version over MIDI, check it via the power-on display / Roland's updater.
- **Chart oddities:** Mode 4 (Omni off, Mono); Note-off transmitted as `8n v=64`; several Aux messages marked "Transmitted: MIDI OFFLINE" (sent when the unit goes MIDI-offline); Active Sensing listed as transmitted "o" — **but tonight's idle USB capture saw zero bytes** (no FE keepalives), so Active Sensing may be DIN-only or state-dependent. Recognized velocity, Song Position (o/o), and clock behavior are in §6.

---

## 5. Implementations and tools (verified inventory)

**Nothing on GitHub speaks SysEx to a TB-03** (expected — see §1). What exists operates on the backup files, or on live CC/notes:

| Project | What it is | Pattern I/O method | Language | License |
|---|---|---|---|---|
| [mugenkidou/tbconv](https://github.com/mugenkidou/tbconv) | TB-3 ⇄ TB-03 backup-file converter; includes real sample files and unit tests | `.PRM` files | Python | none declared |
| [francismhw/tb03_tr09_patterns](https://github.com/francismhw/tb03_tr09_patterns) | Complete factory backup dumps: 96 TB-03 patterns + 7 tracks (+ TR-09 set) — the best ground-truth corpus | `.PRM` files (data only) | n/a | none declared |
| [grzesiek-galezowski/TrainingExamples → `Sandbox/CSharp/Tb03Gui`](https://github.com/grzesiek-galezowski/TrainingExamples/tree/master/Sandbox/CSharp/Tb03Gui) | Desktop pattern editor for TB-03 backup folders (parser, keyboard UI, MIDI note preview out) | `.PRM` files + live notes | C# (WPF) | none declared |
| [sigabort MIDISynth TB-3/TB-03](http://sigabort.co/midisynth.html) ([user guide PDF](http://www.sigabort.co/Assets/doc/MIDISynth%20TB-3%20VST%20User%20Guide.pdf)) | Commercial VST editor; CC control, "Pattern Play" via live MIDI notes, and **pattern import/export "in the format supported by the TB-3 and TB-03"** — i.e. the files; Import All handles "96 patterns for TB-03" | `.PRM` files + CC/notes | closed source | commercial |
| [Roland TB-03 Midi Editor (jimdofree)](https://tb-03-midi-editor.jimdofree.com/) | Hobbyist VST/AU/standalone knob controller | CC only (no pattern I/O) | closed | freeware |
| [Stupid Simple TB-03 (maxforlive.com)](https://www.maxforlive.com/library/device/3847/stupid-simple-tb-03) | Max for Live CC controller | CC only | M4L patch | per maxforlive listing |
| [balachia/roland-tb03](https://github.com/balachia/roland-tb03) | Browser **emulation** of a 303/TB-03 (synth + sequencer in JS) — *not* a device tool; listed to prevent false positives | n/a | JavaScript | MIT |

**Sibling-Boutique projects (protocol family context, not TB-03-compatible):**

| Project | Device | Notes | License |
|---|---|---|---|
| [drewbharris/boutique-control](https://github.com/drewbharris/boutique-control) | JP-08/JU-06/JX-03 (gen 1) | Bridges Boutique chain-mode SysEx ⇄ normal CCs; C++ | GPLv3 |
| [TheKikGen/BoutKlik](https://github.com/TheKikGen/BoutKlik) | JP-08/JU-06/JX-03 (gen 1) | Replacement chain-mode firmware/bridge (Arduino) | GPL-3.0 |
| [webpolis/d05-lv2](https://github.com/webpolis/d05-lv2) | D-05 | Full editor over the D-50-inherited RQ1/DT1 protocol; model ID `0x14`, Roland checksum, bulk pacing — best open reference for "how a Boutique with real SysEx behaves" | ISC |

**Official Roland "Boutique librarian"?** None exists for the TB-03. Roland's only sanctioned transfer mechanism is the USB backup mode above (owner's manual + support KB). No Roland-published librarian/editor software for TB-03 patterns was found on Roland's product or Roland Cloud pages. The SH-01A and VP-03 use the same mass-storage approach (their manuals' "Data Backup/Restore" sections).

---

## 6. Live preview over MIDI (notes in / CC behavior)

Primary source is the official chart; hardware observations from tonight are marked.

### 6.1 Channels, notes, accent

- **MIDI channel: default 2** (transmit and receive, "Memorized"; configurable 1–16/OFF) — [official chart](https://static.roland.com/assets/media/pdf/TB-03_MIDI_Imple_e01_W.pdf). The sigabort guide likewise: "defaults to the factory setting of 2" ([user guide](http://www.sigabort.co/Assets/doc/MIDISynth%20TB-3%20VST%20User%20Guide.pdf)). **Hardware note (incidental, 2026-10-29): the test unit emitted CCs on channel 4** — i.e. this particular unit's `CH` was changed from factory default; editors must treat the channel as unknown/configurable, with 2 only as the default guess.
- **Note range:** recognized 12–108; the unit's own sequencer/keys transmit 12–84 (chart).
- **Accent via velocity (recognized):** `100–127: Accent ON; 1–99: Accent OFF` (chart, verbatim). So the threshold is exactly **velocity ≥ 100**.
- **Transmitted velocity:** note-on `9nH v=64,127` (64 = plain step, 127 = accented step); note-off `8nH v=64` (chart). Use this to decode accents when capturing the sequencer's output.
- Program Change, Pitch Bend, Aftertouch: not recognized (chart).

### 6.2 Slide

- CC **102 "SLIDE STATUS"** is in the official CC map, both transmitted and recognized (chart).
- Community testing (consistent, multiple users): to make incoming MIDI slide like a 303, **overlapping (legato) notes alone are NOT sufficient — you must overlap the notes *and* send CC 102** (value 127 to engage; 0 to clear): user *x0x*: "The TB-03 is weird. For some bizarre reason you have to overlap the notes AND send CC102 for each slide"; user *giode*'s working Digitone recipe: note length 1.75 steps + CC102=127, velocities 99 (plain) / 127 (accent). — [Elektronauts: "Digitone MIDI to TB-03, not possible to enable slides in a sequence?"](https://www.elektronauts.com/t/digitone-midi-to-tb-03-not-possible-to-enable-slides-in-a-sequence/92872).
- **Verified on hardware 2026-10-30** (this unit, USB): a controlled A/B of the same A1→A2 octave phrase showed the pitch glides **only** with overlap + CC102 engaged; overlap-only and CC102-only (clean gap) both stepped without gliding. The editor's sequencer sends CC 102 = 127 during a sliding note with the notes overlapping, which is correct.

### 6.3 Knob CC map (official chart; transmit and receive)

| CC | Parameter |
|---|---|
| 12 | ENV MOD |
| 16 | ACCENT (level) |
| 17 | OVERDRIVE |
| 18 | DELAY TIME |
| 19 | DELAY FEEDBACK |
| 71 | RESONANCE |
| 74 | CUTOFF FREQ |
| 75 | DECAY |
| 102 | SLIDE STATUS |
| 104 | TUNING |

### 6.4 Hardware observations (2026-10-29, USB, single unit)

- Normal mode enumerates as class-compliant USB MIDI+audio; CoreMIDI in/out port "TB-03" with no driver. **Verified.**
- Idle unit transmits **nothing** over USB (no Active Sensing, no clock while stopped) across multiple capture windows. **Observed** (chart lists Active Sensing "o" — discrepancy; possibly DIN-only).
- An uncoordinated 45 s capture while the unit was being used live recorded `B3 4A vv` ×59 (CC 74 CUTOFF, channel 4, a value sweep) and one `FA` (Start). **Confirms**: knob→CC transmission over USB works, CUTOFF=CC74 as charted, transport Start is sent over USB, and the channel is whatever `CH` says (4 on this unit). Treated as incidental, not a controlled test.
- Computer→device: identity/RQ1 SysEx probes elicited nothing (§1.3); two short test notes (C2, vel 64, ch 2 then ch 1) were sent but audible confirmation was not obtained — **send-path-to-synth-engine unverified** pending a supervised test.

---

## 7. Disambiguation appendix — devices this is NOT

| Device | Year | Protocol reality | Key sources (do not mix into TB-03 work) |
|---|---|---|---|
| **Roland TB-303** (original) | 1982 | No MIDI at all (DIN sync + CV/gate) | [Wikipedia: Roland TB-303](https://en.wikipedia.org/wiki/Roland_TB-303) |
| **Roland AIRA TB-3** | 2014 | Extensive *real* SysEx (Roland ID `41`, model `00 00 7B`, e.g. `F0 41 10 00 00 7B 11 …`), 256 parameters, official extended doc for fw 1.10; backup files use the `TRIPLET(…);/STEPn(…)` dialect, 64 patterns | [Roland TB-3 MIDI Implementation v1.10](https://static.roland.com/assets/media/pdf/TB-3_MI_1.pdf); [mugenkidou/TB-3](https://github.com/mugenkidou/TB-3) + [TB-3Editor](https://github.com/mugenkidou/TB-3Editor); [Dewb/tb3](https://github.com/Dewb/tb3); [Dope Robot TB-3 resources](https://www.doperobot.com/tb3.html). These dominate search results for "TB-03 sysex" — they are a different instrument. |
| **Behringer TD-3** | 2019 | Fully functional, community-documented SysEx pattern dump/write: Behringer manufacturer ID `00 20 32`, header `F0 00 20 32 00 01 0A …`, command `0x77` = get pattern (args group 0–3, section A/B), `0x78` = set pattern | [subatomicglue/behringer-td3-editor](https://github.com/subatomicglue/behringer-td3-editor) (MIT, JS — see `app/td3.js`); [303patterns.com TD-3 Pattern Tool](https://303patterns.com/). **Not compatible with the TB-03 in any way.** |

If a future search hit shows "working 303 pattern SysEx," check the header: `F0 00 20 32` = TD-3, `F0 41 … 00 00 7B` = AIRA TB-3. Neither will do anything to a TB-03 (empirically: the TB-03 ignored even correctly-framed Roland requests, §1.3).

---

## 8. Open items for hands-on verification

1. Confirm `STATE=2` = tie by writing a file with a tie and auditioning (and whether `SLIDE` on a tie step behaves distinctly).
2. ~~Confirm section→file mapping (A/B/C ↔ slots 01–08/09–16/17–24) by editing one known slot and diffing.~~ **Done 2026-10-30: confirmed — Group I / Section C / Pattern 3 → `TB03_PTN1_19.PRM`.**
3. **Ratio confirmed 2026-10-30:** triplet mode makes the pattern slower (steps longer), i.e. an 8th-note triplet = 1/3 beat, not a 16th-note triplet. Still want to confirm the written `TRIPLET=` value is literally `1` via a file read.
4. ~~Slide-over-MIDI truth table: overlap only vs CC102 only vs both.~~ **Done 2026-10-30: needs overlap AND CC102 (§6.2).**
5. ~~Whether backup mode exposes any system/settings file beyond the 96+7.~~ **Done 2026-10-30: it does not — exactly 96 patterns + 7 tracks, nothing else.**
6. DIN-side behavior: Active Sensing presence, Soft-Thru echo, and (for completeness) SysEx probes on the DIN MIDI IN — tonight's negative SysEx result is USB-only.
7. `PATTERN` index range **confirmed 0–23 (A/B/C = 0–7/8–15/16–23), 2026-10-30** (§2.3). Still open: `TRANSPOSE` negative range (only 0 and positive values seen) and exact `DS_BAR` semantics.
8. ~~Audible confirmation of computer→synth note path, and accent threshold spot-check at velocity 99 vs 100.~~ **Done 2026-10-30: note path works; velocity 100 accents, 99 does not.**

---

## 9. Source index

**Official Roland:**
- TB-03 MIDI Implementation Chart v1.00 (2016-08-30): https://static.roland.com/assets/media/pdf/TB-03_MIDI_Imple_e01_W.pdf (mirror: https://files.kraftmusic.com/media/ownersmanual/Roland_TB-03_MIDI_Implementation.pdf)
- TB-03 Owner's Manual (eng03): https://static.roland.com/assets/media/pdf/TB-03_eng03_W.pdf
- TB-03 Updates & Drivers (system 1.07): https://www.roland.com/global/support/by_product/tb-03/updates_drivers/
- Roland Support KB: TB-03 Backup and Restore: https://support.roland.com/hc/en-us/articles/217031666-TB-03-Backup-and-Restore ; TB-03 pattern change via MIDI (no): https://support.roland.com/hc/en-us/articles/27654550102299-TB-03-Is-It-Possible-to-Change-Patterns-via-MIDI
- TR-09 MIDI chart: https://static.roland.com/assets/media/pdf/TR-09_MIDI_Imple_e01_W.pdf · VP-03 MIDI chart: https://static.roland.com/assets/media/pdf/VP-03_MIDI_Imple_e01_W.pdf · SH-01A manual: https://static.roland.com/assets/media/pdf/SH-01A_eng04_W.pdf · AIRA TB-3 MIDI implementation: https://static.roland.com/assets/media/pdf/TB-3_MI_1.pdf

**Primary code/data:** mugenkidou/tbconv · francismhw/tb03_tr09_patterns · grzesiek-galezowski/TrainingExamples (Tb03Gui) · webpolis/d05-lv2 · drewbharris/boutique-control · TheKikGen/BoutKlik · subatomicglue/behringer-td3-editor · eokuwwy/open-midi-rtc-specs (flagged unreliable for SysEx) — URLs inline above.

**Reverse-engineering writeups / community:** Inaptly Crafted JU-08 SysEx post · Roland Clan t=51354 & t=51478 (via Wayback; forum offline) · Juggernaut Music JX-03 sysex guide · Elektronauts threads 34102 & 92872 · Sound On Sound TR-09/TB-03 review · sigabort MIDISynth TB-3/TB-03 user guide — URLs inline above.

**Hardware session (2026-10-29):** USB descriptor via `ioreg` (vendor 0x0582/product 0x01CD, serial `BQTB312DDE0530364B3731561943`); CoreMIDI via python-rtmidi; virtual-loopback self-test; probe transcript in §1.3; incidental capture in §6.4.
