<template>
  <div class="ambient-bar">
    <button class="amb-toggle" :class="{ on }" @click="toggle" :title="on ? '关闭白噪音' : '播放白噪音'">
      {{ on ? '🔊' : '🔈' }}
    </button>
    <select class="amb-type" v-model="type" @change="onTypeChange" :disabled="!on">
      <option v-for="t in types" :key="t" :value="t">{{ labels[t] }}</option>
    </select>
    <input
      class="amb-vol"
      type="range"
      min="0"
      max="1"
      step="0.05"
      v-model.number="volume"
      @input="onVolume"
      :disabled="!on"
      title="音量"
    />
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import {
  AMBIENT_LABELS,
  AMBIENT_TYPES,
  clampVolume,
  getAmbientEngine,
  loadAmbientPrefs,
  saveAmbientPrefs,
  type AmbientType,
} from '../services/ambient'

const types = AMBIENT_TYPES
const labels = AMBIENT_LABELS
const engine = getAmbientEngine()

const on = ref(engine.isPlaying)
const type = ref<AmbientType>('rain')
const volume = ref(0.5)

onMounted(() => {
  const prefs = loadAmbientPrefs(window.localStorage)
  type.value = prefs.type
  volume.value = prefs.volume
  if (engine.isPlaying) {
    // 视图切换后回来：跟随引擎真实状态
    on.value = true
    if (engine.currentType) type.value = engine.currentType
  }
})

async function toggle(): Promise<void> {
  if (on.value) {
    engine.stop()
    on.value = false
  } else {
    await engine.start(type.value, volume.value)
    on.value = true
  }
}

function onTypeChange(): void {
  if (on.value) void engine.update(type.value)
  persist()
}

function onVolume(): void {
  volume.value = clampVolume(volume.value)
  if (on.value) void engine.update(undefined, volume.value)
  persist()
}

function persist(): void {
  saveAmbientPrefs(window.localStorage, { type: type.value, volume: volume.value })
}

watch(on, (v) => {
  if (!v) return
  persist()
})
</script>

<style scoped>
.ambient-bar {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  border-radius: 999px;
  background: var(--card, #fff);
  border: 1px solid var(--line, #e8e2d9);
}
.amb-toggle {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  border: none;
  cursor: pointer;
  font-size: 16px;
  background: var(--line, #eee);
  transition: background 0.15s;
}
.amb-toggle.on {
  background: var(--primary, #f2a35e);
}
.amb-type {
  border: none;
  background: transparent;
  font-size: 13px;
  cursor: pointer;
}
.amb-vol {
  width: 90px;
}
</style>
