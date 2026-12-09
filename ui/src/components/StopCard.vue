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
  <button class="card" :class="{ on }" @click="$emit('toggle')">
    <img
      class="pipe"
      :src="`/pipes/${stop.pipe || 'pipe_silver_05'}.png`"
      :alt="stop.name"
    />
    <span class="name">{{ stop.name }}</span>
    <span class="switch" :class="{ on }">
      <span class="knob"></span>
    </span>
  </button>
</template>

<style scoped>
.card {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 12px 16px;
  background: var(--card);
  border: 1px solid var(--border-soft);
  border-radius: 12px;
  cursor: pointer;
  color: var(--text);
  transition: border-color 0.15s, background 0.15s;
  min-height: 92px;
}

.card:hover {
  border-color: var(--border);
}

.card.on {
  border-color: rgba(47, 191, 113, 0.35);
}

.pipe {
  height: 72px;
  width: 42px;
  object-fit: contain;
  flex-shrink: 0;
}

.name {
  flex: 1;
  font-size: 15px;
  font-weight: 500;
  text-align: left;
  line-height: 1.25;
}

.switch {
  width: 44px;
  height: 24px;
  border-radius: 12px;
  background: var(--switch-off);
  position: relative;
  flex-shrink: 0;
  transition: background 0.2s;
}

.switch.on {
  background: var(--green);
}

.knob {
  position: absolute;
  top: 3px;
  left: 3px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: #dfe3e8;
  transition: transform 0.2s;
}

.switch.on .knob {
  transform: translateX(20px);
  background: #fff;
}
</style>