// Silnik MAPowania i ROUTINGU (Wariant B: appka jako MIDI hub/translator).
//
// Zadania:
//  1. Trzymanie konfiguracji mapowania (urządzenia -> dywizje, stop -> nuta),
//     zapisywanej przez Store w mapping.json.
//  2. ROUTING: nasłuchiwanie zdarzeń z MidiInputEngine i przekazywanie nut do
//     GrandOrgue na właściwych kanałach (pedał/man I/man II + kanał stopów).
//  3. Wykrywanie kolizji nut (stop vs zakresy klawiatur) + auto-przypisywanie
//     stopom wolnych nut.
//
// KONWENCJA KANAŁÓW (standard GrandOrgue, 0-based na drucie — tak liczy RtMidi):
//   pedał = 0 (GO "channel 1"), man I = 1 (GO "ch 2"), man II = 2 (GO "ch 3"),
//   stopy = 4 (GO "Stop-Changes ch 5").
//
// WAŻNE (zerkowane w źródłach GO 3.x):
//  - każdy manual sam odfiltruje nuty poza swoim zakresem (SetMidiNoteState),
//    więc appka może forwardingować cały zakres — GO i tak weźmie tylko swoje;
//  - GO NIE odpowiada na MIDI dopóki nie ma konfiguracji odbioru (kanał/zakres
//   per manual + mapowanie stopów). Tę stronę konfiguruje osobno warstwa
//   "go-config" (patrz plan) — ten silnik tylko wysyła na ustalonych kanałach.

const DEFAULT_CHANNELS = {
  pedal: 0,    // GO: Pedal manual, channel 1
  manualI: 1,  // GO: Manual 1 (Hauptwerk), channel 2
  manualII: 2, // GO: Manual 2 (Rückpositiv), channel 3
  stops: 4,    // GO: Stop-Changes, channel 5
};

const ROLES = ['pedal', 'manualI', 'manualII'];

function defaultConfig() {
  return {
    version: 1,
    enabled: false,
    channels: { ...DEFAULT_CHANNELS },
    /** @type {Array<{id:string,name:string,label:string,role:string,channel?:number,transpose:number,lowNote:number,highNote:number}>} */
    inputs: [],
    /** @type {Array<{note:number,stopKey:number,label:string,division:string}>} */
    stops: [],
  };
}

class MappingEngine {
  /**
   * @param {import('./store').Store} store
   * @param {import('./midi').MidiEngine} midi      wyjście do GrandOrgue
   * @param {import('./midi-input').MidiInputEngine} inputEngine
   * @param {object} organ                          organ.json (lista stopów)
   */
  constructor(store, midi, inputEngine, organ) {
    this.store = store;
    this.midi = midi;
    this.input = inputEngine;
    this.organ = organ;
    this.config = this.load();
    this.stats = { notesForwarded: 0, stopsSent: 0, errors: 0 };
    // Podpinamy routing pod nasłuch wejść.
    this.unsubscribe = this.input.subscribe((ev) => this.route(ev));
    // Otwieramy porty z zapisanej konfiguracji (jeśli urządzenia są podpięte).
    this.syncDesiredInputs();
  }

  /** Utrzymuje zestaw otwartych portów zgodny z konfiguracją mapowania. */
  syncDesiredInputs() {
    this.input.setDesiredInputs(this.config.inputs.map((i) => i.name));
  }

  // ---- Konfiguracja ----

  load() {
    const saved = this.store.getMapping();
    const base = defaultConfig();
    if (!saved || typeof saved !== 'object') return base;
    return {
      ...base,
      ...saved,
      channels: { ...base.channels, ...(saved.channels || {}) },
      inputs: Array.isArray(saved.inputs) ? saved.inputs : [],
      stops: Array.isArray(saved.stops) ? saved.stops : [],
    };
  }

  save() {
    this.store.saveMapping(this.config);
  }

  getConfig() {
    return this.config;
  }

  /** Podmiana całej konfiguracji (z walidacją) + reset routingu. */
  setConfig(next) {
    const base = defaultConfig();
    const cfg = {
      ...base,
      ...next,
      channels: { ...base.channels, ...(next.channels || {}) },
      inputs: Array.isArray(next.inputs) ? next.inputs : [],
      stops: Array.isArray(next.stops) ? next.stops : [],
    };
    this.config = cfg;
    this.save();
    this.syncDesiredInputs();
    return cfg;
  }

  setEnabled(enabled) {
    this.config.enabled = !!enabled;
    this.save();
    return this.config.enabled;
  }

  /** Kanał efektywny dla wejścia: nadpisanie > konwencja dla roli. */
  channelForInput(inputDef) {
    if (typeof inputDef.channel === 'number') return inputDef.channel | 0;
    const role = inputDef.role;
    if (ROLES.includes(role)) return this.config.channels[role] | 0;
    return 0;
  }

  findInput(nameOrId) {
    return this.config.inputs.find(
      (i) => i.name === nameOrId || i.id === nameOrId
    );
  }

  // ---- Routing (WARIANT B: translator) ----

  /** Wywoływane na każdym zdarzeniu z MidiInputEngine. */
  route(event) {
    if (!this.config.enabled) return;
    if (event.type !== 'noteon' && event.type !== 'noteoff') return;

    const inputDef = this.findInput(event.input);
    if (!inputDef) return; // nieznane urządzenie — ignorujemy

    // noteon z velocity 0 traktujemy jak noteoff.
    const isOn = event.type === 'noteon' && (event.velocity ?? 0) > 0;
    const note = event.note;
    if (typeof note !== 'number') return;

    // 1) Czy to nuta-stopa? (stop control z fizycznej klawiatury — opcjonalnie)
    const stop = this.config.stops.find((s) => s.note === note);
    if (stop && inputDef.stopControl) {
      this.sendStop(stop.note, isOn);
      return;
    }

    // 2) W przeciwnym razie — forwarding jako nuta dywizji.
    const channel = this.channelForInput(inputDef);
    const transpose = inputDef.transpose | 0;
    let outNote = note + transpose;
    if (outNote < 0 || outNote > 127) return;

    try {
      this.midi.sendNote(outNote, isOn, channel);
      this.stats.notesForwarded++;
    } catch (err) {
      this.stats.errors++;
      console.warn('[mapping] błąd forwardingu nuty:', err.message);
    }
  }

  /** Stop toggle z tableta (API) — wysyła na kanał stopów. */
  sendStop(note, on) {
    const channel = this.config.channels.stops | 0;
    try {
      // Note-on velocity>0 = włącz, note-off (velocity 0) = wyłącz.
      // GO drawstop w trybie "note on/off" reaguje na oba.
      this.midi.sendNote(note, !!on, channel);
      this.stats.stopsSent++;
    } catch (err) {
      this.stats.errors++;
      console.warn('[mapping] błąd wysyłania stopu:', err.message);
    }
  }

  // ---- Kolizje i auto-przypisywanie ----

  /** Zakresy nut używane przez fizyczne klawiatury (z definicji wejść). */
  keyboardRanges() {
    return this.config.inputs
      .filter((i) => typeof i.lowNote === 'number' && typeof i.highNote === 'number')
      .map((i) => ({
        input: i.label || i.name,
        low: Math.min(i.lowNote, i.highNote),
        high: Math.max(i.lowNote, i.highNote),
      }));
  }

  /**
   * Kolizje:
   *  - twarde: dwa stopy na tej same nucie,
   *  - miękkie: nuta-stopa w zakresie którejś klawiatury (ryzyko, gdyby
   *    stopy i nuty trafiły na jeden kanał / włączono stopControl).
   */
  findCollisions() {
    const hard = [];
    const soft = [];
    const seen = new Map();
    const ranges = this.keyboardRanges();

    for (const s of this.config.stops) {
      if (seen.has(s.note)) {
        hard.push({ note: s.note, stops: [seen.get(s.note), s.label] });
      } else {
        seen.set(s.note, s.label);
      }
      for (const r of ranges) {
        if (s.note >= r.low && s.note <= r.high) {
          soft.push({ note: s.note, stop: s.label, range: r.input });
        }
      }
    }
    return { hard, soft };
  }

  /**
   * Auto-przypisanie stopom wolnych nut.
   *  - startuje od firstNote (domyślnie pierwsza wolna nuta >= 60),
   *  - pomija nuty zajęte przez inne stopy ORAZ przez zakresy klawiatur,
   *  - zwraca listę przypisań { stopKey, note } (zapisuje do config.stops).
   * @param {object} opts { firstNote?: number, respectKeyboard?: boolean }
   */
  autoAssignStops(opts = {}) {
    const firstNote = opts.firstNote ?? 60;
    const respectKeyboard = opts.respectKeyboard !== false;
    const ranges = respectKeyboard ? this.keyboardRanges() : [];

    const isFree = (n) => {
      if (used.has(n)) return false;
      if (ranges.some((r) => n >= r.low && n <= r.high)) return false;
      return true;
    };

    const assignments = [];
    let note = firstNote;
    // Stopy w kolejności z organ.json (klucze 83-103) — mapujemy po stopKey.
    const allStops = this.organ.divisions.flatMap((d) =>
      d.stops.map((s) => ({ ...s, division: d.id }))
    );

    // `used` startuje PUSTY — poprzednie mapowania stopów są nadpisywane, więc
    // nie mogą blokować. Kolizje z zakresami klawiatur sprawdzamy osobno (ranges).
    const used = new Set();

    for (const stop of allStops) {
      while (note <= 127 && !isFree(note)) note++;
      if (note > 127) break; // brak wolnych nut
      assignments.push({ stopKey: stop.key, note, label: stop.name, division: stop.division });
      used.add(note);
      note++;
    }

    // Zapisujemy (nadpisujemy istniejące mapowanie stopów).
    this.config.stops = assignments;
    this.save();
    return { assignments, unassigned: allStops.length - assignments.length };
  }

  status() {
    return {
      enabled: this.config.enabled,
      channels: this.config.channels,
      inputs: this.config.inputs,
      stops: this.config.stops,
      collisions: this.findCollisions(),
      stats: this.stats,
    };
  }

  dispose() {
    if (this.unsubscribe) this.unsubscribe();
  }
}

module.exports = { MappingEngine, DEFAULT_CHANNELS, ROLES, defaultConfig };