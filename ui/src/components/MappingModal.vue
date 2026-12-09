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
  <div class="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-5" @click.self="$emit('close')">
    <div class="flex max-h-[90vh] w-full max-w-[760px] flex-col rounded-[14px] border border-border bg-panel px-6 py-[22px]">
      <div class="mb-3.5 flex shrink-0 items-center justify-between">
        <h2 class="font-display text-xl font-semibold">{{ t('mapping.title') }}</h2>
        <button class="cursor-pointer border-none bg-transparent px-1 text-[26px] leading-none text-muted hover:text-text" @click="$emit('close')">×</button>
      </div>

      <div v-if="loadError" class="p-5 text-center text-red">{{ loadError }}</div>
      <div v-else-if="!mapping" class="p-5 text-center text-muted">{{ t('mapping.loading') }}</div>

      <div v-else class="min-h-0 flex-1 overflow-y-auto">
        <!-- ROUTING -->
        <section class="border-t border-border-soft py-4 first:border-t-0 first:pt-0">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <h3 class="text-[15px] font-semibold">{{ t('mapping.routing') }}</h3>
            <button
              class="cursor-pointer rounded-[20px] border px-4 py-1.5 text-xs font-semibold tracking-[1px]"
              :class="mapping.enabled ? 'border-green bg-green text-bg' : 'border-border bg-card text-muted'"
              @click="toggleEnabled"
            >
              {{ mapping.enabled ? t('mapping.enabled') : t('mapping.disabled') }}
            </button>
          </div>
          <p class="mt-2 mb-3 text-xs leading-[1.5] text-muted">
            {{ t('mapping.routingHint') }}
          </p>
          <div class="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-2.5">
            <div v-for="c in CHANNEL_LABELS" :key="c.key" class="flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-2.5 py-2">
              <span class="text-xs text-muted">{{ c.label }}</span>
              <input
                type="number"
                min="0"
                max="15"
                class="w-12 rounded-md border border-border bg-bg px-1.5 py-1 text-center text-[13px] text-text"
                :value="mapping.channels[c.key]"
                @change="mapping.channels[c.key] = Number(($event.target as HTMLInputElement).value); scheduleSave()"
              />
            </div>
          </div>
          <p class="mt-2.5 text-[11px] text-muted">
            {{ t('mapping.stats', { notes: mapping.stats.notesForwarded, stops: mapping.stats.stopsSent, errors: mapping.stats.errors }) }}
          </p>
        </section>

        <!-- MIDI INPUTS + LEARN -->
        <section class="border-t border-border-soft py-4 first:border-t-0 first:pt-0">
          <h3 class="mb-2.5 text-[15px] font-semibold">{{ t('mapping.inputsTitle') }}</h3>
          <div v-if="!inputs || !inputs.inputs.length" class="rounded-lg border border-dashed border-border bg-card p-3 text-center text-[13px] text-muted">
            {{ t('mapping.noInputs') }}
          </div>
          <div v-for="name in inputs?.inputs || []" :key="name" class="flex items-center justify-between gap-2.5 border-b border-border-soft py-2">
            <div class="flex min-w-0 items-center gap-2">
              <span class="truncate text-[13px]">{{ name }}</span>
              <span
                v-if="inputs?.opened.includes(name)"
                class="shrink-0 rounded-[10px] border px-2 py-0.5 text-[10px]"
                :class="inputs?.opened.includes(name) ? 'border-green text-green' : 'border-border bg-card text-muted'"
              >{{ t('mapping.badgeOpen') }}</span>
            </div>
            <div class="flex shrink-0 gap-1.5">
              <button class="cursor-pointer rounded-lg border border-border bg-card px-2.5 py-[5px] text-xs text-text hover:border-gold-dim" @click="toggleInputPort(name)">
                {{ inputs?.opened.includes(name) ? t('mapping.close') : t('mapping.open') }}
              </button>
              <button
                v-if="learnInput !== name"
                class="cursor-pointer rounded-lg border border-gold bg-gold px-2.5 py-[5px] text-xs font-semibold text-[#14161b] hover:border-gold-dim"
                @click="startLearn(name)"
              >
                {{ t('mapping.learn') }}
              </button>
            </div>
          </div>

          <!-- Learn panel -->
          <div v-if="learnInput" class="mt-3 rounded-[10px] border border-gold-dim bg-card p-3.5">
            <div class="flex items-center gap-2 text-[13px]">
              <span class="h-[9px] w-[9px] animate-pulse-dot rounded-full bg-red"></span>
              {{ t('mapping.learnRecordOn') }} <strong>{{ learnInput }}</strong>
              <span class="ml-auto text-[11px] text-muted">{{ t('mapping.learnEvents', { count: learnEvents.length }) }}</span>
            </div>
            <div v-if="learnRange" class="my-2.5 text-sm text-gold">
              {{ t('mapping.learnRange', { min: learnRange.min, max: learnRange.max, count: learnRange.count }) }}
            </div>
            <div v-else class="my-2.5 text-sm text-muted">{{ t('mapping.learnWaiting') }}</div>
            <div class="mb-2.5 flex gap-2">
              <input v-model="newLabel" class="flex-1 rounded-md border border-border bg-bg px-[9px] py-[7px] text-[13px] text-text" :placeholder="t('mapping.learnNamePlaceholder')" />
              <select v-model="newRole" class="flex-1 rounded-md border border-border bg-bg px-[9px] py-[7px] text-[13px] text-text">
                <option v-for="(label, role) in ROLE_LABELS" :key="role" :value="role">
                  {{ label }}
                </option>
              </select>
            </div>
            <div class="flex justify-end gap-2">
              <button class="cursor-pointer rounded-lg border border-border bg-card px-3.5 py-2 text-[13px] text-text hover:border-gold-dim" @click="stopLearn">{{ t('mapping.cancel') }}</button>
              <button class="cursor-pointer rounded-lg border border-gold bg-gold px-3.5 py-2 text-[13px] font-semibold text-[#14161b] hover:border-gold-dim disabled:cursor-default disabled:opacity-50" :disabled="!learnRange" @click="addInputFromLearn">
                {{ t('mapping.addToMapping') }}
              </button>
            </div>
          </div>
        </section>

        <!-- KEYBOARD MAPPING -->
        <section class="border-t border-border-soft py-4 first:border-t-0 first:pt-0">
          <h3 class="mb-2.5 text-[15px] font-semibold">{{ t('mapping.keyboardMapping') }}</h3>
          <div v-if="!mapping.inputs.length" class="rounded-lg border border-dashed border-border bg-card p-3 text-center text-[13px] text-muted">
            {{ t('mapping.noMappedInputs') }}
          </div>
          <div v-for="input in mapping.inputs" :key="input.id" class="border-b border-border-soft py-2.5">
            <div class="flex flex-wrap items-center gap-2">
              <input class="min-w-[120px] flex-1 rounded-md border border-border bg-bg px-[9px] py-[7px] text-[13px] text-text" :value="input.label" @change="input.label = ($event.target as HTMLInputElement).value; scheduleSave()" />
              <select class="rounded-md border border-border bg-bg px-[9px] py-[7px] text-[13px] text-text" :value="input.role" @change="input.role = ($event.target as HTMLSelectElement).value as DivisionRole; scheduleSave()">
                <option v-for="(label, role) in ROLE_LABELS" :key="role" :value="role">{{ label }}</option>
              </select>
              <button class="cursor-pointer rounded-lg border border-border bg-card px-2.5 py-[5px] text-xs text-red hover:border-gold-dim" @click="removeInput(input.id)">{{ t('mapping.remove') }}</button>
            </div>
            <div class="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
              <label class="flex items-center gap-[5px]">{{ t('mapping.transpose') }}
                <input type="number" min="-24" max="24" class="w-14 rounded-md border border-border bg-bg px-1.5 py-1 text-center text-xs text-text" :value="input.transpose" @change="input.transpose = Number(($event.target as HTMLInputElement).value); scheduleSave()" />
              </label>
              <label class="flex items-center gap-[5px]">{{ t('mapping.from') }}
                <input type="number" min="0" max="127" class="w-14 rounded-md border border-border bg-bg px-1.5 py-1 text-center text-xs text-text" :value="input.lowNote" @change="input.lowNote = Number(($event.target as HTMLInputElement).value); scheduleSave()" />
              </label>
              <label class="flex items-center gap-[5px]">{{ t('mapping.to') }}
                <input type="number" min="0" max="127" class="w-14 rounded-md border border-border bg-bg px-1.5 py-1 text-center text-xs text-text" :value="input.highNote" @change="input.highNote = Number(($event.target as HTMLInputElement).value); scheduleSave()" />
              </label>
              <label class="flex cursor-pointer items-center gap-[5px]">
                <input type="checkbox" :checked="input.stopControl" @change="input.stopControl = ($event.target as HTMLInputElement).checked; scheduleSave()" />
                {{ t('mapping.stops') }}
              </label>
            </div>
          </div>
        </section>

        <!-- STOP MAPPING -->
        <section class="border-t border-border-soft py-4 first:border-t-0 first:pt-0">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <h3 class="text-[15px] font-semibold">{{ t('mapping.stopMapping') }}</h3>
            <div class="flex items-center gap-3 text-xs text-muted">
              <label class="flex items-center gap-[5px]">{{ t('mapping.fromNote') }}
                <input type="number" min="0" max="127" class="w-14 rounded-md border border-border bg-bg px-1.5 py-1 text-center text-xs text-text" v-model.number="firstNote" />
              </label>
              <label class="flex cursor-pointer items-center gap-[5px]">
                <input type="checkbox" v-model="respectKeyboard" />
                {{ t('mapping.avoidKeyboardRanges') }}
              </label>
              <button class="cursor-pointer rounded-lg border border-gold bg-gold px-2.5 py-[5px] text-xs font-semibold text-[#14161b] hover:border-gold-dim" @click="autoAssign">{{ t('mapping.autoAssign') }}</button>
            </div>
          </div>

          <div v-if="collisions.hard.length" class="mb-2.5 rounded-lg border border-red bg-[rgba(224,82,82,0.12)] px-2.5 py-2 text-xs leading-[1.5] text-red">
            ⚠ {{ t('mapping.hardCollisions') }}
            <span v-for="c in collisions.hard" :key="'h' + c.note">
              {{ t('mapping.noteLabel', { note: c.note }) }}: {{ c.stops.join(' / ') }}
            </span>
          </div>
          <div v-if="collisions.soft.length" class="mb-2.5 rounded-lg border border-gold-dim bg-[rgba(201,164,92,0.1)] px-2.5 py-2 text-xs leading-[1.5] text-gold">
            ⚠ {{ t('mapping.softCollisions') }}
            {{ collisions.soft.map((c) => c.note).join(', ') }}
          </div>

          <div v-if="!mapping.stops.length" class="rounded-lg border border-dashed border-border bg-card p-3 text-center text-[13px] text-muted">
            {{ t('mapping.noStopMapping') }}
          </div>
          <div v-else class="mt-2.5 grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-2">
            <div v-for="s in mapping.stops" :key="s.stopKey" class="flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-2.5 py-[7px]">
              <span class="truncate text-xs">{{ s.label }}</span>
              <input
                type="number"
                min="0"
                max="127"
                class="w-12 shrink-0 rounded-md border border-border bg-bg px-1.5 py-1 text-center text-xs text-text"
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

