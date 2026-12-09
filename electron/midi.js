// Silnik MIDI: wysyła note-on/note-off do wirtualnego portu GrandOrgue (easymidi).
//
// Automatyczne wykrywanie (hot-plug): co kilka sekund reenumerujemy urządzenia
// MIDI i sami przełączamy się na właściwe, gdy GrandOrgue (lub interfejs USB)
// pojawi się albo zniknie — bez restartu aplikacji.
//
// Gdy easymidi jest niedostępny (moduł natywny niezbudowany pod ABI Electrona)
// albo brak wyjścia MIDI — działamy w trybie demo: API odpowiada, nic nie wysyła.

const fs = require('fs');

let easymidi = null;
try {
  easymidi = require('easymidi');
} catch (err) {
  console.warn('[midi] easymidi niedostępny, tryb demo:', err.message);
}

// Audyt urządzeń MIDI — BEZWYCIEKOWE wykrywanie hot-plug.
//
// PROBLEM: `easymidi.getOutputs()`/`getInputs()` tworzy natywny obiekt
// `@julusian/midi`, który otwiera /dev/snd/seq; `closePort()` NIE zamyka tego fd
// (zwalnia dopiero GC). Przy pollingu co 30 s klienci narastali i przy 68 klientach
// sekwencer ALSA zaczął zwracać "Cannot allocate memory" — całe MIDI padło.
//
// ROZWIĄZANIE: w pętli pollingu NIE wołamy easymidi. Zamiast tego czytamy
// /proc/asound/seq/clients (czysty odczyt pliku, zero klientów seq) i wywołujemy
// enumerację easymidi TYLKO gdy sygnatura portów GrandOrgue się zmieniął
// (GO start/stop/restart, domknięcie nadliczbowych instancji).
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
    this.loadError = easymidi ? null : 'easymidi niezainstalowany/niezbudowany';
    this.pollTimer = null;
    /** Sygnatura portów GrandOrgue z ostatniej enumeracji (hot-plug bez wycieku). */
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
   * Które wyjście wybrać:
   *  - ustawienie puste ("")      -> wymuszone demo (null)
   *  - ustawienie = nazwa         -> to wyjście, jeśli nadal istnieje
   *  - "auto"/brak ustawienia     -> pierwsze containing "GrandOrgue", reszta po kolei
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
      console.log('[midi] aktywne wyjście MIDI:', name);
    } catch (err) {
      console.warn('[midi] nie udało się otworzyć wyjścia', name, '-', err.message);
    }
  }

  /** Hot-plug: reenumeracja urządzeń i przełączenie, jeśli lista się zmieniła.
   *
   *  BEZWYCIEKOWE: enumerację easymidi (która wycieka fd seq) wywołujemy tylko,
   *  gdy sygnatura portów GrandOrgue w /proc się zmieniła — nie co 30 s. */
  refresh() {
    if (!easymidi) return;
    const sig = grandOrgueSignature();
    if (sig === this._goSig) return; // brak zmiany portów GO — nie enumeruj, nie wyciekaj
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
      console.log('[midi] wykryto zmianę urządzeń MIDI, aktywne:', desired || '(tryb demo)');
      this.setOutput(desired);
    }
  }

  /** Po zmianie ustawienia w store: przelicz wybór i przełącz. */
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

  /** note-on z velocity 100 (on) lub 0 (off) — ten sam kontrakt co stary GOadapter.
   *  @param {number} channel kanał MIDI (0-based); domyślnie 0 (stare zachowanie).
   *    Warstwa mapowania podaje kanał per dywizja (pedał=0, man I=1, man II=2). */
  sendNote(key, on, channel = 0) {
    if (!this.output) return;
    try {
      this.output.send('noteon', {
        note: key,
        velocity: on ? 100 : 0,
        channel: channel | 0,
      });
    } catch (err) {
      // urządzenie mogło paść — najpierw ZAMKNIJ stary port (bez tego klient seq
      // zostaje otwarty i wycieka), potem wyzeruj i pozwól kolejnej odsłuchowi
      // przełączyć na nowe.
      console.warn('[midi] wysłanie nuty nie powiodło się:', err.message);
      try { this.output.close(); } catch (_) { /* ignore */ }
      this.output = null;
      this.currentName = null;
    }
  }

  /** Wyłącza wszystkie piszczałki z znanego zakresu (jak stary /api/reset).
   *  @param {number[]} [channels] kanały do wyczyszczenia (domyślnie [0]). */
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
    // Bezwyciekowe odświeżenie (refresh enumeruje tylko przy zmianie portów GO).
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