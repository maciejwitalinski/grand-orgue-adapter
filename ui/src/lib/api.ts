import type {
  Collision,
  Health,
  LearnEvent,
  MappingConfig,
  MappingStatus,
  MidiInputStatus,
  MidiStatus,
  Organ,
  PistonState,
  Presets,
} from './types';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error((body as { error?: string }).error || `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  health: () => request<Health>('/api/health'),
  organ: () => request<Organ>('/api/organ'),
  presets: () => request<Presets>('/api/presets'),
  savePreset: (id: string, stops: PistonState[]) =>
    request<{ status: string }>(`/api/presets/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ stops }),
    }),
  setPiston: (key: number, on: boolean) =>
    request<{ status: string }>('/api/piston', {
      method: 'PATCH',
      body: JSON.stringify({ key, on }),
    }),
  setPistons: (pistons: PistonState[]) =>
    request<{ status: string }>('/api/pistons', {
      method: 'PATCH',
      body: JSON.stringify({ pistons }),
    }),
  reset: () =>
    request<{ status: string }>('/api/reset', { method: 'PATCH' }),
  midiOutputs: () => request<MidiStatus>('/api/midi/outputs'),
  saveSettings: (settings: { midiOutput?: string | null }) =>
    request<{ status: string }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    }),

  // ---- Mapowanie MIDI ----
  midiInputs: () => request<MidiInputStatus>('/api/midi/inputs'),
  openMidiInput: (name: string) =>
    request<{ ok: boolean; status: MidiInputStatus }>('/api/midi/inputs/open', {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),
  closeMidiInput: (name: string) =>
    request<{ ok: boolean; status: MidiInputStatus }>('/api/midi/inputs/close', {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),
  startLearn: (input: string) =>
    request<{ ok: boolean; error?: string }>('/api/mapping/learn/start', {
      method: 'POST',
      body: JSON.stringify({ input }),
    }),
  stopLearn: () =>
    request<{ ok: boolean; input?: string; events?: LearnEvent[] }>(
      '/api/mapping/learn/stop',
      { method: 'POST' }
    ),
  getLearn: () =>
    request<{ events: LearnEvent[]; learning: { input: string; count: number } | null }>(
      '/api/mapping/learn'
    ),
  clearLearn: () => request<{ ok: boolean }>('/api/mapping/learn', { method: 'DELETE' }),
  getMapping: () => request<MappingStatus>('/api/mapping'),
  saveMapping: (config: MappingConfig) =>
    request<{ status: string; config: MappingConfig }>('/api/mapping', {
      method: 'PUT',
      body: JSON.stringify(config),
    }),
  setMappingEnabled: (enabled: boolean) =>
    request<{ status: string; enabled: boolean }>('/api/mapping/enabled', {
      method: 'PATCH',
      body: JSON.stringify({ enabled }),
    }),
  autoAssignStops: (opts: { firstNote?: number; respectKeyboard?: boolean }) =>
    request<{ status: string; assignments: unknown[]; unassigned: number }>(
      '/api/mapping/auto-assign',
      { method: 'POST', body: JSON.stringify(opts) }
    ),
  getCollisions: () => request<Collision>('/api/mapping/collisions'),
  sendStop: (note: number, on: boolean) =>
    request<{ status: string }>('/api/mapping/stop', {
      method: 'POST',
      body: JSON.stringify({ note, on }),
    }),
};