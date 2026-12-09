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
  <nav class="sidebar">
    <button
      v-for="div in divisions"
      :key="div.id"
      class="div-item"
      :class="{ active: div.id === active }"
      @click="$emit('select', div.id)"
    >
      <img v-if="div.icon" class="icon" :src="`/icons/${div.icon}.png`" alt="" />
      <div class="labels">
        <div class="name">{{ divisionName(div.name) }}</div>
        <div class="sub">({{ div.subtitle }})</div>
      </div>
    </button>
  </nav>
</template>

<style scoped>
.sidebar {
  width: 190px;
  background: var(--panel);
  border-right: 1px solid var(--border);
  padding: 14px 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  flex-shrink: 0;
  overflow-y: auto;
}

.div-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 12px;
  background: transparent;
  border: 1px solid transparent;
  border-radius: 10px;
  cursor: pointer;
  text-align: left;
  color: var(--muted);
  transition: background 0.15s, border-color 0.15s;
}

.div-item:hover {
  background: var(--card);
}

.div-item.active {
  background: rgba(201, 164, 92, 0.08);
  border-color: var(--gold-dim);
  color: var(--text);
}

.icon {
  width: 34px;
  height: 34px;
  object-fit: contain;
  flex-shrink: 0;
}

.name {
  font-size: 14px;
  font-weight: 600;
}

.sub {
  font-size: 11px;
  color: var(--muted);
  margin-top: 2px;
}

@media (max-width: 900px) {
  .sidebar {
    width: 64px;
    padding: 14px 8px;
  }
  .labels {
    display: none;
  }
  .div-item {
    justify-content: center;
    padding: 10px 0;
  }
}
</style>