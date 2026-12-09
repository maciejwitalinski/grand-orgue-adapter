// Electron main: starts the server (UI + API + MIDI) and shows a server card
// window with the URL + QR code. On a tablet you just open that URL in Chrome.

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

// Window titles follow the system locale (Polish or English).
const IS_PL = app.getLocale().toLowerCase().startsWith('pl');
const TITLE_SERVER = IS_PL ? 'Grand Orgue — serwer' : 'Grand Orgue — server';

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
    title: TITLE_SERVER,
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
      console.warn(`[server] port ${port} busy, trying ${port + 1}...`);
      startServer(port + 1, triesLeft - 1, { store, midi: engine, midiInput: inEngine, mapping: mapEngine });
    } else {
      console.error('[server] error:', err.message);
      app.quit();
    }
  });

  srv.on('listening', async () => {
    const actualPort = srv.address().port;
    const ips = lanAddresses();
    const host = ips[0] || 'localhost';
    const url = `http://${host}:${actualPort}`;
    console.log(`[server] Grand Orgue serving at ${url}`);
    for (const ip of ips.slice(1)) console.log(`[server] alternative: http://${ip}:${actualPort}`);

    if (DEV_URL) {
      // dev mode: the window loads the live Vite UI (HMR), the API server runs alongside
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
    engine.startPolling(); // hot-plug: auto-switch to GrandOrgue when it appears/disappears

    // Physical keyboard listening + mapping routing (Variant B).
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