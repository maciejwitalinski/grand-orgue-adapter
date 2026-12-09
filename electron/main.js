// Electron main: uruchamia serwer (UI + API + MIDI) i pokazuje okienko-serwer
// z adres URL + kod QR. Na tablecie otwierasz ten URL w Chrome.

const { app, BrowserWindow, shell } = require('electron');
const path = require('path');
const os = require('os');
const QRCode = require('qrcode');

const { createServer } = require('./server');
const { MidiEngine } = require('./midi');
const { MidiInputEngine } = require('./midi-input');
const { MappingEngine } = require('./mapping');
const { Store } = require('./store');
const organ = require('./organ.json');

const BASE_PORT = parseInt(process.env.PORT || '3000', 10);
const DEV_URL = process.env.GRAND_ORGUE_DEV_URL || null;

let win = null;
let midi = null;
let midiInput = null;
let mapping = null;

function lanAddresses() {
  const out = [];
  const ifaces = os.networkInterfaces();
  for (const name of Object.keys(ifaces)) {
    for (const iface of ifaces[name] || []) {
      if (iface.family === 'IPv4' && !iface.internal) out.push(iface.address);
    }
  }
  return out;
}

async function openServerCard(url) {
  win = new BrowserWindow({
    width: 620,
    height: 640,
    title: 'Grand Orgue — serwer',
    backgroundColor: '#0b0d10',
    webPreferences: { contextIsolation: true, nodeIntegration: false },
  });

  const qr = await QRCode.toDataURL(url, {
    margin: 1,
    width: 240,
    color: { dark: '#e8e6e1', light: '#0b0d10' },
  });

  await win.loadFile(path.join(__dirname, 'card.html'), { query: { url, qr } });
  win.webContents.setWindowOpenHandler(({ url: target }) => {
    shell.openExternal(target);
    return { action: 'deny' };
  });
  win.on('closed', () => { win = null; });
}

function startServer(port, triesLeft, { store, midi: engine, midiInput: inEngine, mapping: mapEngine }) {
  midi = engine;
  midiInput = inEngine;
  mapping = mapEngine;
  const uiDist = path.join(__dirname, '..', 'ui', 'dist');
  const server = createServer({ organ, midi, store, uiDist, midiInput, mapping });

  const srv = server.listen(port, '0.0.0.0');

  srv.on('error', (err) => {
    if (err.code === 'EADDRINUSE' && triesLeft > 0) {
      console.warn(`[server] port ${port} zajęty, próbuję ${port + 1}...`);
      startServer(port + 1, triesLeft - 1, { store, midi: engine, midiInput: inEngine, mapping: mapEngine });
    } else {
      console.error('[server] błąd:', err.message);
      app.quit();
    }
  });

  srv.on('listening', async () => {
    const actualPort = srv.address().port;
    const ips = lanAddresses();
    const host = ips[0] || 'localhost';
    const url = `http://${host}:${actualPort}`;
    console.log(`[server] Grand Orgue serwuje pod ${url}`);
    for (const ip of ips.slice(1)) console.log(`[server] alternative: http://${ip}:${actualPort}`);

    if (DEV_URL) {
      // tryb dev: okienko ładuje żywe UI z Vite (HMR), serwer API działa obok
      win = new BrowserWindow({
        width: 1280,
        height: 860,
        title: 'Grand Orgue (dev)',
        backgroundColor: '#0b0d10',
        webPreferences: { contextIsolation: true, nodeIntegration: false },
      });
      await win.loadURL(DEV_URL);
      win.webContents.setWindowOpenHandler(({ url: target }) => {
        shell.openExternal(target);
        return { action: 'deny' };
      });
      win.on('closed', () => { win = null; });
    } else {
      await openServerCard(url);
    }
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  app.whenReady().then(() => {
    const store = new Store(process.env.GRAND_ORGUE_DATA_DIR || app.getPath('userData'));
    const engine = new MidiEngine(store);
    engine.startPolling(); // hot-plug: auto-przełączanie na GrandOrgue gdy pojawi się/zniknie

    // Nasłuch fizycznych klawiatur + routing mapowania (Wariant B).
    const inEngine = new MidiInputEngine();
    inEngine.startPolling();
    const mapEngine = new MappingEngine(store, engine, inEngine, organ);

    startServer(BASE_PORT, 10, { store, midi: engine, midiInput: inEngine, mapping: mapEngine });
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        startServer(BASE_PORT, 10, { store, midi: engine, midiInput: inEngine, mapping: mapEngine });
      }
    });
  });

  app.on('before-quit', () => {
    if (mapping) mapping.dispose();
    if (midiInput) midiInput.dispose();
    if (midi) midi.dispose();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}