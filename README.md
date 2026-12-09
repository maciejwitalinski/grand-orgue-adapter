# Grand Orgue

Organ pipe control (Skrzatusz) as an Electron application: **a single app
serves both the Vue UI and the MIDI backend** for GrandOrgue. There is no
mobile app on the tablet — you just open a URL in Chrome and the interface
works.

![Desktop app](app.png)
![Tablet UI](tablet.png)

Replaces two older projects:
- `go/grandOrgueMobile` (Ionic/Capacitor — UI)
- `go/services` (Express + easymidi — "GOadapter")

## Architecture

```
+--------------------------- organ machine -------------------------------+
|  Electron                                                               |
|   +-- main.js        server window: URL + QR + status                   |
|   +-- server.js      Express: static UI (ui/dist) + /api/* endpoints    |
|   +-- midi.js        easymidi -> note-on/off to GrandOrgue's port       |
|   +-- midi-input.js  listens to MIDI keyboards (learn / route)          |
|   +-- mapping.js     MIDI hub: maps notes, routes per division          |
|   +-- store.js       presets + settings (JSON files in userData)        |
+--------------------------------------------------------------------------+
            |  http://<machine-ip>:3000
            v
   Tablet / laptop -> Chrome -> same UI
```

- The UI calls relative `/api/*` paths — zero IP configuration, zero CORS.
- Presets (`Preset 1`…`Preset 8`) are stored **server-side** (`presets.json` in
  the data directory), so they are shared across all devices.
- If there is no MIDI output (or the native module failed to build), the app
  runs in **demo mode**: the API and UI work, but nothing is sent to the organ.

## Running

```bash
npm install        # also tries to rebuild easymidi for Electron
npm run build      # builds the UI (vue + vite -> ui/dist)
npm start          # Electron: server + window with URL and QR
```

Then on the tablet: Chrome -> the address shown in the window (or the QR code).

### Dev mode (HMR)

```bash
npm run dev        # Vite (5173) + Electron loading the live UI
```

Vite proxies `/api` to the server (port 3000).

### Port

Defaults to `3000` (like the old GOadapter). To change: `PORT=8080 npm start`.
If the port is busy, the app tries the next ones (+1…+10) and logs the final URL.

## MIDI

The backend sends `noteon` with velocity 100 (on) / 0 (off) — the same contract
as the old `go/services`, so GrandOrgue recognizes the control without changes.

### MIDI mapping (hub mode)

The app can act as a **MIDI hub / translator**: it listens to your MIDI
keyboards (e.g. a Clavinova and a separate pedal keyboard) and forwards the
notes to GrandOrgue on **per-division channels**:

| Division     | Channel (0-based) | GrandOrgue (1-based) |
|--------------|-------------------|----------------------|
| Pedal        | 0                 | 1                    |
| Manual I     | 1                 | 2                    |
| Manual II    | 2                 | 3                    |
| Stop control | 4                 | 5                    |

- **Stop control** — toggling a stop in the UI sends a note on the stops
  channel; GrandOrgue receives it as a drawstop change (see below).
- **Learn mode** — in the mapping dialog you can learn incoming notes: press a
  key on your keyboard and the app assigns it to a division or stop.
- Mappings and channel assignments live in `settings.json` and are exposed via
  `/api/mapping`.

### GrandOrgue setup (stop control)

For stop toggles to work, GrandOrgue must receive the notes as drawstop
changes. In the Skrzatusz set the `[StopXXX]` entries are read-only
`Function=And` logic gates that ignore MIDI — the actual toggleable drawstops
are the `[SwitchXXX]` entries. The MIDI receive patterns therefore have to be
assigned to the `[SwitchXXX]` sections of GrandOrgue's CMB config file (one
"Note" event per drawstop, on the stops channel). See
`notes/midi-mapping-research.md` for the full reverse-engineering notes.

### Automatic detection (hot-plug)

The MIDI engine re-enumerates devices every 5 s and switches to the right one
automatically when GrandOrgue (or a USB interface) **appears or disappears** —
without restarting the app. Selection order: manual setting → first output
containing "GrandOrgue" → first available. You can also force an output in
**Settings** (⚙ in the UI): `Automatic` / `Disabled (demo)` / a specific device
— saved in `settings.json`.

### Building the native module (easymidi → @julusian/midi)

`easymidi` is a wrapper around the native `@julusian/midi`. Prebuilds usually
suffice; if not — `npm run rebuild` (electron-rebuild).

- **Windows / macOS**: usually works out of the box (prebuilds or MSVC/Xcode).
- **Linux**: building from source requires ALSA headers:
  - Debian/Ubuntu: `sudo apt install libasound2-dev build-essential python3`
  - Fedora/RHEL: `sudo dnf install alsa-lib-devel gcc-c++ make python3`

Without this (or on a machine without MIDI), the app runs in **demo mode**: the
whole API and UI work, but nothing is sent to the organ. In demo mode you can
freely develop and test the interface.

## Organ data

`electron/organ.json` — definition of the manuals and stops (name, MIDI key
number, pipe sprite). Adding a manual = adding an entry in `divisions`. Pipe
sprites live in `ui/public/pipes/` (cut from the mockup); each stop can point
to any of them via the `pipe` field.

## Presets

- 8 presets, named `Preset 1`…`Preset 8`.
- Clicking a preset = loading its registration onto the organ.
- Changing any stop automatically saves to the current preset (debounce 500 ms)
  — like in the old app, only server-side.
- The trash icon at the bottom = disengage all stops (old `/api/reset`).
- "All voices" = master switch (everything on/off).

## Troubleshooting

### `FATAL:setuid_sandbox_host.cc` / "chrome-sandbox is not configured correctly"

Electron requires the `chrome-sandbox` helper with SUID bits (root, mode 4755).
When installed via npm it doesn't have them — without it Electron aborts. Two
ways out:

1. **`--no-sandbox` (already in the `start`/`dev` scripts)** — works right away,
   without root. For this tool (local UI, LAN only, no external content) this is
   an acceptable trade-off.
2. **Proper sandbox (one-time, requires sudo):**
   ```bash
   npm run setup-sandbox
   # = sudo chown root:root node_modules/electron/dist/chrome-sandbox
   # = sudo chmod 4755            node_modules/electron/dist/chrome-sandbox
   ```
   Then you can remove `--no-sandbox` from the scripts. Note: the SUID bits
   disappear on every `node_modules` reinstall — you have to repeat it.

### `node-gyp failed to rebuild '@julusian/midi'` during `npm install`

This doesn't block the app — postinstall catches the error and the app runs in
demo mode. Full MIDI on Linux requires ALSA headers (see the MIDI section).

### `gl_surface` / `IBUS` / `radv Vulkan` warnings at startup

Harmless graphics-environment / DBus messages — they are not errors.

## Structure

```
electron/
  main.js         Electron main: server + server window (URL + QR)
  server.js       Express: UI + API (no Electron dependency, for testing)
  midi.js         easymidi wrapper + demo mode
  midi-input.js   MIDI keyboard input (learn / route)
  mapping.js      MIDI hub: note mapping + per-division routing
  store.js        presets / settings (JSON in userData)
  organ.json      organ configuration (Skrzatusz)
  card.html       server window
ui/
  src/            Vue 3 + Vite + TypeScript
  public/         pipe and icon sprites (cut from design.png)
```