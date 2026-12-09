<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { api } from '../lib/api';
import { t } from '../lib/i18n';
import type {
  DivisionRole,
  LearnEvent,
  MappingInput,
  MappingStatus,
  MidiInputStatus,
} from '../lib/types';

defineEmits<{ (e: 'close'): void }>();

const ROLE_LABELS = computed<Record<DivisionRole, string>>(() => ({
  pedal: t('mapping.rolePedal'),
  manualI: t('mapping.roleManualI'),
  manualII: t('mapping.roleManualII'),
}));

const mapping = ref<MappingStatus | null>(null);
const inputs = ref<MidiInputStatus | null>(null);
const loadError = ref<string | null>(null);

// --- learn ---
const learnInput = ref<string | null>(null);
const learnEvents = ref<LearnEvent[]>([]);
const newLabel = ref('');
const newRole = ref<DivisionRole>('manualI');

// --- auto-assign ---
const firstNote = ref(60);
const respectKeyboard = ref(true);

let learnTimer: ReturnType<typeof setInterval> | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;

const CHANNEL_LABELS = computed<Array<{ key: 'pedal' | 'manualI' | 'manualII' | 'stops'; label: string }>>(() => [
  { key: 'pedal', label: t('mapping.chPedal') },
  { key: 'manualI', label: t('mapping.chManualI') },
  { key: 'manualII', label: t('mapping.chManualII') },
  { key: 'stops', label: t('mapping.chStops') },
]);

const learnRange = computed(() => {
  const notes = learnEvents.value.filter((e) => e.on).map((e) => e.note);
  if (!notes.length) return null;
  return { min: Math.min(...notes), max: Math.max(...notes), count: new Set(notes).size };
});

const collisions = computed(() => {
  // Computed locally for instant feedback (same logic as the backend).
  const hard: Array<{ note: number; stops: string[] }> = [];
  const soft: Array<{ note: number; stop: string; range: string }> = [];
  if (!mapping.value) return { hard, soft };
  const seen = new Map<number, string>();
  const ranges = mapping.value.inputs
    .filter((i) => typeof i.lowNote === 'number' && typeof i.highNote === 'number')
    .map((i) => ({
      input: i.label || i.name,
      low: Math.min(i.lowNote, i.highNote),
      high: Math.max(i.lowNote, i.highNote),
    }));
  for (const s of mapping.value.stops) {
    if (seen.has(s.note)) hard.push({ note: s.note, stops: [seen.get(s.note)!, s.label] });
    else seen.set(s.note, s.label);
    for (const r of ranges) {
      if (s.note >= r.low && s.note <= r.high) soft.push({ note: s.note, stop: s.label, range: r.input });
    }
  }
  return { hard, soft };
});

function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    if (!mapping.value) return;
    try {
      await api.saveMapping(mapping.value);
    } catch (_) {
      /* ignore */
    }
  }, 400);
}

async function load() {
  try {
    const [m, i] = await Promise.all([api.getMapping(), api.midiInputs()]);
    mapping.value = m;
    inputs.value = i;
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : String(err);
  }
}

async function toggleEnabled() {
  if (!mapping.value) return;
  mapping.value.enabled = !mapping.value.enabled;
  scheduleSave();
}

async function toggleInputPort(name: string) {
  try {
    const res = inputs.value?.opened.includes(name)
      ? await api.closeMidiInput(name)
      : await api.openMidiInput(name);
    inputs.value = res.status;
  } catch (_) {
    /* ignore */
  }
}

// --- learn flow ---
async function startLearn(name: string) {
  const res = await api.startLearn(name);
  if (!res.ok) {
    loadError.value = res.error || t('mapping.learnFailed');
    return;
  }
  learnInput.value = name;
  learnEvents.value = [];
  newLabel.value = '';
  // Poll the event preview while learning.
  learnTimer = setInterval(async () => {
    try {
      const l = await api.getLearn();
      learnEvents.value = l.events;
      if (inputs.value) inputs.value.learning = l.learning;
    } catch (_) {
      /* ignore */
    }
  }, 400);
}

async function stopLearn() {
  if (learnTimer) {
    clearInterval(learnTimer);
    learnTimer = null;
  }
  try {
    const res = await api.stopLearn();
    learnEvents.value = res.events || [];
  } catch (_) {
    /* ignore */
  }
  learnInput.value = null;
  try {
    inputs.value = await api.midiInputs();
  } catch (_) {
    /* ignore */
  }
}

async function addInputFromLearn() {
  if (!mapping.value || !learnInput.value || !learnRange.value) return;
  const id = 'in' + Date.now().toString(36);
  const input: MappingInput = {
    id,
    name: learnInput.value,
    label: newLabel.value || learnInput.value,
    role: newRole.value,
    transpose: 0,
    lowNote: learnRange.value.min,
    highNote: learnRange.value.max,
  };
  mapping.value.inputs.push(input);
  scheduleSave();
  // Open the port right away (routing starts working).
  try {
    const res = await api.openMidiInput(input.name);
    inputs.value = res.status;
  } catch (_) {
    /* ignore */
  }
  learnInput.value = null;
  learnEvents.value = [];
}

function removeInput(id: string) {
  if (!mapping.value) return;
  mapping.value.inputs = mapping.value.inputs.filter((i) => i.id !== id);
  scheduleSave();
}

async function autoAssign() {
  try {
    await api.autoAssignStops({ firstNote: firstNote.value, respectKeyboard: respectKeyboard.value });
    mapping.value = await api.getMapping();
  } catch (_) {
    /* ignore */
  }
}

onMounted(load);
onUnmounted(() => {
  if (learnTimer) clearInterval(learnTimer);
  if (saveTimer) clearTimeout(saveTimer);
});
</script>

<template>
  <div class="overlay" @click.self="$emit('close')">
    <div class="modal">
      <div class="head">
        <h2>{{ t('mapping.title') }}</h2>
        <button class="close" @click="$emit('close')">×</button>
      </div>

      <div v-if="loadError" class="error">{{ loadError }}</div>
      <div v-else-if="!mapping" class="loading">{{ t('mapping.loading') }}</div>

      <div v-else class="content">
        <!-- ROUTING -->
        <section class="sec">
          <div class="sec-head">
            <h3>{{ t('mapping.routing') }}</h3>
            <button
              class="toggle"
              :class="{ on: mapping.enabled }"
              @click="toggleEnabled"
            >
              {{ mapping.enabled ? t('mapping.enabled') : t('mapping.disabled') }}
            </button>
          </div>
          <p class="hint">
            {{ t('mapping.routingHint') }}
          </p>
          <div class="channels">
            <div v-for="c in CHANNEL_LABELS" :key="c.key" class="chan">
              <span class="chan-label">{{ c.label }}</span>
              <input
                type="number"
                min="0"
                max="15"
                :value="mapping.channels[c.key]"
                @change="mapping.channels[c.key] = Number(($event.target as HTMLInputElement).value); scheduleSave()"
              />
            </div>
          </div>
          <p class="stats">
            {{ t('mapping.stats', { notes: mapping.stats.notesForwarded, stops: mapping.stats.stopsSent, errors: mapping.stats.errors }) }}
          </p>
        </section>

        <!-- MIDI INPUTS + LEARN -->
        <section class="sec">
          <h3>{{ t('mapping.inputsTitle') }}</h3>
          <div v-if="!inputs || !inputs.inputs.length" class="empty">
            {{ t('mapping.noInputs') }}
          </div>
          <div v-for="name in inputs?.inputs || []" :key="name" class="input-row">
            <div class="input-info">
              <span class="input-name">{{ name }}</span>
              <span v-if="inputs?.opened.includes(name)" class="badge open">{{ t('mapping.badgeOpen') }}</span>
            </div>
            <div class="input-actions">
              <button class="btn sm" @click="toggleInputPort(name)">
                {{ inputs?.opened.includes(name) ? t('mapping.close') : t('mapping.open') }}
              </button>
              <button
                v-if="learnInput !== name"
                class="btn sm gold"
                @click="startLearn(name)"
              >
                {{ t('mapping.learn') }}
              </button>
            </div>
          </div>

          <!-- Learn panel -->
          <div v-if="learnInput" class="learn-panel">
            <div class="learn-head">
              <span class="pulse"></span>
              {{ t('mapping.learnRecordOn') }} <strong>{{ learnInput }}</strong>
              <span class="count">{{ t('mapping.learnEvents', { count: learnEvents.length }) }}</span>
            </div>
            <div v-if="learnRange" class="learn-range">
              {{ t('mapping.learnRange', { min: learnRange.min, max: learnRange.max, count: learnRange.count }) }}
            </div>
            <div v-else class="learn-range muted">{{ t('mapping.learnWaiting') }}</div>
            <div class="learn-form">
              <input v-model="newLabel" :placeholder="t('mapping.learnNamePlaceholder')" class="inp" />
              <select v-model="newRole" class="inp">
                <option v-for="(label, role) in ROLE_LABELS" :key="role" :value="role">
                  {{ label }}
                </option>
              </select>
            </div>
            <div class="learn-actions">
              <button class="btn" @click="stopLearn">{{ t('mapping.cancel') }}</button>
              <button class="btn gold" :disabled="!learnRange" @click="addInputFromLearn">
                {{ t('mapping.addToMapping') }}
              </button>
            </div>
          </div>
        </section>

        <!-- KEYBOARD MAPPING -->
        <section class="sec">
          <h3>{{ t('mapping.keyboardMapping') }}</h3>
          <div v-if="!mapping.inputs.length" class="empty">
            {{ t('mapping.noMappedInputs') }}
          </div>
          <div v-for="input in mapping.inputs" :key="input.id" class="map-row">
            <div class="map-line">
              <input :value="input.label" class="inp label" @change="input.label = ($event.target as HTMLInputElement).value; scheduleSave()" />
              <select :value="input.role" class="inp" @change="input.role = ($event.target as HTMLSelectElement).value as DivisionRole; scheduleSave()">
                <option v-for="(label, role) in ROLE_LABELS" :key="role" :value="role">{{ label }}</option>
              </select>
              <button class="btn sm danger" @click="removeInput(input.id)">{{ t('mapping.remove') }}</button>
            </div>
            <div class="map-line subtle">
              <label>{{ t('mapping.transpose') }}
                <input type="number" min="-24" max="24" :value="input.transpose" @change="input.transpose = Number(($event.target as HTMLInputElement).value); scheduleSave()" />
              </label>
              <label>{{ t('mapping.from') }}
                <input type="number" min="0" max="127" :value="input.lowNote" @change="input.lowNote = Number(($event.target as HTMLInputElement).value); scheduleSave()" />
              </label>
              <label>{{ t('mapping.to') }}
                <input type="number" min="0" max="127" :value="input.highNote" @change="input.highNote = Number(($event.target as HTMLInputElement).value); scheduleSave()" />
              </label>
              <label class="chk">
                <input type="checkbox" :checked="input.stopControl" @change="input.stopControl = ($event.target as HTMLInputElement).checked; scheduleSave()" />
                {{ t('mapping.stops') }}
              </label>
            </div>
          </div>
        </section>

        <!-- STOP MAPPING -->
        <section class="sec">
          <div class="sec-head">
            <h3>{{ t('mapping.stopMapping') }}</h3>
            <div class="autoassign">
              <label>{{ t('mapping.fromNote') }}
                <input type="number" min="0" max="127" v-model.number="firstNote" />
              </label>
              <label class="chk">
                <input type="checkbox" v-model="respectKeyboard" />
                {{ t('mapping.avoidKeyboardRanges') }}
              </label>
              <button class="btn gold sm" @click="autoAssign">{{ t('mapping.autoAssign') }}</button>
            </div>
          </div>

          <div v-if="collisions.hard.length" class="warn hard">
            ⚠ {{ t('mapping.hardCollisions') }}
            <span v-for="c in collisions.hard" :key="'h' + c.note">
              {{ t('mapping.noteLabel', { note: c.note }) }}: {{ c.stops.join(' / ') }}
            </span>
          </div>
          <div v-if="collisions.soft.length" class="warn soft">
            ⚠ {{ t('mapping.softCollisions') }}
            {{ collisions.soft.map((c) => c.note).join(', ') }}
          </div>

          <div v-if="!mapping.stops.length" class="empty">
            {{ t('mapping.noStopMapping') }}
          </div>
          <div v-else class="stops-grid">
            <div v-for="s in mapping.stops" :key="s.stopKey" class="stop-map">
              <span class="stop-name">{{ s.label }}</span>
              <input
                type="number"
                min="0"
                max="127"
                :value="s.note"
                @change="s.note = Number(($event.target as HTMLInputElement).value); scheduleSave()"
              />
            </div>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>

<style scoped>
.overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.6);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 100;
  padding: 20px;
}

.modal {
  background: var(--panel);
  border: 1px solid var(--border);
  border-radius: 14px;
  padding: 22px 24px;
  width: 100%;
  max-width: 760px;
  max-height: 90vh;
  display: flex;
  flex-direction: column;
}

.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 14px;
  flex-shrink: 0;
}

.head h2 {
  font-family: Georgia, 'Times New Roman', serif;
  font-size: 20px;
  font-weight: 600;
}

.close {
  background: transparent;
  border: none;
  color: var(--muted);
  font-size: 26px;
  cursor: pointer;
  line-height: 1;
  padding: 0 4px;
}

.close:hover {
  color: var(--text);
}

.content {
  overflow-y: auto;
  flex: 1;
  min-height: 0;
}

.error {
  color: var(--red);
  padding: 20px;
  text-align: center;
}

.loading {
  color: var(--muted);
  padding: 20px;
  text-align: center;
}

.sec {
  border-top: 1px solid var(--border-soft);
  padding: 16px 0;
}

.sec:first-child {
  border-top: none;
  padding-top: 0;
}

.sec-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.sec h3 {
  font-size: 15px;
  font-weight: 600;
  margin-bottom: 10px;
}

.sec-head h3 {
  margin-bottom: 0;
}

.hint {
  font-size: 12px;
  color: var(--muted);
  line-height: 1.5;
  margin: 8px 0 12px;
}

.toggle {
  border: 1px solid var(--border);
  background: var(--card);
  color: var(--muted);
  border-radius: 20px;
  padding: 6px 16px;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 1px;
  cursor: pointer;
}

.toggle.on {
  background: var(--green);
  border-color: var(--green);
  color: #0b0d10;
}

.channels {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
  gap: 10px;
}

.chan {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  background: var(--card);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 8px 10px;
}

.chan-label {
  font-size: 12px;
  color: var(--muted);
}

.chan input {
  width: 48px;
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 6px;
  color: var(--text);
  padding: 4px 6px;
  font-size: 13px;
  text-align: center;
}

.stats {
  margin-top: 10px;
  font-size: 11px;
  color: var(--muted);
}

.empty {
  font-size: 13px;
  color: var(--muted);
  padding: 12px;
  background: var(--card);
  border: 1px dashed var(--border);
  border-radius: 8px;
  text-align: center;
}

.input-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 0;
  border-bottom: 1px solid var(--border-soft);
}

.input-info {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.input-name {
  font-size: 13px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.badge {
  font-size: 10px;
  padding: 2px 8px;
  border-radius: 10px;
  background: var(--card);
  border: 1px solid var(--border);
  color: var(--muted);
  flex-shrink: 0;
}

.badge.open {
  color: var(--green);
  border-color: var(--green);
}

.input-actions {
  display: flex;
  gap: 6px;
  flex-shrink: 0;
}

.btn {
  background: var(--card);
  border: 1px solid var(--border);
  color: var(--text);
  border-radius: 8px;
  padding: 8px 14px;
  font-size: 13px;
  cursor: pointer;
}

.btn:hover {
  border-color: var(--gold-dim);
}

.btn.sm {
  padding: 5px 10px;
  font-size: 12px;
}

.btn.gold {
  background: var(--gold);
  border-color: var(--gold);
  color: #14161b;
  font-weight: 600;
}

.btn.gold:disabled {
  opacity: 0.5;
  cursor: default;
}

.btn.danger {
  color: var(--red);
}

.learn-panel {
  margin-top: 12px;
  background: var(--card);
  border: 1px solid var(--gold-dim);
  border-radius: 10px;
  padding: 14px;
}

.learn-head {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
}

.pulse {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: var(--red);
  animation: pulse 1s infinite;
}

@keyframes pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.3; }
}

.count {
  margin-left: auto;
  font-size: 11px;
  color: var(--muted);
}

.learn-range {
  margin: 10px 0;
  font-size: 14px;
  color: var(--gold);
}

.learn-range.muted {
  color: var(--muted);
}

.learn-form {
  display: flex;
  gap: 8px;
  margin-bottom: 10px;
}

.inp {
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 6px;
  color: var(--text);
  padding: 7px 9px;
  font-size: 13px;
}

.learn-form .inp {
  flex: 1;
}

.learn-actions {
  display: flex;
  gap: 8px;
  justify-content: flex-end;
}

.map-row {
  padding: 10px 0;
  border-bottom: 1px solid var(--border-soft);
}

.map-line {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.map-line .label {
  flex: 1;
  min-width: 120px;
}

.map-line.subtle {
  margin-top: 8px;
  font-size: 12px;
  color: var(--muted);
}

.map-line.subtle label {
  display: flex;
  align-items: center;
  gap: 5px;
}

.map-line.subtle input[type='number'] {
  width: 56px;
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 6px;
  color: var(--text);
  padding: 4px 6px;
  font-size: 12px;
  text-align: center;
}

.chk {
  display: flex;
  align-items: center;
  gap: 5px;
  cursor: pointer;
}

.autoassign {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 12px;
  color: var(--muted);
}

.autoassign input[type='number'] {
  width: 56px;
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 6px;
  color: var(--text);
  padding: 4px 6px;
  font-size: 12px;
  text-align: center;
}

.warn {
  font-size: 12px;
  padding: 8px 10px;
  border-radius: 8px;
  margin-bottom: 10px;
  line-height: 1.5;
}

.warn.hard {
  background: rgba(224, 82, 82, 0.12);
  color: var(--red);
  border: 1px solid var(--red);
}

.warn.soft {
  background: rgba(201, 164, 92, 0.1);
  color: var(--gold);
  border: 1px solid var(--gold-dim);
}

.stops-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 8px;
  margin-top: 10px;
}

.stop-map {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  background: var(--card);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 7px 10px;
}

.stop-name {
  font-size: 12px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.stop-map input {
  width: 48px;
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 6px;
  color: var(--text);
  padding: 4px 6px;
  font-size: 12px;
  text-align: center;
  flex-shrink: 0;
}
</style>