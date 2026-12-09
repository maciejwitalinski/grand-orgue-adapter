// HTTP server: static UI (Vue build) + organ control API.
// Deliberately free of Electron dependencies — can be run with bare node for testing.

const express = require('express');
const path = require('path');

const VERSION = '1.0.0';

/**
 * @param {object} opts
 * @param {object} opts.organ  konfiguracja organu (organ.json)
 * @param {import('./midi').MidiEngine} opts.midi
 * @param {import('./store').Store} opts.store
 * @param {string} opts.uiDist katalog z zbudowanym UI
 * @param {import('./midi-input').MidiInputEngine} [opts.midiInput] input listening engine
 * @param {import('./mapping').MappingEngine} [opts.mapping] mapping/routing engine
 */
function createServer({ organ, midi, store, uiDist, midiInput, mapping }) {
  const app = express();
  app.use(express.json());

  // CORS: the desktop window (card.html, file:// origin) and the tablet (a
  // different origin on the LAN) must query the API cross-origin. The server
  // is local/trusted -> * + preflight (OPTIONS) handling, otherwise fetch from
  // file:// gets a CORS error instead of JSON.
  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });

  const allKeys = organ.divisions.flatMap((d) => d.stops.map((s) => s.key));
  const allChannels = [0, 1, 2, 3, 4]; // channels to reset (pedal/manuals/stops)

  /**
   * Translates a stop key (from organ.json, e.g. 83) into (note, channel)
   * according to the mapping. When mapping is disabled or the key is not
   * mapped -> fallback (key, 0), i.e. the old behaviour. This way the tablet
   * can keep sending /api/piston with a key, and the app translates it into
   * the mapped note on the stops channel.
   */
  function resolveStop(key) {
    if (mapping) {
      const cfg = mapping.getConfig();
      if (cfg.enabled) {
        const stop = cfg.stops.find((s) => s.stopKey === key);
        if (stop) return { note: stop.note, channel: cfg.channels.stops | 0 };
      }
    }
    return { note: key, channel: 0 };
  }

  app.get('/api/health', (req, res) => {
    res.json({
      ok: true,
      version: VERSION,
      organ: organ.name,
      church: organ.church,
      midi: midi.status(),
    });
  });

  app.get('/api/organ', (req, res) => res.json(organ));

  app.get('/api/presets', (req, res) => res.json(store.getPresets()));

  app.put('/api/presets/:id', (req, res) => {
    const id = String(req.params.id);
    if (!/^[1-8]$/.test(id)) return res.status(400).json({ error: 'preset id must be 1-8' });
    const stops = req.body && req.body.stops;
    if (!Array.isArray(stops)) return res.status(400).json({ error: 'stops (array) required' });
    store.savePreset(id, stops);
    res.json({ status: 'ok' });
  });

  app.patch('/api/piston', (req, res) => {
    const { key, on } = req.body || {};
    if (typeof key !== 'number') return res.status(400).json({ error: 'key (number) required' });
    const { note, channel } = resolveStop(key);
    midi.sendNote(note, !!on, channel);
    res.json({ status: 'ok' });
  });

  app.patch('/api/pistons', (req, res) => {
    const pistons = req.body && req.body.pistons;
    if (!Array.isArray(pistons)) return res.status(400).json({ error: 'pistons (array) required' });
    for (const p of pistons) {
      const { note, channel } = resolveStop(p.key);
      midi.sendNote(note, !!p.on, channel);
    }
    res.json({ status: 'ok' });
  });

  app.patch('/api/reset', (req, res) => {
    midi.reset(allKeys, allChannels);
    res.json({ status: 'ok' });
  });

  app.get('/api/midi/outputs', (req, res) => res.json(midi.status()));

  // ---- INPUT LISTENING (physical keyboards) ----

  app.get('/api/midi/inputs', (req, res) => {
    if (!midiInput) return res.status(501).json({ error: 'midi-input unavailable' });
    res.json(midiInput.status());
  });

  app.post('/api/midi/inputs/open', (req, res) => {
    if (!midiInput) return res.status(501).json({ error: 'midi-input unavailable' });
    const { name } = req.body || {};
    if (!name) return res.status(400).json({ error: 'name required' });
    const ok = midiInput.open(name);
    res.json({ ok, status: midiInput.status() });
  });

  app.post('/api/midi/inputs/close', (req, res) => {
    if (!midiInput) return res.status(501).json({ error: 'midi-input unavailable' });
    const { name } = req.body || {};
    if (!name) return res.status(400).json({ error: 'name required' });
    midiInput.closePort(name);
    res.json({ ok: true, status: midiInput.status() });
  });

  // ---- LEARN MODE (detecting notes from a device) ----

  app.post('/api/mapping/learn/start', (req, res) => {
    if (!midiInput) return res.status(501).json({ error: 'midi-input unavailable' });
    const { input } = req.body || {};
    if (!input) return res.status(400).json({ error: 'input (port name) required' });
    const result = midiInput.startLearn(input);
    res.json(result);
  });

  app.post('/api/mapping/learn/stop', (req, res) => {
    if (!midiInput) return res.status(501).json({ error: 'midi-input unavailable' });
    res.json(midiInput.stopLearn());
  });

  app.get('/api/mapping/learn', (req, res) => {
    if (!midiInput) return res.status(501).json({ error: 'midi-input unavailable' });
    res.json({ events: midiInput.getLearnEvents(), learning: midiInput.status().learning });
  });

  app.delete('/api/mapping/learn', (req, res) => {
    if (!midiInput) return res.status(501).json({ error: 'midi-input unavailable' });
    midiInput.clearLearn();
    res.json({ ok: true });
  });

  // ---- MAPPING / routing ----

  app.get('/api/mapping', (req, res) => {
    if (!mapping) return res.status(501).json({ error: 'mapping unavailable' });
    res.json(mapping.status());
  });

  app.put('/api/mapping', (req, res) => {
    if (!mapping) return res.status(501).json({ error: 'mapping unavailable' });
    const cfg = mapping.setConfig(req.body || {});
    res.json({ status: 'ok', config: cfg });
  });

  app.patch('/api/mapping/enabled', (req, res) => {
    if (!mapping) return res.status(501).json({ error: 'mapping unavailable' });
    const enabled = mapping.setEnabled(!!(req.body && req.body.enabled));
    res.json({ status: 'ok', enabled });
  });

  app.post('/api/mapping/auto-assign', (req, res) => {
    if (!mapping) return res.status(501).json({ error: 'mapping unavailable' });
    const { firstNote, respectKeyboard } = req.body || {};
    const result = mapping.autoAssignStops({ firstNote, respectKeyboard });
    res.json({ status: 'ok', ...result });
  });

  app.get('/api/mapping/collisions', (req, res) => {
    if (!mapping) return res.status(501).json({ error: 'mapping unavailable' });
    res.json(mapping.findCollisions());
  });

  /** Stop toggle from the tablet: { note, on } -> stops channel. */
  app.post('/api/mapping/stop', (req, res) => {
    if (!mapping) return res.status(501).json({ error: 'mapping unavailable' });
    const { note, on } = req.body || {};
    if (typeof note !== 'number') return res.status(400).json({ error: 'note (number) required' });
    mapping.sendStop(note, !!on);
    res.json({ status: 'ok' });
  });

  app.put('/api/settings', (req, res) => {
    const { midiOutput } = req.body || {};
    if (midiOutput !== undefined) {
      store.setSetting('midiOutput', midiOutput);
      midi.reconfigure(); // "auto" / "" / name — recompute the choice via selectOutput()
    }
    res.json({ status: 'ok', settings: store.getSettings() });
  });

  // Static UI + SPA fallback
  app.use(express.static(uiDist));
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api')) return next();
    res.sendFile(path.join(uiDist, 'index.html'));
  });

  return app;
}

module.exports = { createServer, VERSION };