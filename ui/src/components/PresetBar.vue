<script setup lang="ts">
import { t } from '../lib/i18n';

defineProps<{
  presets: string[];
  selected: string;
  allOn: boolean;
  activeCount: number;
  total: number;
}>();

defineEmits<{
  (e: 'select', id: string): void;
  (e: 'master', on: boolean): void;
  (e: 'reset'): void;
}>();
</script>

<template>
  <footer class="flex shrink-0 flex-wrap items-center justify-between gap-5 border-t border-border bg-panel px-[22px] py-3 max-[700px]:justify-center">
    <div class="flex flex-wrap items-center gap-3">
      <span class="whitespace-nowrap text-[11px] uppercase tracking-[2px] text-muted">{{ t('presets.label') }}</span>
      <div class="flex flex-wrap gap-1.5">
        <button
          v-for="id in presets"
          :key="id"
          class="flex cursor-pointer items-center gap-1.5 rounded-[10px] border bg-card px-[11px] py-2 text-[12.5px] text-muted transition-[border-color,color,background] duration-150 hover:border-border hover:text-text"
          :class="id === selected ? 'border-gold bg-[rgba(201,164,92,0.08)] text-gold' : 'border-border-soft'"
          @click="$emit('select', id)"
        >
          <img class="h-4 w-4 object-contain" src="/icons/icon_preset.png" alt="" />
          <span>{{ t('presets.preset', { id }) }}</span>
        </button>
      </div>
    </div>

    <div class="flex items-center gap-4">
      <div class="flex items-center gap-2.5">
        <span class="whitespace-nowrap text-[11px] uppercase tracking-[2px] text-muted">{{ t('presets.allVoices') }}</span>
        <button
          class="relative h-6 w-11 cursor-pointer rounded-xl border-none transition-colors duration-200"
          :class="allOn ? 'bg-green' : 'bg-switch-off'"
          @click="$emit('master', !allOn)"
        >
          <span
            class="absolute left-[3px] top-[3px] h-[18px] w-[18px] rounded-full transition-transform duration-200"
            :class="allOn ? 'translate-x-5 bg-white' : 'bg-[#dfe3e8]'"
          ></span>
        </button>
      </div>

      <div class="h-[34px] w-px bg-border"></div>

      <button class="flex cursor-pointer rounded-lg border-none bg-transparent p-1.5 hover:bg-card" :title="t('presets.turnOffAll')" @click="$emit('reset')">
        <img class="h-[22px] w-[22px] object-contain" src="/icons/icon_trash.png" alt="" />
      </button>

      <div class="text-right max-[700px]:text-center">
        <div class="text-[13px] font-semibold">{{ t('presets.currentState') }}</div>
        <div class="mt-0.5 text-[11px] text-muted">{{ t('presets.activeStops', { active: activeCount, total }) }}</div>
      </div>
    </div>
  </footer>
</template>