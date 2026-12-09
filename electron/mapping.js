// Mapping & routing engine (Variant B: the app acts as a MIDI hub/translator).
//
// Responsibilities:
//  1. Hold the mapping configuration (devices -> divisions, stop -> note),
//     persisted by the Store in mapping.json.
//  2. ROUTING: listen to events from MidiInputEngine and forward notes to
//     GrandOrgue on the right channels (pedal / manual I / manual II + stops).
//  3. Detect note collisions (stops vs keyboard ranges) and auto-assign free
//     notes to stops.
//
// CHANNEL CONVENTION (GrandOrgue standard, 0-based on the wire — how RtMidi counts):
//   pedal = 0 (GO "channel 1"), manual I = 1 (GO "ch 2"), manual II = 2 (GO "ch 3"),
//   stops = 4 (GO "Stop-Changes ch 5").
//
// IMPORTANT (verified in GO 3.x sources):
//  - each manual filters out-of-range notes on its own (SetMidiNoteState),
//    so the app can forward the whole range — GO will only take its own;
//  - GO does NOT respond to MIDI until it has a receive configuration
//    (channel/range per manual + stop mapping). That side is configured
//    separately (see README, GrandOrgue setup) — this engine only sends on
//    the configured channels.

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
   * @param {import('./midi').MidiEngine} midi      output to GrandOrgue
   * @param {import('./midi-input').MidiInputEngine} inputEngine
   * @param {object} organ                          organ.json (stop list)
   */
  constructor(store, midi, inputEngine, organ) {
    this.store = store;
    this.midi = midi;
    this.input = inputEngine;
    this.organ = organ;
    this.config = this.load();
    this.stats = { notesForwarded: 0, stopsSent: 0, errors: 0 };
    // Hook routing into the input listener.
    this.unsubscribe = this.input.subscribe((ev) => this.route(ev));
    // Open the ports from the saved configuration (if the devices are attached).
    this.syncDesiredInputs();
  }

  /** Keeps the set of open ports in sync with the mapping configuration. */
  syncDesiredInputs() {
    this.input.setDesiredInputs(this.config.inputs.map((i) => i.name));
  }

  // ---- Configuration ----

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

  /** Replace the whole configuration (with validation) + reset routing. */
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

  /** Effective channel for an input: override > convention for the role. */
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

  // ---- Routing (VARIANT B: translator) ----

  /** Called for every event from MidiInputEngine. */
  route(event) {
    if (!this.config.enabled) return;
    if (event.type !== 'noteon' && event.type !== 'noteoff') return;

    const inputDef = this.findInput(event.input);
    if (!inputDef) return; // unknown device — ignore

    // A noteon with velocity 0 is treated as a noteoff.
    const isOn = event.type === 'noteon' && (event.velocity ?? 0) > 0;
    const note = event.note;
    if (typeof note !== 'number') return;

    // 1) Is this a stop note? (stop control from a physical keyboard — optional)
    const stop = this.config.stops.find((s) => s.note === note);
    if (stop && inputDef.stopControl) {
      this.sendStop(stop.note, isOn);
      return;
    }

    // 2) Otherwise — forward as a division note.
    const channel = this.channelForInput(inputDef);
    const transpose = inputDef.transpose | 0;
    let outNote = note + transpose;
    if (outNote < 0 || outNote > 127) return;

    try {
      this.midi.sendNote(outNote, isOn, channel);
      this.stats.notesForwarded++;
    } catch (err) {
      this.stats.errors++;
      console.warn('[mapping] note forwarding error:', err.message);
    }
  }

  /** Stop toggle from the tablet (API) — sends on the stops channel. */
  sendStop(note, on) {
    const channel = this.config.channels.stops | 0;
    try {
      // Note-on velocity>0 = on, note-off (velocity 0) = off.
      // GO drawstops in "note on/off" mode react to both.
      this.midi.sendNote(note, !!on, channel);
      this.stats.stopsSent++;
    } catch (err) {
      this.stats.errors++;
      console.warn('[mapping] stop send error:', err.message);
    }
  }

  // ---- Collisions and auto-assignment ----

  /** Note ranges used by physical keyboards (from the input definitions). */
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
   * Collisions:
   *  - hard: two stops on the same note,
   *  - soft: a stop note inside some keyboard's range (a risk if stops and
   *    notes end up on the same channel / stopControl is enabled).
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
   * Auto-assign free notes to stops.
   *  - starts at firstNote (default: first free note >= 60),
   *  - skips notes taken by other stops AND by keyboard ranges,
   *  - returns the assignment list { stopKey, note } (saved to config.stops).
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
    // Stops in organ.json order (keys 83-103) — mapped by stopKey.
    const allStops = this.organ.divisions.flatMap((d) =>
      d.stops.map((s) => ({ ...s, division: d.id }))
    );

    // `used` starts EMPTY — previous stop mappings are overwritten, so they
    // must not block. Collisions with keyboard ranges are checked separately.
    const used = new Set();

    for (const stop of allStops) {
      while (note <= 127 && !isFree(note)) note++;
      if (note > 127) break; // no free notes left
      assignments.push({ stopKey: stop.key, note, label: stop.name, division: stop.division });
      used.add(note);
      note++;
    }

    // Save (overwrite the existing stop mapping).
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