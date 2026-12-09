<script setup lang="ts">
import type { Health } from '../lib/types';
import { t } from '../lib/i18n';

defineProps<{
  health: Health | null;
  church: string;
}>();

defineEmits<{
  (e: 'open-settings'): void;
  (e: 'open-mapping'): void;
}>();
</script>

<template>
  <header class="flex shrink-0 items-center justify-between border-b border-border bg-panel px-[22px] py-[14px]">
    <div class="flex items-center gap-[14px]">
      <img class="h-[42px] w-[42px] object-contain" src="/icons/logo.png" alt="Grand Orgue" />
      <div>
        <h1 class="font-display text-2xl font-semibold leading-[1.1] tracking-[0.5px] max-sm:text-[19px]">Grand Orgue</h1>
        <div class="mt-[3px] text-[10px] uppercase tracking-[3px] text-muted">{{ t('app.subtitle') }}</div>
      </div>
    </div>

    <div class="flex items-center gap-[18px]">
      <div class="flex items-center gap-[9px]">
        <span
          class="h-[9px] w-[9px] shrink-0 rounded-full"
          :class="health ? 'bg-green shadow-[0_0_6px_rgba(47,191,113,0.6)]' : 'bg-red'"
        ></span>
        <div class="max-sm:hidden">
          <div class="text-[13px] font-semibold">{{ health ? t('header.connected') : t('header.disconnected') }}</div>
          <div class="text-[11px] text-muted">{{ church }}</div>
        </div>
      </div>

      <div
        v-if="health"
        class="flex cursor-default items-center gap-1.5 rounded-[20px] border border-border px-2.5 py-[5px]"
        :title="health.midi.available ? t('header.midiTooltip', { output: health.midi.output }) : t('header.demoTooltip')"
      >
        <span
          class="h-[7px] w-[7px] rounded-full"
          :class="health.midi.available ? 'bg-green shadow-[0_0_5px_rgba(47,191,113,0.6)]' : 'bg-switch-off'"
        ></span>
        <span class="text-[11px] tracking-[1px]" :class="health.midi.available ? 'text-text' : 'text-muted'">MIDI</span>
      </div>

      <button
        class="flex cursor-pointer rounded-lg border-none bg-transparent p-1.5 hover:bg-card"
        :title="t('header.mapping')"
        @click="$emit('open-mapping')"
      >
        <img class="h-6 w-6 object-contain" src="/icons/icon_note.png" :alt="t('header.mapping')" />
      </button>

      <button class="flex cursor-pointer rounded-lg border-none bg-transparent p-1.5 hover:bg-card" :title="t('header.settings')" @click="$emit('open-settings')">
        <img class="h-6 w-6 object-contain" src="/icons/icon_gear.png" :alt="t('header.settings')" />
      </button>
    </div>
  </header>
</template>