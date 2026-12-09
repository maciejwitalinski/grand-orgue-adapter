<script setup lang="ts">
import type { Division } from '../lib/types';
import { divisionName } from '../lib/i18n';

defineProps<{
  divisions: Division[];
  active: string;
}>();

defineEmits<{
  (e: 'select', id: string): void;
}>();
</script>

<template>
  <nav class="flex w-[190px] shrink-0 flex-col gap-2 overflow-y-auto border-r border-border bg-panel py-[14px] px-[10px] max-[900px]:w-16 max-[900px]:px-2">
    <button
      v-for="div in divisions"
      :key="div.id"
      class="flex cursor-pointer items-center gap-3 rounded-[10px] border border-transparent bg-transparent p-3 text-left text-muted transition-[background,border-color] duration-150 hover:bg-card max-[900px]:justify-center max-[900px]:px-0 max-[900px]:py-[10px]"
      :class="div.id === active ? 'border-gold-dim bg-[rgba(201,164,92,0.08)] text-text' : ''"
      @click="$emit('select', div.id)"
    >
      <img v-if="div.icon" class="h-[34px] w-[34px] shrink-0 object-contain" :src="`/icons/${div.icon}.png`" alt="" />
      <div class="max-[900px]:hidden">
        <div class="text-sm font-semibold">{{ divisionName(div.name) }}</div>
        <div class="mt-0.5 text-[11px] text-muted">({{ div.subtitle }})</div>
      </div>
    </button>
  </nav>
</template>