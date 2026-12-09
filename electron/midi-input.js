// MIDI input engine: listens to physical controllers (Clavinova, pedal
// keyboard) and emits note/CC events to the mapping layer (mapping.js).
//
// Differences vs midi.js (output to GrandOrgue):
//  - here we OPEN input ports and listen,
//  - the "learn" mode captures notes into a buffer (for the mapping UI — like
//    "Listen for event" in GrandOrgue),
//  - the input list is refreshed rarely (getInputs() does not leak — verified),
//    and Input objects are REUSED (closed only on toggle/dispose), so we don't
//    clog the ALSA sequencer.
//
// When easymidi is unavailable — demo mode (the API responds, nothing listens).

const fs = require('fs');

let easymidi = null;
try {
  easymidi = require('easymidi');
} catch (err) {
  console.warn('[midi-input] easymidi unavailable, demo mode:', err.message);
}

/**
 * Leak-free MIDI hardware signature: list of ALSA cards with MIDI (/proc/asound).
 *
 * WHY: `easymidi.getInputs()` creates a `@julusian/midi` object that opens
 * /dev/snd/seq; `closePort()` does NOT close that fd (only GC does), so every
 * call in a polling loop leaks a sequencer client. At 68 clients the ALSA
 * sequencer returns "Cannot allocate memory" and MIDI stops working.
 *
 * This function only reads /proc (does not open /dev/snd/seq) — it is 100%
 * leak-free. It changes only when USB MIDI interfaces are physically
 * connected/disconnected. Thanks to this, the easymidi enumeration runs only
 * on a REAL hardware change.
 */
function hardwareSignature() {
  const cards = [];
  try {
    for (const entry of fs.readdirSync('/proc/asound')) {
      if (!/^card\d+$/.test(entry)) continue;
      try {
        for (const sub of fs.readdirSync('/proc/asound/' + entry)) {
          if (/^midi\d+$/.test(sub)) cards.push(entry + '/' + sub);
        }
      } catch (_) {
        /* card disappeared meanwhile — skip */
      }
    }
  } catch (_) {
    /* /proc/asound unavailable */
  }
  return cards.sort().join(',');
}

// Virtual/software ports that are NOT physical controllers —
// skipped when enumerating inputs for mapping.
const VIRTUAL_PORT_RE = /grandorgue|rtmidi|midi through/i;

// Input list audit — rare (getInputs() does not leak seq clients,
// but there is no point refreshing every 5 s; 15 s is enough for hot-plug).
const POLL_INTERVAL_MS = 15000;

class MidiInputEngine {
  constructor() {
    /** @type {string[]} */
    this.inputs = [];
    /** @type {Map<string, import('easymidi').Input>} port name -> open Input */
    this.opened = new Map();
    /** @type {Set<Function>} event callbacks (event) => void */
    this.listeners = new Set();
    /**
     * Ports that SHOULD be open (from the mapping configuration). refresh()
     * opens them as soon as they show up in the list (hot-plug), and closes
     * them when they disappear. This way plugging in the Clavinova "just works".
     * @type {Set<string>}
     */
    this.desired = new Set();
    /**
     * Learn mode: { input: string, events: Array, startedAt: number } | null
     * events: { note, velocity, channel, type, at }
     */
    this.learn = null;
    this.loadError = easymidi ? null : 'easymidi not installed/built';
    this.pollTimer = null;
    /** MIDI hardware signature from the last enumeration (leak-free hot-plug detection). */
    this._hwSig = null;
    this.init();
  }

  init() {
    if (!easymidi) return;
    try {
      this.inputs = this.enumerate();
      this._hwSig = hardwareSignature();
    } catch (err) {
      this.loadError = err.message;
      return;
    }
  }

  /** Input list without virtual ports (GrandOrgue/RtMidi/Midi Through). */
  enumerate() {
    const all = easymidi.getInputs();
    return all.filter((name) => !VIRTUAL_PORT_RE.test(name));
  }

  /** Hot-plug: re-enumerate devices; close ports that disappeared, and OPEN
   *  the ones from the `desired` set that showed up in the list (auto-reconnect).
   *
   *  LEAK-FREE: first check the hardware signature via /proc (creates no
   *  seq clients). The easymidi enumeration (which LEAKS fds) is only called
   *  when the hardware really changed — not every 15 s. */
  refresh() {
    if (!easymidi) return;
    const sig = hardwareSignature();
    if (sig === this._hwSig) return; // no hardware change — don't enumerate, don't leak
    this._hwSig = sig;
    let inputs;
    try {
      inputs = this.enumerate();
    } catch (_) {
      return;
    }
    const changed = inputs.join('\u0000') !== this.inputs.join('\u0000');
    this.inputs = inputs;
    if (!changed) return;

    // Close ports that disappeared from the list.
    for (const [name, input] of Array.from(this.opened)) {
      if (!inputs.includes(name)) {
        console.log('[midi-input] port gone, closing:', name);
        this.closePort(name);
      }
    }
    // Open ports from `desired` that are now available (hot-plug reconnect).
    for (const name of this.desired) {
      if (inputs.includes(name) && !this.opened.has(name)) {
        console.log('[midi-input] port available (hot-plug), opening:', name);
        this.open(name);
      }
    }
  }

  /** Sets the set of ports that should be open (from the mapping configuration).
   *  Opens the available ones immediately; the rest will be opened by refresh()
   *  when they show up. */
  setDesiredInputs(names) {
    this.desired = new Set(names || []);
    for (const name of this.desired) {
      if (this.inputs.includes(name) && !this.opened.has(name)) this.open(name);
    }
  }

  /** Whether a port is currently open. */
  isOpen(name) {
    return this.opened.has(name);
  }

  /** Opens a port and starts listening. Returns true on success. */
  open(name) {
    if (!easymidi) return false;
    if (this.opened.has(name)) return true;
    try {
      const input = new easymidi.Input(name);
      // Wire easymidi events to our events + learn.
      input.on('noteon', (msg) => this.handle('noteon', name, msg));
      input.on('noteoff', (msg) => this.handle('noteoff', name, msg));
      input.on('cc', (msg) => this.handle('cc', name, msg));
      input.on('program', (msg) => this.handle('program', name, msg));
      input.on('pitchbend', (msg) => this.handle('pitchbend', name, msg));
      input.on('aftertouch', (msg) => this.handle('aftertouch', name, msg));
      this.opened.set(name, input);
      console.log('[midi-input] listening on:', name);
      return true;
    } catch (err) {
      console.warn('[midi-input] failed to open', name, '-', err.message);
      return false;
    }
  }

  /** Closes a single port (releases the sequencer client). */
  closePort(name) {
    const input = this.opened.get(name);
    if (!input) return;
    try {
      input.close();
    } catch (_) {
      /* ignore */
    }
    this.opened.delete(name);
    // If this is the learning port — stop learning.
    if (this.learn && this.learn.input === name) this.stopLearn();
  }

  /** Closes all open ports. */
  closeAll() {
    for (const name of Array.from(this.opened.keys())) this.closePort(name);
  }

  /** Event subscription: fn(event), event = { input, type, note, velocity, channel, ... } */
  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  handle(type, inputName, msg) {
    const event = {
      input: inputName,
      type,
      note: msg.note,
      velocity: msg.velocity,
      channel: msg.channel,
      at: Date.now(),
    };
    if (type === 'cc') {
      event.controller = msg.controller;
      event.value = msg.value;
    }
    if (type === 'program') event.number = msg.number;

    // Learn mode: only capture notes (noteon with velocity>0 / noteoff).
    if (
      this.learn &&
      this.learn.input === inputName &&
      (type === 'noteon' || type === 'noteoff')
    ) {
      // A noteon with velocity 0 is treated as a noteoff.
      const isOn = type === 'noteon' && msg.velocity > 0;
      this.learn.events.push({
        note: msg.note,
        velocity: msg.velocity,
        channel: msg.channel,
        on: isOn,
        at: event.at,
      });
      // Cap the buffer so it doesn't grow unbounded.
      if (this.learn.events.length > 2000) this.learn.events.splice(0, 500);
    }

    for (const fn of this.listeners) {
      try {
        fn(event);
      } catch (err) {
        console.warn('[midi-input] listener error:', err.message);
      }
    }
  }

  // ---- Learn mode (detecting notes from a device) ----

  /** Starts learning on a given input (opens it if needed, clears the buffer). */
  startLearn(inputName) {
    if (!this.open(inputName)) return { ok: false, error: 'failed to open port' };
    this.learn = { input: inputName, events: [], startedAt: Date.now() };
    console.log('[midi-input] learn started on', inputName);
    return { ok: true };
  }

  stopLearn() {
    if (!this.learn) return { ok: true };
    const result = { ok: true, input: this.learn.input, events: this.learn.events };
    this.learn = null;
    console.log('[midi-input] learn stopped, collected', result.events.length, 'events');
    return result;
  }

  /** Preview of the collected learn events (without stopping). */
  getLearnEvents() {
    return this.learn ? this.learn.events.slice() : [];
  }

  clearLearn() {
    if (this.learn) this.learn.events = [];
  }

  // ---- Lifecycle ----

  startPolling(intervalMs = POLL_INTERVAL_MS) {
    if (this.pollTimer || !easymidi) return;
    this.pollTimer = setInterval(() => this.refresh(), intervalMs);
  }

  status() {
    // Leak-free refresh: refresh() enumerates easymidi ONLY on hardware change
    // (/proc signature), so calling it from the API does not leak.
    this.refresh();
    return {
      available: !!easymidi,
      demo: !easymidi,
      inputs: this.inputs,
      opened: Array.from(this.opened.keys()),
      learning: this.learn
        ? { input: this.learn.input, count: this.learn.events.length }
        : null,
      error: this.loadError,
    };
  }

  dispose() {
    if (this.pollTimer) clearInterval(this.pollTimer);
    this.pollTimer = null;
    this.closeAll();
    this.listeners.clear();
  }
}

module.exports = { MidiInputEngine, VIRTUAL_PORT_RE };