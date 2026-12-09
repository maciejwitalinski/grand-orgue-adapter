# Grand Orgue

Sterowanie piszczałkami organu (Skrzatusz) jako aplikacja
Electron: **jedna aplikacja serwuje UI (Vue) i backend MIDI** do programu
GrandOrgue. Na tablecie nie ma żadnej aplikacji mobilnej — otwierasz adres URL
w Chrome i działa interfejs.

Zastępuje dwa stare projekty:
- `go/grandOrgueMobile` (Ionic/Capacitor — UI)
- `go/services` (Express + easymidi — "GOadapter")

## Architektura

```
+--------------------------- maszyna z organem ---------------------------+
|  Electron                                                               |
|   +-- main.js   okienko-serwer: URL + QR + status                       |
|   +-- server.js Express: statyczny UI (ui/dist) + API /api/*            |
|   +-- midi.js   easymidi -> note-on/off do wirtualnego portu GrandOrgue |
|   +-- store.js  presety + ustawienia (pliki JSON w userData)            |
+--------------------------------------------------------------------------+
            |  http://<ip-maszyny>:3000
            v
   Tablet / laptop -> Chrome -> ten sam UI
```

- UI woła względne ścieżki `/api/*` — zero konfiguracji IP, zero CORS.
- Presety (`Preset 1`…`Preset 8`) trzymane są **po stronie serwera**
  (`presets.json` w katalogu danych), więc są wspólne dla wszystkich urządzeń.
- Gdy brak wyjścia MIDI (lub moduł natywny się nie zbudował), aplikacja działa
  w **trybie demo**: API i UI działają, tylko nic nie jest wysyłane do organu.

## Uruchomienie

```bash
npm install        # też próbuje przebudować easymidi pod Electrona
npm run build      # buduje UI (vue + vite -> ui/dist)
npm start          # Electron: serwer + okienko z adresem URL i QR
```

Potem na tablecie: Chrome -> adres z okienka (albo kod QR).

### Tryb dev (HMR)

```bash
npm run dev        # Vite (5173) + Electron ładujący żywe UI
```

Vite proxy'uje `/api` na serwer (port 3000).

### Port

Domyślnie `3000` (jak stary GOadapter). Zmiana: `PORT=8080 npm start`.
Jeśli port jest zajęty, aplikacja próbuje kolejnych (+1…+10) i loguje finalny URL.

## MIDI

Backend wysyła `noteon` z velocity 100 (włącz) / 0 (wyłącz) na kanale 0 —
dokładnie ten sam kontrakt co stary `go/services`, więc GrandOrgue rozpoznaje
sterowanie bez zmian.

### Automatyczne wykrywanie (hot-plug)

Silnik MIDI co 5 s reenumeruje urządzenia i sam przełącza się na właściwe,
gdy GrandOrgue (lub interfejs USB) **pojawi się albo zniknie** — bez restartu
aplikacji. Kolejność wyboru: ustawienie ręczne → pierwsze wyjście containing
"GrandOrgue" → pierwsze dostępne. Wyjście można też wymusić w **Ustawieniach**
(⚙ w UI): `Automatycznie` / `Wyłączone (demo)` / konkretne urządzenie —
zapisywane w `settings.json`.

### Budowa modułu natywnego (easymidi → @julusian/midi)

`easymidi` to wrapper nad natywnym `@julusian/midi`. Zwykle wystarczą
prebuildy; jeśli nie — `npm run rebuild` (electron-rebuild).

- **Windows / macOS**: zwykle działa od razu (prebuildy lub MSVC/Xcode).
- **Linux**: budowa ze źródeł wymaga nagłówków ALSA:
  - Debian/Ubuntu: `sudo apt install libasound2-dev build-essential python3`
  - Fedora/RHEL: `sudo dnf install alsa-lib-devel gcc-c++ make python3`

Bez tego (lub na maszynie bez MIDI) aplikacja działa w **trybie demo**: całe
API i UI działają, tylko nic nie jest wysyłane do organu. W trybie demo można
swobodnie rozwijać i testować interfejs.

## Dane organu

`electron/organ.json` — definicja manuałów i piszczałek (nazwa, numer klawisza
MIDI, sprite piszczałki). Dodanie manuału = dodanie wpisu w `divisions`.
Sprite'y piszczałek leżą w `ui/public/pipes/` (wycięte z mockupu); każdy stop
może wskazywać dowolny via pole `pipe`.

## Presety

- 8 presetów, nazwy `Preset 1`…`Preset 8`.
- Kliknięcie presetu = wgranie jego rejestracji na organ.
- Zmiana dowolnego głosu automatycznie zapisuje się do bieżącego presetu
  (debounce 500 ms) — jak w starej aplikacji, tylko serwerowo.
- Kosz na dole = wyłączenie wszystkich piszczałek (stary `/api/reset`).
- "Wszystkie głosy" = master switch (wszystko on/off).

## Rozwiązywanie problemów

### `FATAL:setuid_sandbox_host.cc` / „chrome-sandbox is not configured correctly"

Electron wymaga helpera `chrome-sandbox` z bitami SUID (root, tryb 4755).
Przy instalacji przez npm nie jest — bez tego Electron abortuje. Dwa wyjścia:

1. **`--no-sandbox` (już w skryptach `start`/`dev`)** — działa od razu, bez roota.
   Dla tego narzędzia (lokalne UI, tylko LAN, brak treści z zewnątrz) to
   akceptowalny kompromis.
2. **Poprawny sandbox (jednorazowo, wymaga sudo):**
   ```bash
   npm run setup-sandbox
   # = sudo chown root:root node_modules/electron/dist/chrome-sandbox
   # = sudo chmod 4755            node_modules/electron/dist/chrome-sandbox
   ```
   Potem możesz usunąć `--no-sandbox` ze skryptów. Uwaga: bity SUID znikają
   przy każdej reinstalacji `node_modules` — trzeba powtórzyć.

### `node-gyp failed to rebuild '@julusian/midi'` przy `npm install`

To nie blokuje aplikacji — postinstall łapie błąd i aplikacja działa w trybie
demo. Pełne MIDI na Linuksie wymaga nagłówków ALSA (patsekcja MIDI wyżej).

### Ostrzeżenia `gl_surface` / `IBUS` / `radv Vulkan` przy starcie

Nieszkodliwe komunikaty środowiska graficznego/DBus — nie są błędami.

## Struktura

```
electron/
  main.js      Electron main: serwer + okienko-serwer (URL + QR)
  server.js    Express: UI + API (bez zależności od Electrona, do testów)
  midi.js      easymidi wrapper + tryb demo
  store.js     presety/ustawienia (JSON w userData)
  organ.json   konfiguracja organu (Skrzatusz)
  card.html    okienko-serwer
ui/
  src/         Vue 3 + Vite + TypeScript
  public/      sprite'y piszczałek i ikon (wycięte z design.png)
```