# GrandOrgue MIDI routing — findings from the sources (3.17.3 + master)

Sources: github.com/GrandOrgue/grandorgue (tag `3.17.3-1` + master), docs
(Rosegarden wiki, jOrgan/savirtualorgans wiki, dev threads).

## How GO routes notes to manuals

- Every manual (`GOManual`) is a MIDI object of type `MIDI_RECV_MANUAL`.
- `GOMidiReceiver::Match` has two paths:
  1. **`m_Internal`** (per-device channel) — created ONLY by the
     `GO_SETUP`/`GO_SAMPLESET` sysex. Empty by default.
  2. **`m_events`** (patterns) — loaded from the **CMB** (`NumberOfMIDIEvents`,
     `MIDIDevice%03d`, `MIDIEventType%03d`, `MIDIChannel%03d`,
     `MIDILowerKey/UpperKey%03d`, `MIDIKeyShift%03d`, velocity limits).
     They support **note range + channel + device**.
- `GOManual::SetMidiNoteState` **filters notes outside the manual's range**
  (`FirstAccessibleKeyMIDINoteNumber` + `NumberOfAccessibleKeys`).

## Key deployment facts

1. **GO without configuration does NOT respond to MIDI.** The user has empty
   patterns (no `NumberOfMIDIEvents` in `[MidiInitialXXX]`, no CMB) → notes
   don't play. "MIDI path verified" from the previous session = only port
   connection; SOUND was never confirmed over MIDI.
2. **`StopControlMIDIKeyNumber` in the ODF is dead code** — even in 3.17.3 it
   is read and discarded ("Skip old style entries"). Writing it to the ODF
   gains NOTHING. (Old plan from the summary — debunked.)
3. **Stops (drawstops) have no initial objects** — configured only via CMB
   patterns (GUI: "MIDI settings for buttons/stops") or sysex (but the
   GO_SETUP sysex handles manual/enclosure only, NOT drawstops).
4. **Channel convention (GO standard):** pedal=ch1, manual I=ch2, manual II=ch3,
   Stop-Changes=ch5. On the wire (RtMidi/easymidi, 0-based): 0, 1, 2, 4.
5. **Manual ranges overlap** (all start at note 36: pedal 36–62, manual I
   36–89, manual II 36–89) → divisions cannot be separated by one channel
   via range. **Separate channels per division are required.**
6. A manual takes its configuration from the initial object (`AfterMidiLoaded` →
   `CopyMidiSettingFrom`) if it has none of its own. Initial objects live in
   the main config (`[MidiInitialXXX]`), their patterns — in the CMB.

## Consequences for the architecture (Variant B)

- The app sends notes on per-division channels (0/1/2) + stops on channel 4.
- **GO MUST be configured** (manual channels + stop patterns).
  Mechanisms (to investigate):
  - **A. Write the organ's CMB** (`Skrzatusz.cmb`) with MIDI patterns — reusable,
    but the CMB format is complex (it also holds combinations).
  - **B. GO_SETUP sysex** for manuals (runtime, manual channels only;
    format: `F0 7D 47 4F 10|(ch-1) val_msb val_lsb <name>M# F7`).
    Won't handle stops.
  - **C. One-time GUI setup** (Initial MIDI + MIDI receive) — supported, but
    the user doesn't want manual configuration.
  - **D. Empirically:** configure 1 manual + 1 stop via the GUI, inspect
    what GO wrote → replicate automatically. **Most reliable.**

## App backend state (done)

- `electron/midi-input.js` — input listening + learn (leak-safe).
- `electron/mapping.js` — routing, collisions, stop auto-assign.
- `electron/store.js` — `mapping.json`.
- `electron/server.js` — mapping API + mapping-aware `/api/piston`.
- `electron/main.js` — engine wiring.
- `electron/midi.js` — `sendNote(key,on,channel)`, `reset(keys,channels)`,
  leak fix (30 s poll, close on error).