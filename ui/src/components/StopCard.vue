<script setup lang="ts">
import type { Stop } from '../lib/types';

defineProps<{
  stop: Stop;
  on: boolean;
}>();

defineEmits<{
  (e: 'toggle'): void;
}>();
</script>

<template>
  <button
    class="flex min-h-[92px] cursor-pointer items-center gap-[14px] rounded-xl border bg-card px-4 py-3 text-text transition-[border-color,background] duration-150 hover:border-border"
    :class="on ? 'border-[rgba(47,191,113,0.35)]' : 'border-border-soft'"
    @click="$emit('toggle')"
  >
    <img
      class="h-[72px] w-[42px] shrink-0 object-contain"
      :src="`/pipes/${stop.pipe || 'pipe_silver_05'}.png`"
      :alt="stop.name"
    />
    <span class="flex-1 text-left text-[15px] font-medium leading-[1.25]">{{ stop.name }}</span>
    <span
      class="relative h-6 w-11 shrink-0 rounded-xl transition-colors duration-200"
      :class="on ? 'bg-green' : 'bg-switch-off'"
    >
      <span
        class="absolute left-[3px] top-[3px] h-[18px] w-[18px] rounded-full transition-transform duration-200"
        :class="on ? 'translate-x-5 bg-white' : 'bg-[#dfe3e8]'"
      ></span>
    </span>
  </button>
</template>