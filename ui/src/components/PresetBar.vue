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
  <footer class="preset-bar">
    <div class="presets">
      <span class="label">{{ t('presets.label') }}</span>
      <div class="buttons">
        <button
          v-for="id in presets"
          :key="id"
          class="preset-btn"
          :class="{ active: id === selected }"
          @click="$emit('select', id)"
        >
          <img src="/icons/icon_preset.png" alt="" />
          <span>{{ t('presets.preset', { id }) }}</span>
        </button>
      </div>
    </div>

    <div class="right">
      <div class="master">
        <span class="label">{{ t('presets.allVoices') }}</span>
        <button class="switch" :class="{ on: allOn }" @click="$emit('master', !allOn)">
          <span class="knob"></span>
        </button>
      </div>

      <div class="divider"></div>

      <button class="reset" :title="t('presets.turnOffAll')" @click="$emit('reset')">
        <img src="/icons/icon_trash.png" alt="" />
      </button>

      <div class="state">
        <div class="state-label">{{ t('presets.currentState') }}</div>
        <div class="state-count">{{ t('presets.activeStops', { active: activeCount, total }) }}</div>
      </div>
    </div>
  </footer>
</template>

<style scoped>
.preset-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  padding: 12px 22px;
  background: var(--panel);
  border-top: 1px solid var(--border);
  flex-shrink: 0;
  flex-wrap: wrap;
}

.presets {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.label {
  color: var(--muted);
  font-size: 11px;
  letter-spacing: 2px;
  text-transform: uppercase;
  white-space: nowrap;
}

.buttons {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.preset-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 11px;
  background: var(--card);
  border: 1px solid var(--border-soft);
  border-radius: 10px;
  color: var(--muted);
  font-size: 12.5px;
  cursor: pointer;
  transition: border-color 0.15s, color 0.15s, background 0.15s;
}

.preset-btn:hover {
  border-color: var(--border);
  color: var(--text);
}

.preset-btn.active {
  border-color: var(--gold);
  color: var(--gold);
  background: rgba(201, 164, 92, 0.08);
}

.preset-btn img {
  width: 16px;
  height: 16px;
  object-fit: contain;
}

.right {
  display: flex;
  align-items: center;
  gap: 16px;
}

.master {
  display: flex;
  align-items: center;
  gap: 10px;
}

.switch {
  width: 44px;
  height: 24px;
  border-radius: 12px;
  background: var(--switch-off);
  border: none;
  position: relative;
  cursor: pointer;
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

.divider {
  width: 1px;
  height: 34px;
  background: var(--border);
}

.reset {
  background: transparent;
  border: none;
  cursor: pointer;
  padding: 6px;
  border-radius: 8px;
  display: flex;
}

.reset:hover {
  background: var(--card);
}

.reset img {
  width: 22px;
  height: 22px;
  object-fit: contain;
}

.state {
  text-align: right;
}

.state-label {
  font-size: 13px;
  font-weight: 600;
}

.state-count {
  font-size: 11px;
  color: var(--muted);
  margin-top: 2px;
}

@media (max-width: 700px) {
  .preset-bar {
    justify-content: center;
  }
  .state {
    text-align: center;
  }
}
</style>