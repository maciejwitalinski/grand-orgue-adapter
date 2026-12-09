export interface Stop {
  name: string;
  key: number;
  pipe?: string;
}

export interface Division {
  id: string;
  name: string;
  subtitle: string;
  icon?: string;
  stops: Stop[];
}

export interface Organ {
  name: string;
  church: string;
  divisions: Division[];
}

export interface PistonState {
  key: number;
  on: boolean;
}

export type Presets = Record<string, PistonState[] | undefined>;

export interface MidiStatus {
  available: boolean;
  demo: boolean;
  output: string | null;
  setting: string;
  outputs: string[];
  error: string | null;
}

export interface Health {
  ok: boolean;
  version: string;
  organ: string;
  church: string;
  midi: MidiStatus;
}

// ---- Mapowanie MIDI (Wariant B: appka jako hub/translator) ----

export interface MidiInputStatus {
  available: boolean;
  demo: boolean;
  inputs: string[];
  opened: string[];
  learning: { input: string; count: number } | null;
  error: string | null;
}

export type DivisionRole = 'pedal' | 'manualI' | 'manualII';

export interface MappingInput {
  id: string;
  name: string; // nazwa portu MIDI
  label: string; // przyjazna nazwa (np. "Clavinova")
  role: DivisionRole;
  channel?: number; // nadpisanie kanału (domyślnie z channels[role])
  transpose: number;
  lowNote: number;
  highNote: number;
  stopControl?: boolean; // czy nuty z tego wejścia mogą przełączać stopy
}

export interface MappingStop {
  note: number;
  stopKey: number;
  label: string;
  division: string;
}

export interface MappingConfig {
  version: number;
  enabled: boolean;
  channels: Record<DivisionRole | 'stops', number>;
  inputs: MappingInput[];
  stops: MappingStop[];
}

export interface Collision {
  hard: Array<{ note: number; stops: string[] }>;
  soft: Array<{ note: number; stop: string; range: string }>;
}

export interface MappingStatus extends MappingConfig {
  collisions: Collision;
  stats: { notesForwarded: number; stopsSent: number; errors: number };
}

export interface LearnEvent {
  note: number;
  velocity: number;
  channel: number;
  on: boolean;
  at: number;
}