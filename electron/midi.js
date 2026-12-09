// MIDI engine: sends note-on/note-off to GrandOrgue's virtual port (easymidi).
//
// Automatic detection (hot-plug): every few seconds the MIDI devices are
// re-enumerated and we switch to the right one ourselves when GrandOrgue (or
// the USB interface) appears or disappears — no app restart needed.
//
// When easymidi is unavailable (native module not built for Electron's ABI)
// or there is no MIDI output — we run in demo mode: the API responds, nothing
// is sent.

const fs = require('fs');

let easymidi = null;
try {
  easymidi = require('easymidi');
} catch (err) {
  console.warn('[midi] easymidi unavailable, demo mode:', err.message);
}

// MIDI device audit — LEAK-FREE hot-plug detection.
//
// PROBLEM: `easymidi.getOutputs()`/`getInputs()` creates a native
// `@julusian/midi` object that opens /dev/snd/seq; `closePort()` does NOT close
// that fd (only GC does). With 30 s polling the clients kept growing and at 68
// clients the ALSA sequencer started returning "Cannot allocate memory" — all
// MIDI died.
//
// SOLUTION: the polling loop does NOT call easymidi. Instead it reads
// /proc/asound/seq/clients (a pure file read, zero seq clients) and only runs
// the easymidi enumeration when the GrandOrgue port signature actually changed
// (GO start/stop/restart, closing duplicate instances).
function grandOrgueSignature() {
  try {
    const txt = fs.readFileSync('/proc/asound/seq/clients', 'utf8');
    const clientRe = /^Client\s+(\d+)\s*:\s*"([^"]*)"/;
    const portRe = /^\s+Port\s+(\d+)\s*:\s*"([^"]*)"/;
    const out = [];
    let cur = null;
    for (const line of txt.split('\n')) {
      let m = clientRe.exec(line);
      if (m) {
        cur = { num: m[1], name: m[2] };
        continue;
      }
      m = portRe.exec(line);
      if (m && cur && /grandorgue/i.test(cur.name) && /input/i.test(m[2])) {
        out.push(cur.num + ':' + m[1]);
      }
    }
    return out.sort().join(',');
  } catch (_) {
    return '';
  }
}

const POLL_INTERVAL_MS = 30000;

class MidiEngine {
  /** @param {import('./store').Store} store */
  constructor(store) {
    this.store = store;
    this.outputs = [];
    this.output = null;
    this.currentName = null;
    this.loadError = easymidi ? null : 'easymidi not installed/built';
    this.pollTimer = null;
    /** GrandOrgue port signature from the last enumeration (leak-free hot-plug). */
    this._goSig = null;
    this.init();
  }

  init() {
    if (!easymidi) return;
    try {
      this.outputs = easymidi.getOutputs();
      this._goSig = grandOrgueSignature();
    } catch (err) {
      this.loadError = err.message;
      return;
    }
    this.setOutput(this.selectOutput());
  }

  /**
   * Which output to pick:
   *  - empty setting ("")      -> forced demo (null)
   *  - setting = name          -> that output, if it still exists
   *  - "auto"/no setting       -> first one containing "GrandOrgue", then the rest
   */
  selectOutput() {
    const setting = this.store.getSetting('midiOutput');
    if (setting === '') return null;
    if (setting && setting !== 'auto' && this.outputs.includes(setting)) return setting;
    return (
      this.outputs.find((o) => /grandorgue/i.test(o)) ||
      this.outputs[0] ||
      null
    );
  }

  setOutput(name) {
    if (this.output) {
      try { this.output.close(); } catch (_) { /* ignore */ }
    }
    this.output = null;
    this.currentName = null;
    if (!easymidi || !name) return;
    try {
      this.output = new easymidi.Output(name);
      this.currentName = name;
      console.log('[midi] active MIDI output:', name);
    } catch (err) {
      console.warn('[midi] failed to open output', name, '-', err.message);
    }
  }

  /** Hot-plug: re-enumerate devices and switch if the list changed.
   *
   *  LEAK-FREE: the easymidi enumeration (which leaks seq fds) is only called
   *  when the GrandOrgue port signature in /proc changed — not every 30 s. */
  refresh() {
    if (!easymidi) return;
    const sig = grandOrgueSignature();
    if (sig === this._goSig) return; // GO ports unchanged — don't enumerate, don't leak
    this._goSig = sig;
    let outputs;
    try {
      outputs = easymidi.getOutputs();
    } catch (_) {
      return;
    }
    const listChanged = outputs.join('\u0000') !== this.outputs.join('\u0000');
    this.outputs = outputs;
    if (!listChanged) return;

    const desired = this.selectOutput();
    if (desired !== this.currentName) {
      console.log('[midi] MIDI device change detected, active:', desired || '(demo mode)');
      this.setOutput(desired);
    }
  }

  /** After a settings change in the store: recompute the choice and switch. */
  reconfigure() {
    this.setOutput(this.selectOutput());
  }

  startPolling(intervalMs = POLL_INTERVAL_MS) {
    if (this.pollTimer || !easymidi) return;
    this.pollTimer = setInterval(() => this.refresh(), intervalMs);
  }

  dispose() {
    if (this.pollTimer) clearInterval(this.pollTimer);
    this.pollTimer = null;
    if (this.output) {
      try { this.output.close(); } catch (_) { /* ignore */ }
    }
    this.output = null;
    this.currentName = null;
  }

  /** note-on with velocity 100 (on) or 0 (off) — same contract as the old GOadapter.
   *  @param {number} channel MIDI channel (0-based); defaults to 0 (old behaviour).
   *    The mapping layer passes the channel per division (pedal=0, man I=1, man II=2). */
  sendNote(key, on, channel = 0) {
    if (!this.output) return;
    try {
      this.output.send('noteon', {
        note: key,
        velocity: on ? 100 : 0,
        channel: channel | 0,
      });
    } catch (err) {
      // The device may be gone — first CLOSE the old port (otherwise the seq
      // client stays open and leaks), then reset and let the next poll switch
      // to the new one.
      console.warn('[midi] note send failed:', err.message);
      try { this.output.close(); } catch (_) { /* ignore */ }
      this.output = null;
      this.currentName = null;
    }
  }

  /** Turn off all stops in the known range (like the old /api/reset).
   *  @param {number[]} [channels] channels to clear (defaults to [0]). */
  reset(keys, channels = [0]) {
    if (!this.output) return;
    for (const key of keys || []) {
      for (const ch of channels) {
        try {
          this.output.send('noteon', { note: key, velocity: 0, channel: ch | 0 });
        } catch (_) { /* ignore */ }
      }
    }
  }

  status() {
    // Leak-free refresh (refresh only enumerates when GO ports change).
    this.refresh();
    return {
      available: !!this.output,
      demo: !this.output,
      output: this.currentName,
      setting: this.store.getSetting('midiOutput') ?? 'auto',
      outputs: this.outputs,
      error: this.loadError,
    };
  }
}

module.exports = { MidiEngine };