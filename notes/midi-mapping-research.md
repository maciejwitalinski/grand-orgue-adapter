# GrandOrgue MIDI routing — ustalenia ze źródeł (3.17.3 + master)

Źródła: github.com/GrandOrgue/grandorgue (tag `3.17.3-1` + master), dokumentacja
(Rosegarden wiki, jOrgan/savirtualorgans wiki, wątki dev).

## Jak GO routuje nuty do manuali

- Każdy manual (`GOManual`) jest obiektem MIDI `MIDI_RECV_MANUAL`.
- `GOMidiReceiver::Match` ma dwie ścieżki:
  1. **`m_Internal`** (per-device kanał) — tworzone WYŁĄCZNIE przez sysex
     `GO_SETUP`/`GO_SAMPLESET`. Domyślnie puste.
  2. **`m_events`** (wzorce) — ładowane z **CMB** (`NumberOfMIDIEvents`,
     `MIDIDevice%03d`, `MIDIEventType%03d`, `MIDIChannel%03d`,
     `MIDILowerKey/UpperKey%03d`, `MIDIKeyShift%03d`, velocity limits).
     Wspierają **zakres nut + kanał + urządzenie**.
- `GOManual::SetMidiNoteState` **filtruje nuty poza zakresem manuala**
  (`FirstAccessibleKeyMIDINoteNumber` + `NumberOfAccessibleKeys`).

## Kluczowe fakty wdrożeniowe

1. **GO bez konfiguracji NIE odpowiada na MIDI.** Użytkownik ma puste wzorce
   (brak `NumberOfMIDIEvents` w `[MidiInitialXXX]`, brak CMB) → nuty nie grają.
   "MIDI path verified" z poprzedniej sesji = tylko połączenie portów, DŹWIĘK
   nigdy nie był potwierdzony przez MIDI.
2. **`StopControlMIDIKeyNumber` w ODF to martwy kod** — nawet w 3.17.3 jest
   czytany i porzucany ("Skip old style entries"). Pisanie go do ODF NIC nie da.
   (Stary plan z podsumowania — obalenie.)
3. **Stopy (drawstopy) nie mają initial objects** — konfigurowane tylko przez
   wzorce CMB (GUI: "MIDI settings for buttons/stops") lub sysex (ale sysex
   GO_SETUP obsługuje tylko manual/enclosure, NIE drawstop).
4. **Konwencja kanałów (standard GO):** pedał=ch1, man I=ch2, man II=ch3,
   Stop-Changes=ch5. Na drucie (RtMidi/easymidi, 0-based): 0, 1, 2, 4.
5. **Zakresy manuali się nakładają** (wszystkie startują od nuty 36: pedał
   36–62, man I 36–89, man II 36–89) → nie da się rozdzielić dywizji jednym
   kanałem po zakresie. **Potrzebne osobne kanały per dywizja.**
6. Manual przejmuje konfigurację z initial object (`AfterMidiLoaded` →
   `CopyMidiSettingFrom`), jeśli sam nic nie ma. Initial objects są w
   main config (`[MidiInitialXXX]`), ich wzorce — z CMB.

## Konsekwencje dla architektury (Wariant B)

- Appka wysyła nuty na kanały per dywizja (0/1/2) + stopy na kanał 4.
- **GO MUSI zostać skonfigurowane** (kanały manuali + wzorce stopów).
  Mechanizmy (do zbadania):
  - **A. Zapis CMB** organa (`Skrzatusz.cmb`) ze wzorcami MIDI — reusable,
    ale format CMB złożony (zawiera też kombinacje).
  - **B. Sysex GO_SETUP** dla manuali (runtime, tylko kanały manuali;
    format: `F0 7D 47 4F 10|(ch-1) val_msb val_lsb <nazwa>M# F7`).
    Nie obsłuży stopów.
  - **C. GUI jednorazowo** (Initial MIDI + MIDI receive) — supported, ale
    user nie chce ręcznej konfiguracji.
  - **D. Empirically:** skonfiguować 1 manual + 1 stop przez GUI, zinspectować
    co GO zapisało → replikować automatycznie. **Najpewniejsze.**

## Stan backendu appki (ukończony)

- `electron/midi-input.js` — nasłuch wejść + learn (leak-safe).
- `electron/mapping.js` — routing, kolizje, auto-assign stopów.
- `electron/store.js` — `mapping.json`.
- `electron/server.js` — API mapowania + `/api/piston` mapping-aware.
- `electron/main.js` — spięcie engine'ów.
- `electron/midi.js` — `sendNote(key,on,channel)`, `reset(keys,channels)`,
  naprawa wycieku (poll 30 s, close na błędzie).