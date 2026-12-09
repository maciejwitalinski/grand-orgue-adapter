// Lightweight i18n: Polish + English, auto-detected from the browser/system
// locale (pl* -> Polish, anything else -> English). No external dependencies:
// a reactive ref plus a t() function is all this small app needs.

import { ref } from 'vue';

export type Locale = 'pl' | 'en';

type PluralForms = { one: string; few: string; many: string };
type DictValue = string | PluralForms;

const en: Record<string, DictValue> = {
  'app.subtitle': 'Organ stop control',
  'app.loading': 'Loading…',
  'app.loadError': 'Could not connect to server: {{error}}',

  'header.connected': 'Connected',
  'header.disconnected': 'Disconnected',
  'header.midiTooltip': 'MIDI: {{output}}',
  'header.demoTooltip': 'Demo mode — no MIDI output',
  'header.mapping': 'MIDI Mapping',
  'header.settings': 'Settings',

  'presets.label': 'Presets',
  'presets.preset': 'Preset {{id}}',
  'presets.allVoices': 'All voices',
  'presets.turnOffAll': 'Turn everything off',
  'presets.currentState': 'Current state',
  'presets.activeStops': '{{active}} / {{total}} stops active',

  'settings.title': 'Settings',
  'settings.midiOutput': 'MIDI output (GrandOrgue)',
  'settings.auto': 'Automatic (GrandOrgue)',
  'settings.disabled': 'Disabled (demo mode)',
  'settings.activeOutput': 'Active output: {{output}}',
  'settings.moduleError': 'MIDI module unavailable: {{error}}',
  'settings.noOutput':
    'No MIDI output — the app is running in demo mode (no sound).',
  'settings.saved': 'Saved',
  'settings.saving': 'Saving…',
  'settings.save': 'Save',
  'settings.language': 'Language',
  'settings.langAuto': 'Auto (system language)',
  'settings.langPl': 'Polski',
  'settings.langEn': 'English',

  'mapping.title': 'MIDI Mapping',
  'mapping.loading': 'Loading…',
  'mapping.learnFailed': 'Could not start listening',
  'mapping.routing': 'Routing',
  'mapping.enabled': 'ON',
  'mapping.disabled': 'OFF',
  'mapping.routingHint':
    'The app listens to your keyboards and forwards notes to GrandOrgue on the division channels. GrandOrgue must have MIDI receivers configured on those channels.',
  'mapping.chPedal': 'Pedal',
  'mapping.chManualI': 'Manual I',
  'mapping.chManualII': 'Manual II',
  'mapping.chStops': 'Stops (Stop-Changes)',
  'mapping.stats':
    'Notes forwarded: {{notes}} · Stops: {{stops}} · Errors: {{errors}}',
  'mapping.inputsTitle': 'MIDI inputs (keyboards)',
  'mapping.noInputs':
    'No MIDI inputs detected. Connect your keyboards and refresh.',
  'mapping.badgeOpen': 'open',
  'mapping.close': 'Close',
  'mapping.open': 'Open',
  'mapping.learn': 'Learn',
  'mapping.learnRecordOn': 'Play notes on:',
  'mapping.learnEvents': { one: 'event', few: 'events', many: 'events' },
  'mapping.learnRange': 'Range: {{min}}–{{max}} ({{count}} unique)',
  'mapping.learnWaiting': 'Waiting for notes…',
  'mapping.learnNamePlaceholder': 'Name (e.g. Clavinova)',
  'mapping.cancel': 'Cancel',
  'mapping.addToMapping': 'Add to mapping',
  'mapping.keyboardMapping': 'Keyboard mapping',
  'mapping.noMappedInputs':
    'No mapped inputs. Use "Learn" to add a keyboard.',
  'mapping.remove': 'Remove',
  'mapping.transpose': 'transpose',
  'mapping.from': 'from',
  'mapping.to': 'to',
  'mapping.stops': 'stops',
  'mapping.stopMapping': 'Stop mapping',
  'mapping.fromNote': 'from note',
  'mapping.avoidKeyboardRanges': 'avoid keyboard ranges',
  'mapping.autoAssign': 'Auto-assign',
  'mapping.hardCollisions':
    'Hard collisions (two stops on the same note):',
  'mapping.noteLabel': 'note {{note}}',
  'mapping.softCollisions':
    'Stop notes fall inside keyboard ranges (risk when sharing a channel):',
  'mapping.noStopMapping': 'No stop mapping yet. Click "Auto-assign".',
  'mapping.rolePedal': 'Pedal',
  'mapping.roleManualI': 'Manual I',
  'mapping.roleManualII': 'Manual II',
};

const pl: Record<string, DictValue> = {
  'app.subtitle': 'Sterowanie piszczałek',
  'app.loading': 'Ładowanie…',
  'app.loadError': 'Nie udało się połączyć z serwerem: {{error}}',

  'header.connected': 'Połączono',
  'header.disconnected': 'Rozłączono',
  'header.midiTooltip': 'MIDI: {{output}}',
  'header.demoTooltip': 'Tryb demo — brak wyjścia MIDI',
  'header.mapping': 'Mapowanie MIDI',
  'header.settings': 'Ustawienia',

  'presets.label': 'Presety',
  'presets.preset': 'Preset {{id}}',
  'presets.allVoices': 'Wszystkie głosy',
  'presets.turnOffAll': 'Wyłącz wszystko',
  'presets.currentState': 'Stan bieżący',
  'presets.activeStops': '{{active}} / {{total}} piszczałek aktywnych',

  'settings.title': 'Ustawienia',
  'settings.midiOutput': 'Wyjście MIDI (GrandOrgue)',
  'settings.auto': 'Automatycznie (GrandOrgue)',
  'settings.disabled': 'Wyłączone (tryb demo)',
  'settings.activeOutput': 'Aktywne wyjście: {{output}}',
  'settings.moduleError': 'Moduł MIDI niedostępny: {{error}}',
  'settings.noOutput':
    'Brak wyjścia MIDI — aplikacja działa w trybie demo (bez dźwięku).',
  'settings.saved': 'Zapisano',
  'settings.saving': 'Zapisywanie…',
  'settings.save': 'Zapisz',
  'settings.language': 'Język',
  'settings.langAuto': 'Auto (język systemowy)',
  'settings.langPl': 'Polski',
  'settings.langEn': 'English',

  'mapping.title': 'Mapowanie MIDI',
  'mapping.loading': 'Ładowanie…',
  'mapping.learnFailed': 'Nie udało się uruchomić nasłuchu',
  'mapping.routing': 'Routing',
  'mapping.enabled': 'WŁĄCZONY',
  'mapping.disabled': 'WYŁĄCZONY',
  'mapping.routingHint':
    'Appka nasłuchuje klawiatur i przekazuje nuty do GrandOrgue na kanałach dywizji. GrandOrgue musi mieć skonfigurowane odbiory MIDI na tych kanałach.',
  'mapping.chPedal': 'Pedał',
  'mapping.chManualI': 'Manuał I',
  'mapping.chManualII': 'Manuał II',
  'mapping.chStops': 'Stopy (Stop-Changes)',
  'mapping.stats':
    'Przekazane nuty: {{notes}} · Stopy: {{stops}} · Błędy: {{errors}}',
  'mapping.inputsTitle': 'Wejścia MIDI (klawiatury)',
  'mapping.noInputs':
    'Brak wykrytych wejść MIDI. Podłącz klawiatury i odśwież.',
  'mapping.badgeOpen': 'otwarte',
  'mapping.close': 'Zamknij',
  'mapping.open': 'Otwórz',
  'mapping.learn': 'Ucz się',
  'mapping.learnRecordOn': 'Nagraj nuty na:',
  'mapping.learnEvents': { one: 'zdarzenie', few: 'zdarzenia', many: 'zdarzeń' },
  'mapping.learnRange': 'Zakres: {{min}}–{{max}} ({{count}} unikalnych)',
  'mapping.learnWaiting': 'Czekam na nuty…',
  'mapping.learnNamePlaceholder': 'Nazwa (np. Clavinova)',
  'mapping.cancel': 'Anuluj',
  'mapping.addToMapping': 'Dodaj do mapowania',
  'mapping.keyboardMapping': 'Mapowanie klawiatur',
  'mapping.noMappedInputs':
    'Brak zmapowanych wejść. Użyj „Ucz się”, żeby dodać klawiaturę.',
  'mapping.remove': 'Usuń',
  'mapping.transpose': 'transpose',
  'mapping.from': 'od',
  'mapping.to': 'do',
  'mapping.stops': 'stopy',
  'mapping.stopMapping': 'Mapowanie stopów',
  'mapping.fromNote': 'od nuty',
  'mapping.avoidKeyboardRanges': 'unikaj zakresów klawiatur',
  'mapping.autoAssign': 'Auto-przypisz',
  'mapping.hardCollisions':
    'Kolizje twarde (dwa stopy na tej same nucie):',
  'mapping.noteLabel': 'nuta {{note}}',
  'mapping.softCollisions':
    'Nuty stopów w zakresach klawiatur (ryzyko przy wspólnym kanale):',
  'mapping.noStopMapping': 'Brak mapowania stopów. Kliknij „Auto-przypisz”.',
  'mapping.rolePedal': 'Pedał',
  'mapping.roleManualI': 'Manuał I',
  'mapping.roleManualII': 'Manuał II',
};

const dictionaries: Record<Locale, Record<string, DictValue>> = { en, pl };

function detectLocale(): Locale {
  const lang =
    (typeof navigator !== 'undefined' && navigator.language) || 'en';
  return lang.toLowerCase().startsWith('pl') ? 'pl' : 'en';
}

export type LocaleSetting = 'auto' | Locale;

const LOCALE_STORAGE_KEY = 'grandOrgueLocale';

function loadStoredLocale(): LocaleSetting {
  try {
    const v = localStorage.getItem(LOCALE_STORAGE_KEY);
    if (v === 'pl' || v === 'en') return v;
  } catch (_) {
    /* private mode / storage unavailable */
  }
  return 'auto';
}

/** User's language preference: 'auto' (system) or an explicit locale. */
export const localeSetting = ref<LocaleSetting>(loadStoredLocale());

export const locale = ref<Locale>(
  localeSetting.value === 'auto' ? detectLocale() : localeSetting.value
);

/** Applies a language preference immediately and persists it. */
export function setLocaleSetting(value: LocaleSetting) {
  localeSetting.value = value;
  try {
    localStorage.setItem(LOCALE_STORAGE_KEY, value);
  } catch (_) {
    /* ignore */
  }
  locale.value = value === 'auto' ? detectLocale() : value;
  if (typeof document !== 'undefined') {
    document.documentElement.lang = locale.value;
  }
}

function interpolate(
  s: string,
  params?: Record<string, string | number>
): string {
  if (!params) return s;
  return s.replace(/\{\{(\w+)\}\}/g, (_, k) =>
    k in params ? String(params[k]) : `{{${k}}}`
  );
}

// Polish plural rules: 1 -> one; 2-4 (except 12-14) -> few; otherwise many.
function polishPlural(n: number, forms: PluralForms): string {
  if (n === 1) return forms.one;
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 >= 2 && mod10 <= 4 && !(mod100 >= 12 && mod100 <= 14))
    return forms.few;
  return forms.many;
}

export function t(
  key: string,
  params?: Record<string, string | number>
): string {
  const value = dictionaries[locale.value][key] ?? en[key] ?? key;
  if (typeof value === 'object') {
    const count = Number(params?.count ?? 0);
    return locale.value === 'pl'
      ? polishPlural(count, value)
      : count === 1
        ? value.one
        : value.many;
  }
  return interpolate(value, params);
}

// Display names for organ divisions stored in organ.json (data describing a
// real instrument). Unknown names pass through unchanged.
const DIVISION_NAMES: Record<string, Record<Locale, string>> = {
  'Manuał I': { pl: 'Manuał I', en: 'Manual I' },
  'Manuał II': { pl: 'Manuał II', en: 'Manual II' },
  Pedał: { pl: 'Pedał', en: 'Pedal' },
  Koppler: { pl: 'Koppler', en: 'Couplers' },
};

export function divisionName(name: string): string {
  return DIVISION_NAMES[name]?.[locale.value] ?? name;
}