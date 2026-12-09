<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import HeaderBar from './components/HeaderBar.vue';
import Sidebar from './components/Sidebar.vue';
import StopCard from './components/StopCard.vue';
import PresetBar from './components/PresetBar.vue';
import SettingsModal from './components/SettingsModal.vue';
import MappingModal from './components/MappingModal.vue';
import { api } from './lib/api';
import { t } from './lib/i18n';
import type { Health, Organ, PistonState, Presets, Stop } from './lib/types';

const PRESET_IDS = ['1', '2', '3', '4', '5', '6', '7', '8'];

const organ = ref<Organ | null>(null);
const presets = ref<Presets>({});
const stopStates = ref<Record<number, boolean>>({});
const activeDivision = ref<string>('');
const selectedPreset = ref<string>(localStorage.getItem('selectedPreset') || '1');
const health = ref<Health | null>(null);
const settingsOpen = ref(false);
const mappingOpen = ref(false);
const loadError = ref<string | null>(null);

let saveTimer: ReturnType<typeof setTimeout> | null = null;
let healthTimer: ReturnType<typeof setInterval> | null = null;

const allStops = computed<Stop[]>(() =>
  organ.value ? organ.value.divisions.flatMap((d) => d.stops) : []
);

const currentDivision = computed(() =>
  organ.value?.divisions.find((d) => d.id === activeDivision.value) || null
);

const activeCount = computed(
  () => allStops.value.filter((s) => stopStates.value[s.key]).length
);

const allOn = computed(() => allStops.value.length > 0 && activeCount.value === allStops.value.length);

function fullState(): PistonState[] {
  return allStops.value.map((s) => ({ key: s.key, on: !!stopStates.value[s.key] }));
}

function setStateFrom(stops: PistonState[] | undefined) {
  const next: Record<number, boolean> = {};
  for (const s of allStops.value) next[s.key] = false;
  if (stops) {
    for (const p of stops) {
      if (p.key in next) next[p.key] = !!p.on;
    }
  }
  stopStates.value = next;
}

async function applyPreset(id: string, sendToOrgan: boolean) {
  selectedPreset.value = id;
  localStorage.setItem('selectedPreset', id);
  setStateFrom(presets.value[id]);
  if (sendToOrgan) {
    try {
      await api.setPistons(fullState());
    } catch (_) {
      /* server unavailable — the state changed locally anyway */
    }
  }
}

function scheduleSave() {
  // Capture the preset and state NOW — that way, if the user switches presets
  // before the debounce (500 ms) elapses, the save still lands in the right preset.
  const id = selectedPreset.value;
  const state = fullState();
  // Optimistic in-memory update — preset switching immediately sees the
  // latest state (no need to wait for the server to confirm the save).
  presets.value = { ...presets.value, [id]: state };
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    try {
      await api.savePreset(id, state);
    } catch (_) {
      /* ignore */
    }
  }, 500);
}

async function toggleStop(stop: Stop) {
  stopStates.value = { ...stopStates.value, [stop.key]: !stopStates.value[stop.key] };
  scheduleSave(); // synchronous — captures preset+state before anything awaits
  try {
    await api.setPiston(stop.key, !!stopStates.value[stop.key]);
  } catch (_) {
    /* ignore */
  }
}

async function master(on: boolean) {
  for (const s of allStops.value) stopStates.value[s.key] = on;
  stopStates.value = { ...stopStates.value };
  scheduleSave();
  try {
    await api.setPistons(fullState());
  } catch (_) {
    /* ignore */
  }
}

async function reset() {
  for (const s of allStops.value) stopStates.value[s.key] = false;
  stopStates.value = { ...stopStates.value };
  scheduleSave();
  try {
    await api.reset();
  } catch (_) {
    /* ignore */
  }
}

async function pollHealth() {
  try {
    health.value = await api.health();
  } catch (_) {
    health.value = null;
  }
}

onMounted(async () => {
  try {
    const [o, p] = await Promise.all([api.organ(), api.presets()]);
    organ.value = o;
    presets.value = p;
    if (!activeDivision.value && o.divisions.length) {
      activeDivision.value = o.divisions[0].id;
    }
    // apply the selected preset to the organ on load
    // (same behaviour as the old app: opening the UI applies the current set)
    await applyPreset(selectedPreset.value, true);
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : String(err);
  }
  pollHealth();
  healthTimer = setInterval(pollHealth, 5000);
});

onUnmounted(() => {
  if (saveTimer) clearTimeout(saveTimer);
  if (healthTimer) clearInterval(healthTimer);
});
</script>

<template>
  <div class="app">
    <HeaderBar
      :health="health"
      :church="organ?.church || ''"
      @open-settings="settingsOpen = true"
      @open-mapping="mappingOpen = true"
    />

    <div v-if="loadError" class="load-error">
      {{ t('app.loadError', { error: loadError }) }}
    </div>

    <div v-else-if="!organ" class="loading">{{ t('app.loading') }}</div>

    <div v-else class="body">
      <Sidebar
        :divisions="organ.divisions"
        :active="activeDivision"
        @select="activeDivision = $event"
      />
      <main class="stops">
        <div class="grid">
          <StopCard
            v-for="stop in currentDivision?.stops || []"
            :key="stop.key"
            :stop="stop"
            :on="!!stopStates[stop.key]"
            @toggle="toggleStop(stop)"
          />
        </div>
      </main>
    </div>

    <PresetBar
      v-if="organ"
      :presets="PRESET_IDS"
      :selected="selectedPreset"
      :all-on="allOn"
      :active-count="activeCount"
      :total="allStops.length"
      @select="applyPreset($event, true)"
      @master="master"
      @reset="reset"
    />

    <SettingsModal
      v-if="settingsOpen"
      :midi="health?.midi || null"
      @close="settingsOpen = false"
    />

    <MappingModal v-if="mappingOpen" @close="mappingOpen = false" />
  </div>
</template>

<style scoped>
.app {
  display: flex;
  flex-direction: column;
  height: 100%;
}

.body {
  display: flex;
  flex: 1;
  min-height: 0;
}

.stops {
  flex: 1;
  overflow-y: auto;
  padding: 20px;
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 12px;
}

.loading,
.load-error {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--muted);
  font-size: 15px;
  padding: 40px;
  text-align: center;
}

.load-error {
  color: var(--red);
}
</style>