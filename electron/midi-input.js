// Silnik NASŁUCHU MIDI: nasłuchuje fizycznych kontrolerów (Clavinova, klawiatura
// nożna) i emituje zdarzenia nut/CC do warstwy mapowania (mapping.js).
//
// Różnica wobec midi.js (wyjście do GrandOrgue):
//  - tu OTWIERAMY WEJŚCIA portów i nasłuchujemy,
//  - tryb "learn" przechwytuje nuty do bufora (do UI mapowania — jak
//    "Listen for event" w GrandOrgue),
//  - listę wejść odświeżamy rzadko (getInputs() nie wycieka — zweryfikowane),
//    a obiekty Input są PONIWIE UŻYWANE (zamykane tylko przy przełączeniu/dispose),
//    żeby nie zatykać ALSA sequencera.
//
// Gdy easymidi jest niedostępny — tryb demo (API odpowiada, nic nie nasłuchuje).

const fs = require('fs');

let easymidi = null;
try {
  easymidi = require('easymidi');
} catch (err) {
  console.warn('[midi-input] easymidi niedostępny, tryb demo:', err.message);
}

/**
 * Sygnatura SPRZĘTU MIDI bez wycieku: lista kart ALSA z MIDI (/proc/asound).
 *
 * DLACZEGO: `easymidi.getInputs()` tworzy obiekt `@julusian/midi`, który otwiera
 * /dev/snd/seq; `closePort()` NIE zamyka tego fd (zwalnia dopiero GC), więc każde
 * wywołanie w pętli pollingu wycieka klienta sekwencera. Przy 68 klientach
 * sekwencer ALSA zwraca "Cannot allocate memory" i MIDI przestaje działać.
 *
 * Ta funkcja czyta tylko /proc (nie otwiera /dev/snd/seq) — jest w 100% bezwyciekowa.
 * Zmienia się wyłącznie gdy fizycznie podłączamy/odłączamy interfejsy USB MIDI.
 * Dzięki temu enumerację easymidi wywołujemy tylko przy REALNEJ zmianie sprzętu.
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
        /* karta zniknęła w trakcie — pomiń */
      }
    }
  } catch (_) {
    /* /proc/asound niedostępny */
  }
  return cards.sort().join(',');
}

// Porty wirtualne/programowe, które NIE są fizycznymi kontrolerami —
// pomijamy je przy enumeracji wejść dla mapowania.
const VIRTUAL_PORT_RE = /grandorgue|rtmidi|midi through/i;

// Audyt listy wejść — rzadko (getInputs() nie wycieka klientów seq,
// ale nie ma sensu odświeżać co 5 s; 15 s wystarczy na hot-plug).
const POLL_INTERVAL_MS = 15000;

class MidiInputEngine {
  constructor() {
    /** @type {string[]} */
    this.inputs = [];
    /** @type {Map<string, import('easymidi').Input>} nazwa portu -> otwarty Input */
    this.opened = new Map();
    /** @type {Set<Function>} callbacki zdarzeń (event) => void */
    this.listeners = new Set();
    /**
     * Porty, które MAMY być otwarte (z konfiguracji mapowania). refresh()
     * otwiera je, gdy tylko pojawią się na liście (hot-plug), i zamyka,
     * gdy znikną. Dzięki temu podłączenie Clavinova "po prostu działa".
     * @type {Set<string>}
     */
    this.desired = new Set();
    /**
     * Tryb learn: { input: string, events: Array, startedAt: number } | null
     * events: { note, velocity, channel, type, at }
     */
    this.learn = null;
    this.loadError = easymidi ? null : 'easymidi niezainstalowany/niezbudowany';
    this.pollTimer = null;
    /** Sygnatura sprzętu MIDI z ostatniej enumeracji (do wykrywania hot-plug bez wycieku). */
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

  /** Lista wejść bez portów wirtualnych (GrandOrgue/RtMidi/Midi Through). */
  enumerate() {
    const all = easymidi.getInputs();
    return all.filter((name) => !VIRTUAL_PORT_RE.test(name));
  }

  /** Hot-plug: reenumeracja urządzeń; zamyka porty, które zniknęły, i OTWIRA
   *  te z zestawu `desired`, które pojawiły się na liście (auto-reconnect).
   *
   *  BEZWYCIEKOWE: najpierw sprawdzamy sygnaturę sprzętu przez /proc (nie tworzy
   *  klientów seq). Enumerację easymidi (która WYCIEKA fd) wywołujemy tylko, gdy
   *  sprzęt się realnie zmieniął — nie co 15 s. */
  refresh() {
    if (!easymidi) return;
    const sig = hardwareSignature();
    if (sig === this._hwSig) return; // brak zmiany sprzętu — nie enumeruj, nie wyciekaj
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

    // Zamykamy porty, które zniknęły z listy.
    for (const [name, input] of Array.from(this.opened)) {
      if (!inputs.includes(name)) {
        console.log('[midi-input] port zniknął, zamykam:', name);
        this.closePort(name);
      }
    }
    // Otwieramy porty z `desired`, które są już dostępne (hot-plug reconnect).
    for (const name of this.desired) {
      if (inputs.includes(name) && !this.opened.has(name)) {
        console.log('[midi-input] port dostępny (hot-plug), otwieram:', name);
        this.open(name);
      }
    }
  }

  /** Ustawia zestaw portów, które mają być otwarte (z konfiguracji mapowania).
   *  Natychmiast otwiera te dostępne; resztę otworzy refresh() gdy się pojawią. */
  setDesiredInputs(names) {
    this.desired = new Set(names || []);
    for (const name of this.desired) {
      if (this.inputs.includes(name) && !this.opened.has(name)) this.open(name);
    }
  }

  /** Czy port jest currently otwarty. */
  isOpen(name) {
    return this.opened.has(name);
  }

  /** Otwiera port i zaczyna nasłuchiwać. Zwraca true jeśli OK. */
  open(name) {
    if (!easymidi) return false;
    if (this.opened.has(name)) return true;
    try {
      const input = new easymidi.Input(name);
      // Przepinamy zdarzenia easymidi na nasze eventy + learn.
      input.on('noteon', (msg) => this.handle('noteon', name, msg));
      input.on('noteoff', (msg) => this.handle('noteoff', name, msg));
      input.on('cc', (msg) => this.handle('cc', name, msg));
      input.on('program', (msg) => this.handle('program', name, msg));
      input.on('pitchbend', (msg) => this.handle('pitchbend', name, msg));
      input.on('aftertouch', (msg) => this.handle('aftertouch', name, msg));
      this.opened.set(name, input);
      console.log('[midi-input] nasłuchuję na:', name);
      return true;
    } catch (err) {
      console.warn('[midi-input] nie udało się otworzyć', name, '-', err.message);
      return false;
    }
  }

  /** Zamyka pojedynczy port (zwalnia klienta sequencera). */
  closePort(name) {
    const input = this.opened.get(name);
    if (!input) return;
    try {
      input.close();
    } catch (_) {
      /* ignore */
    }
    this.opened.delete(name);
    // Jeśli to learn-owany port — zatrzymaj learn.
    if (this.learn && this.learn.input === name) this.stopLearn();
  }

  /** Zamyka wszystkie otwarte porty. */
  closeAll() {
    for (const name of Array.from(this.opened.keys())) this.closePort(name);
  }

  /** Subskrypcja zdarzeń: fn(event), event = { input, type, note, velocity, channel, ... } */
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

    // Tryb learn: zapisuj tylko nuty (noteon z velocity>0 / noteoff).
    if (
      this.learn &&
      this.learn.input === inputName &&
      (type === 'noteon' || type === 'noteoff')
    ) {
      // noteon z velocity 0 traktujemy jak noteoff.
      const isOn = type === 'noteon' && msg.velocity > 0;
      this.learn.events.push({
        note: msg.note,
        velocity: msg.velocity,
        channel: msg.channel,
        on: isOn,
        at: event.at,
      });
      // Ogranicz bufor, żeby nie rósł w nieskończoność.
      if (this.learn.events.length > 2000) this.learn.events.splice(0, 500);
    }

    for (const fn of this.listeners) {
      try {
        fn(event);
      } catch (err) {
        console.warn('[midi-input] błąd listenera:', err.message);
      }
    }
  }

  // ---- Tryb learn (wykrywanie nut z urządzenia) ----

  /** Rozpoczyna learn na danym wejściu (otwiera je jeśli trzeba, czyści bufor). */
  startLearn(inputName) {
    if (!this.open(inputName)) return { ok: false, error: 'nie udało się otworzyć portu' };
    this.learn = { input: inputName, events: [], startedAt: Date.now() };
    console.log('[midi-input] learn started na', inputName);
    return { ok: true };
  }

  stopLearn() {
    if (!this.learn) return { ok: true };
    const result = { ok: true, input: this.learn.input, events: this.learn.events };
    this.learn = null;
    console.log('[midi-input] learn stopped, zebrano', result.events.length, 'zdarzeń');
    return result;
  }

  /** Podgląd zebranych zdarzeń learn (bez zatrzymywania). */
  getLearnEvents() {
    return this.learn ? this.learn.events.slice() : [];
  }

  clearLearn() {
    if (this.learn) this.learn.events = [];
  }

  // ---- Cykl życia ----

  startPolling(intervalMs = POLL_INTERVAL_MS) {
    if (this.pollTimer || !easymidi) return;
    this.pollTimer = setInterval(() => this.refresh(), intervalMs);
  }

  status() {
    // Bezwyciekowe odświeżenie: refresh() enumeruje easymidi TYLKO przy zmianie
    // sprzętu (sygnatura /proc), więc wywołanie z API nie wycieka.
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