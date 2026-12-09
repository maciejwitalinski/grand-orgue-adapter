<script setup lang="ts">
import { ref, watch } from 'vue';
import { api } from '../lib/api';
import { localeSetting, setLocaleSetting, t } from '../lib/i18n';
import type { LocaleSetting } from '../lib/i18n';
import type { MidiStatus } from '../lib/types';

const props = defineProps<{
  midi: MidiStatus | null;
}>();

defineEmits<{
  (e: 'close'): void;
}>();

const selected = ref<string>('auto');
const saving = ref(false);
const saved = ref(false);

watch(
  () => props.midi,
  (m) => {
    if (m) selected.value = m.setting || 'auto';
  },
  { immediate: true }
);

async function save() {
  saving.value = true;
  try {
    await api.saveSettings({ midiOutput: selected.value });
    saved.value = true;
    setTimeout(() => {
      saved.value = false;
    }, 1500);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <div class="overlay" @click.self="$emit('close')">
    <div class="modal">
      <div class="head">
        <h2>{{ t('settings.title') }}</h2>
        <button class="close" @click="$emit('close')">×</button>
      </div>

      <div class="field">
        <label for="midi">{{ t('settings.midiOutput') }}</label>
        <select id="midi" v-model="selected">
          <option value="auto">{{ t('settings.auto') }}</option>
          <option value="">{{ t('settings.disabled') }}</option>
          <option v-for="o in midi?.outputs || []" :key="o" :value="o">{{ o }}</option>
        </select>
        <p v-if="midi?.available" class="active-out">{{ t('settings.activeOutput', { output: midi.output }) }}</p>
        <p v-if="midi?.error" class="warn">
          {{ t('settings.moduleError', { error: midi.error }) }}
        </p>
        <p v-else-if="midi && !midi.available && selected !== ''" class="warn">
          {{ t('settings.noOutput') }}
        </p>
      </div>

      <div class="field">
        <label for="lang">{{ t('settings.language') }}</label>
        <select
          id="lang"
          :value="localeSetting"
          @change="setLocaleSetting(($event.target as HTMLSelectElement).value as LocaleSetting)"
        >
          <option value="auto">{{ t('settings.langAuto') }}</option>
          <option value="pl">{{ t('settings.langPl') }}</option>
          <option value="en">{{ t('settings.langEn') }}</option>
        </select>
      </div>

      <div class="actions">
        <span v-if="saved" class="saved">{{ t('settings.saved') }}</span>
        <button class="save" :disabled="saving" @click="save">
          {{ saving ? t('settings.saving') : t('settings.save') }}
        </button>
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
  max-width: 440px;
}

.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 18px;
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

.field label {
  display: block;
  font-size: 13px;
  color: var(--muted);
  margin-bottom: 8px;
}

.field select {
  width: 100%;
  background: var(--card);
  border: 1px solid var(--border);
  border-radius: 8px;
  color: var(--text);
  padding: 10px 12px;
  font-size: 14px;
  cursor: pointer;
}

.field + .field {
  margin-top: 18px;
}

.warn {
  margin-top: 10px;
  font-size: 12px;
  color: var(--gold);
  line-height: 1.4;
}

.active-out {
  margin-top: 10px;
  font-size: 12px;
  color: var(--green);
}

.actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
  margin-top: 20px;
}

.saved {
  color: var(--green);
  font-size: 13px;
}

.save {
  background: var(--gold);
  border: none;
  border-radius: 8px;
  color: #14161b;
  font-size: 14px;
  font-weight: 600;
  padding: 10px 22px;
  cursor: pointer;
}

.save:disabled {
  opacity: 0.6;
  cursor: default;
}
</style>