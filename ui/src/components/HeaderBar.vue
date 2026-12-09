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
  <header class="header">
    <div class="brand">
      <img class="logo" src="/icons/logo.png" alt="Grand Orgue" />
      <div class="titles">
        <h1>Grand Orgue</h1>
        <div class="subtitle">{{ t('app.subtitle') }}</div>
      </div>
    </div>

    <div class="right">
      <div class="conn">
        <span class="dot" :class="health ? 'ok' : 'bad'"></span>
        <div class="conn-text">
          <div class="conn-label">{{ health ? t('header.connected') : t('header.disconnected') }}</div>
          <div class="conn-church">{{ church }}</div>
        </div>
      </div>

      <div
        v-if="health"
        class="midi"
        :class="{ live: health.midi.available }"
        :title="health.midi.available ? t('header.midiTooltip', { output: health.midi.output }) : t('header.demoTooltip')"
      >
        <span class="midi-dot"></span>
        <span class="midi-label">MIDI</span>
      </div>

      <button
        class="gear"
        :title="t('header.mapping')"
        @click="$emit('open-mapping')"
      >
        <img src="/icons/icon_note.png" :alt="t('header.mapping')" />
      </button>

      <button class="gear" :title="t('header.settings')" @click="$emit('open-settings')">
        <img src="/icons/icon_gear.png" :alt="t('header.settings')" />
      </button>
    </div>
  </header>
</template>

<style scoped>
.header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 22px;
  background: var(--panel);
  border-bottom: 1px solid var(--border);
  flex-shrink: 0;
}

.brand {
  display: flex;
  align-items: center;
  gap: 14px;
}

.logo {
  width: 42px;
  height: 42px;
  object-fit: contain;
}

.titles h1 {
  font-family: Georgia, 'Times New Roman', serif;
  font-size: 24px;
  font-weight: 600;
  letter-spacing: 0.5px;
  line-height: 1.1;
}

.subtitle {
  color: var(--muted);
  font-size: 10px;
  letter-spacing: 3px;
  text-transform: uppercase;
  margin-top: 3px;
}

.right {
  display: flex;
  align-items: center;
  gap: 18px;
}

.conn {
  display: flex;
  align-items: center;
  gap: 9px;
}

.dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: var(--red);
  flex-shrink: 0;
}

.dot.ok {
  background: var(--green);
  box-shadow: 0 0 6px rgba(47, 191, 113, 0.6);
}

.conn-label {
  font-size: 13px;
  font-weight: 600;
}

.conn-church {
  font-size: 11px;
  color: var(--muted);
}

.midi {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  border: 1px solid var(--border);
  border-radius: 20px;
  cursor: default;
}

.midi-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--switch-off);
}

.midi.live .midi-dot {
  background: var(--green);
  box-shadow: 0 0 5px rgba(47, 191, 113, 0.6);
}

.midi-label {
  font-size: 11px;
  letter-spacing: 1px;
  color: var(--muted);
}

.midi.live .midi-label {
  color: var(--text);
}

.gear {
  background: transparent;
  border: none;
  cursor: pointer;
  padding: 6px;
  border-radius: 8px;
  display: flex;
}

.gear:hover {
  background: var(--card);
}

.gear img {
  width: 24px;
  height: 24px;
  object-fit: contain;
}

@media (max-width: 640px) {
  .conn-text {
    display: none;
  }
  .titles h1 {
    font-size: 19px;
  }
}
</style>