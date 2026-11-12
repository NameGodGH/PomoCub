<template>
  <div class="shell">
    <aside class="sidebar">
      <div class="logo">
        <span class="logo-bear">🐻</span>
        <div class="logo-text">
          <b>小熊蕃茄</b>
          <i>PomoCub</i>
        </div>
      </div>
      <nav class="nav">
        <button
          v-for="item in navItems"
          :key="item.key"
          class="nav-item"
          :class="{ active: page === item.key }"
          @click="page = item.key"
        >
          <span class="nav-icon">{{ item.icon }}</span>
          <span>{{ item.label }}</span>
        </button>
      </nav>
      <div class="sidebar-foot">
        <div class="mini-bear">
          <BearAvatar :mood="store.bearMood" :size="44" />
        </div>
        <div class="gaokao-chip">
          <template v-if="days !== null">距高考 <b>{{ days }}</b> 天</template>
        </div>
      </div>
    </aside>

    <main class="main">
      <Today v-if="page === 'today'" />
      <Tasks v-else-if="page === 'tasks'" />
      <Focus v-else-if="page === 'focus'" />
      <BearPage v-else-if="page === 'bear'" />
      <Stats v-else-if="page === 'stats'" />
      <Settings v-else-if="page === 'settings'" />
    </main>

    <!-- 小熊气泡 -->
    <transition name="fade">
      <div v-if="store.bubble" class="bubble" :class="store.bubble.kind">
        <span class="bubble-icon">{{ bubbleIcon }}</span>
        {{ store.bubble.message }}
      </div>
    </transition>

    <!-- 首次使用向导 -->
    <Onboarding v-if="showOnboarding" @done="onOnboardingDone" />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useAppStore } from './stores/app'
import { daysUntilGaokao } from '../../shared/types'
import BearAvatar from './components/BearAvatar.vue'
import Onboarding from './components/Onboarding.vue'
import Today from './pages/Today.vue'
import Tasks from './pages/Tasks.vue'
import Focus from './pages/Focus.vue'
import BearPage from './pages/Bear.vue'
import Stats from './pages/Stats.vue'
import Settings from './pages/Settings.vue'

const store = useAppStore()
const page = ref<'today' | 'tasks' | 'focus' | 'bear' | 'stats' | 'settings'>('today')
const showOnboarding = ref(false)

const navItems = [
  { key: 'today', icon: '🏠', label: '今日' },
  { key: 'tasks', icon: '✅', label: '任务' },
  { key: 'focus', icon: '🍅', label: '专注' },
  { key: 'bear', icon: '🐻', label: '小熊' },
  { key: 'stats', icon: '📊', label: '统计' },
  { key: 'settings', icon: '⚙️', label: '设置' }
] as const

const days = computed(() => {
  try {
    return daysUntilGaokao(store.settings.gaokaoDate)
  } catch {
    return null
  }
})

const bubbleIcon = computed(() => {
  const k = store.bubble?.kind
  if (k === 'cheer') return '🎉'
  if (k === 'remind') return '🐻'
  if (k === 'comfort') return '🫂'
  if (k === 'away-ask') return '🤔'
  return '💬'
})

// 主题跟随设置
watch(
  () => [store.settings.theme, prefersDark()],
  () => applyTheme(),
  { immediate: false }
)

function prefersDark(): boolean {
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false
}

function applyTheme(): void {
  const t = store.settings.theme
  const dark = t === 'dark' || (t === 'auto' && prefersDark())
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light')
}

function onOnboardingDone(): void {
  showOnboarding.value = false
  void store.loadAll()
}

// 设置页触发「重新运行向导」
watch(
  () => store.settings.onboardingDone,
  (done) => {
    if (!done) showOnboarding.value = true
  }
)

onMounted(async () => {
  store.listen()
  await store.loadAll()
  applyTheme()
  showOnboarding.value = !store.settings.onboardingDone
  // 专注开始时自动切到专注页
  // （由 Focus 页自身监听）
})
</script>

<style scoped>
.shell {
  display: flex;
  height: 100vh;
  overflow: hidden;
}

.sidebar {
  width: 190px;
  flex-shrink: 0;
  background: var(--card);
  border-right: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  padding: 18px 12px;
}

.logo {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 8px 16px;
}

.logo-bear {
  font-size: 30px;
}

.logo-text {
  display: flex;
  flex-direction: column;
  line-height: 1.15;
}

.logo-text b {
  font-size: 15px;
}

.logo-text i {
  font-style: normal;
  font-size: 11px;
  color: var(--text-2);
}

.nav {
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex: 1;
}

.nav-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 12px;
  font-size: 14px;
  color: var(--text-2);
  font-weight: 500;
  transition: all 0.15s;
  text-align: left;
}

.nav-item:hover {
  background: var(--bg-soft);
  color: var(--text);
}

.nav-item.active {
  background: var(--primary-soft);
  color: var(--primary);
  font-weight: 700;
}

.nav-icon {
  font-size: 17px;
  width: 22px;
  text-align: center;
}

.sidebar-foot {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding-top: 10px;
  border-top: 1px dashed var(--border);
}

.gaokao-chip {
  font-size: 12px;
  color: var(--text-2);
}

.gaokao-chip b {
  color: var(--primary);
  font-size: 15px;
}

.main {
  flex: 1;
  min-width: 0;
  height: 100vh;
  overflow: hidden;
}

/* 小熊气泡 */
.bubble {
  position: fixed;
  right: 24px;
  bottom: 24px;
  max-width: 340px;
  background: var(--card);
  border: 1px solid var(--border);
  box-shadow: var(--shadow);
  border-radius: 16px 16px 4px 16px;
  padding: 12px 16px;
  font-size: 13px;
  z-index: 300;
  animation: popIn 0.25s ease;
}

.bubble.remind {
  border-color: var(--primary);
}

.bubble-icon {
  margin-right: 6px;
}
</style>
