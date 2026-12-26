<template>
  <div class="shell">
    <aside class="sidebar">
      <div class="logo">
        <span class="logo-bear">🐻</span>
        <div class="logo-text">
          <b>小熊番茄</b>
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
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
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

// 主题跟随设置（系统深浅色由 mediaQuery 监听，prefersDark() 本身不是响应式依赖）
watch(
  () => [store.settings.theme, store.settings.colorTheme],
  () => applyTheme(),
  { immediate: false }
)

/** 系统深浅色媒体查询：theme === 'auto' 时跟随，必须显式监听 change */
const darkMedia: MediaQueryList | null =
  typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null
function onSystemThemeChange(): void {
  applyTheme()
}

function prefersDark(): boolean {
  return darkMedia?.matches ?? false
}

function applyTheme(): void {
  const t = store.settings.theme
  const dark = t === 'dark' || (t === 'auto' && prefersDark())
  const el = document.documentElement
  el.setAttribute('data-theme', dark ? 'dark' : 'light')
  el.setAttribute('data-color', store.settings.colorTheme ?? 'cream')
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
  darkMedia?.addEventListener('change', onSystemThemeChange)
  showOnboarding.value = !store.settings.onboardingDone
  // 专注开始时自动切到专注页
  // （由 Focus 页自身监听）
})

onBeforeUnmount(() => {
  darkMedia?.removeEventListener('change', onSystemThemeChange)
})
</script>

<style scoped>
.shell {
  display: flex;
  height: 100vh;
  overflow: hidden;
}

.sidebar {
  width: 198px;
  flex-shrink: 0;
  background: color-mix(in srgb, var(--card) 72%, transparent);
  backdrop-filter: blur(10px);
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
  font-size: 26px;
  width: 42px;
  height: 42px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--primary-soft);
  border-radius: 14px;
  box-shadow: var(--shadow-sm);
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
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 12px;
  font-size: 14px;
  color: var(--text-2);
  font-weight: 500;
  transition: all 0.15s ease;
  text-align: left;
}

.nav-item:hover {
  background: var(--bg-soft);
  color: var(--text);
  transform: translateX(2px);
}

.nav-item.active {
  background: linear-gradient(90deg, var(--primary-soft), color-mix(in srgb, var(--primary-soft) 30%, transparent));
  color: var(--primary);
  font-weight: 700;
  box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--primary) 22%, transparent);
}

.nav-item.active::before {
  content: '';
  position: absolute;
  left: -1px;
  top: 50%;
  transform: translateY(-50%);
  width: 3.5px;
  height: 18px;
  border-radius: 3px;
  background: var(--primary);
}

.nav-icon {
  font-size: 17px;
  width: 22px;
  text-align: center;
  transition: transform 0.15s ease;
}

.nav-item:hover .nav-icon {
  transform: scale(1.15);
}

.mini-bear {
  animation: bob 4s ease-in-out infinite;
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
  color: var(--primary);
  background: var(--primary-soft);
  border-radius: 999px;
  padding: 4px 14px;
  font-weight: 600;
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
  background: color-mix(in srgb, var(--card) 90%, transparent);
  backdrop-filter: blur(8px);
  border: 1px solid var(--border);
  border-left-width: 3px;
  box-shadow: var(--shadow-lg);
  border-radius: 16px 16px 4px 16px;
  padding: 12px 16px;
  font-size: 13px;
  z-index: 300;
  animation: popIn 0.25s ease;
}

.bubble.remind {
  border-color: var(--primary);
  border-left-color: var(--primary);
}

.bubble.cheer {
  border-left-color: var(--green);
}

.bubble.comfort {
  border-left-color: var(--blue);
}

.bubble.away-ask {
  border-left-color: var(--accent);
}

.bubble-icon {
  margin-right: 6px;
}
</style>
