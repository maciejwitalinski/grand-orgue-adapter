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
  <div class="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-5" @click.self="$emit('close')">
    <div class="w-full max-w-[440px] rounded-[14px] border border-border bg-panel px-6 py-[22px]">
      <div class="mb-[18px] flex items-center justify-between">
        <h2 class="font-display text-xl font-semibold">{{ t('settings.title') }}</h2>
        <button class="cursor-pointer border-none bg-transparent px-1 text-[26px] leading-none text-muted hover:text-text" @click="$emit('close')">×</button>
      </div>

      <div>
        <label for="midi" class="mb-2 block text-[13px] text-muted">{{ t('settings.midiOutput') }}</label>
        <select id="midi" v-model="selected" class="w-full cursor-pointer rounded-lg border border-border bg-card px-3 py-2.5 text-sm text-text">
          <option value="auto">{{ t('settings.auto') }}</option>
          <option value="">{{ t('settings.disabled') }}</option>
          <option v-for="o in midi?.outputs || []" :key="o" :value="o">{{ o }}</option>
        </select>
        <p v-if="midi?.available" class="mt-2.5 text-xs text-green">{{ t('settings.activeOutput', { output: midi.output }) }}</p>
        <p v-if="midi?.error" class="mt-2.5 text-xs leading-[1.4] text-gold">
          {{ t('settings.moduleError', { error: midi.error }) }}
        </p>
        <p v-else-if="midi && !midi.available && selected !== ''" class="mt-2.5 text-xs leading-[1.4] text-gold">
          {{ t('settings.noOutput') }}
        </p>
      </div>

      <div class="mt-[18px]">
        <label for="lang" class="mb-2 block text-[13px] text-muted">{{ t('settings.language') }}</label>
        <select
          id="lang"
          class="w-full cursor-pointer rounded-lg border border-border bg-card px-3 py-2.5 text-sm text-text"
          :value="localeSetting"
          @change="setLocaleSetting(($event.target as HTMLSelectElement).value as LocaleSetting)"
        >
          <option value="auto">{{ t('settings.langAuto') }}</option>
          <option value="pl">{{ t('settings.langPl') }}</option>
          <option value="en">{{ t('settings.langEn') }}</option>
        </select>
      </div>

      <div class="mt-5 flex items-center justify-end gap-3">
        <span v-if="saved" class="text-[13px] text-green">{{ t('settings.saved') }}</span>
        <button
          class="cursor-pointer rounded-lg border-none bg-gold px-[22px] py-2.5 text-sm font-semibold text-[#14161b] disabled:cursor-default disabled:opacity-60"
          :disabled="saving"
          @click="save"
        >
          {{ saving ? t('settings.saving') : t('settings.save') }}
        </button>
      </div>
    </div>
  </div>
</template>