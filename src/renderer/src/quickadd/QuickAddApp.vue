<template>
  <div class="qa">
    <span class="qa-icon">{{ isNote ? '📝' : '⚡' }}</span>
    <input
      ref="inputEl"
      v-model="text"
      :placeholder="isNote ? '想到什么？记到当前专注上…（回车保存）' : '快速添加今日任务，回车创建…'"
      @keydown.enter="submit"
      @keydown.esc="close"
    />
    <span class="qa-hint">Esc 关闭</span>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { api } from '../api'

const props = defineProps<{ mode?: 'task' | 'note' }>()
const isNote = props.mode === 'note'
const text = ref('')
const inputEl = ref<HTMLInputElement | null>(null)

function close(): void {
  window.close()
}

async function submit(): Promise<void> {
  const v = text.value.trim()
  if (!v) {
    close()
    return
  }
  await api.quickAdd(isNote ? 'note' : 'task', v)
  setTimeout(close, 80)
}

onMounted(() => {
  document.documentElement.style.background = 'transparent'
  document.body.style.background = 'transparent'
  inputEl.value?.focus()
})
</script>

<style>
html,
body {
  background: transparent !important;
  overflow: hidden;
}
</style>

<style scoped>
.qa {
  height: 100vh;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 16px;
  background: var(--card);
  border-radius: 14px;
  border: 1px solid var(--border);
  box-shadow: 0 10px 40px rgba(70, 45, 25, 0.3);
  -webkit-app-region: drag;
}

.qa input {
  flex: 1;
  -webkit-app-region: no-drag;
  font-size: 14px;
  padding: 10px 14px;
  border: none;
  background: transparent;
}

.qa-icon {
  font-size: 20px;
}

.qa-hint {
  font-size: 11px;
  color: var(--text-2);
  white-space: nowrap;
}
</style>
