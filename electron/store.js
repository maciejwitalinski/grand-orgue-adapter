// Persistence: presets and settings as JSON files in the app data directory
// (app.getPath('userData') in Electron, or an env-provided directory for tests).

const fs = require('fs');
const path = require('path');

const PRESET_IDS = ['1', '2', '3', '4', '5', '6', '7', '8'];

class Store {
  /** @param {string} dataDir */
  constructor(dataDir) {
    this.dir = dataDir;
    fs.mkdirSync(this.dir, { recursive: true });
    this.presetsFile = path.join(this.dir, 'presets.json');
    this.settingsFile = path.join(this.dir, 'settings.json');
    this.mappingFile = path.join(this.dir, 'mapping.json');
  }

  readJSON(file, fallback) {
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (_) {
      return fallback;
    }
  }

  writeJSON(file, data) {
    fs.writeFileSync(file, JSON.stringify(data, null, 2));
  }

  /** @returns {Record<string, Array<{key:number,on:boolean}> | undefined>} */
  getPresets() {
    const all = this.readJSON(this.presetsFile, {});
    const out = {};
    for (const id of PRESET_IDS) {
      if (Array.isArray(all[id])) out[id] = all[id];
    }
    return out;
  }

  savePreset(id, stops) {
    const all = this.readJSON(this.presetsFile, {});
    all[id] = stops;
    this.writeJSON(this.presetsFile, all);
  }

  getSettings() {
    return this.readJSON(this.settingsFile, {});
  }

  getSetting(key) {
    return this.getSettings()[key];
  }

  setSetting(key, value) {
    const s = this.getSettings();
    s[key] = value;
    this.writeJSON(this.settingsFile, s);
  }

  /** MIDI mapping configuration (Variant B). Returns null if absent. */
  getMapping() {
    try {
      return JSON.parse(fs.readFileSync(this.mappingFile, 'utf8'));
    } catch (_) {
      return null;
    }
  }

  saveMapping(mapping) {
    this.writeJSON(this.mappingFile, mapping);
  }
}

module.exports = { Store, PRESET_IDS };