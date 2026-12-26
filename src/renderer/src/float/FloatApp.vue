<template>
  <div
    class="float"
    :style="{ opacity: hovered ? 1 : settings.floatOpacity }"
    @mouseenter="hovered = true"
    @mouseleave="onCtPointerLeave"
    @contextmenu.prevent="menu = !menu"
  >
    <!-- 右键小菜单 -->
    <div v-if="menu" class="f-menu">
      <button @click="forceMode = 'timer'; menu = false">🍅 计时模式</button>
      <button @click="forceMode = 'plan'; menu = false">📋 计划模式</button>
      <button @click="forceMode = 'auto'; menu = false">✨ 自动</button>
      <button @click="hide">🙈 隐藏悬浮窗</button>
    </div>

    <!-- 头部（拖动区） -->
    <div class="f-head drag">
      <div class="f-head-row">
        <span class="f-bear">🐻<i v-if="dress" class="f-dress">{{ dress }}</i></span>
        <span class="f-title" v-if="mode === 'timer'">专注中</span>
        <span class="f-title" v-else>今日计划 {{ doneCount }}/{{ todayTasks.length }}</span>
        <span class="f-goal" v-if="settings.dailyGoalPomodoros > 0" :class="{ hit: (snapshot?.completedToday ?? 0) >= settings.dailyGoalPomodoros }">🍅{{ snapshot?.completedToday ?? 0 }}/{{ settings.dailyGoalPomodoros }}</span>
        <span class="f-gaokao" v-if="days !== null">{{ days }}天</span>
      </div>
      <div v-if="settings.dreamSchool" class="f-dream drag" :title="settings.dreamSchool">
        🎯 {{ settings.dreamSchool }}
      </div>
      <div v-if="settings.extraExamName && extraDays !== null" class="f-dream drag" :title="settings.extraExamName">
        📅 {{ settings.extraExamName }} {{ extraDays }} 天
      </div>
    </div>

    <!-- 计时模式 -->
    <div v-if="mode === 'timer'" class="f-timer drag" @dblclick="showMain">
      <div class="f-clock" :class="{ paused: snapshot?.state === 'paused' }">
        {{ clock(snapshot?.remainSeconds ?? 0) }}
      </div>
      <div class="f-task">
        <span class="dot" :style="{ background: snapshot?.subjectColor || '#ff6b57' }"></span>
        {{ snapshot?.taskTitle || '自由专注' }}
      </div>
      <div class="f-hint" v-if="snapshot?.state === 'paused'">已暂停（{{ snapshot.pauseCount }} 次）</div>
      <div class="f-hint" v-else-if="snapshot?.state === 'break' || snapshot?.state === 'long-break'">休息中～</div>
      <div class="f-hint" v-else>第 {{ snapshot?.cycleIndex }} 个番茄 · 不负此刻</div>
    </div>

    <!-- 计划模式 -->
    <div v-else class="f-plan">
      <div class="f-progress"><i :style="{ width: todayTasks.length ? (doneCount / todayTasks.length) * 100 + '%' : '0%' }"></i></div>
      <div
        v-for="t in todayTasks.slice(0, 5)"
        :key="t.id"
        class="f-item"
        :class="{ done: t.status === 'done' }"
      >
        <button class="no-drag f-check" :class="{ checked: t.status === 'done' }" @click="toggle(t)">
          {{ t.status === 'done' ? '✓' : '' }}
        </button>
        <span class="dot" :style="{ background: subjColor(t.subjectId) }"></span>
        <span class="f-item-title">{{ t.title }}</span>
        <span class="f-item-est">{{ estMin(t) }}</span>
      </div>
      <div v-if="todayTasks.length === 0" class="f-empty no-drag" @click="showMain">今天还没有计划，点这里添加 →</div>
      <div v-else-if="todayTasks.length > 5" class="f-more">还有 {{ todayTasks.length - 5 }} 项…</div>
    </div>

    <!-- 底部提示（点击穿透开启时） -->
    <div v-if="settings.floatClickThrough" class="f-ct-tip no-drag">已开启点击穿透：鼠标移上来即可操作</div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { api, onPcEvent } from '../api'
import { clock } from '../../../shared/stats'
import { daysUntilGaokao, defaultSettings, FLOAT_DRESSES, localDayKey } from '../../../shared/types'
import { resolveClickThroughMode } from '../../../shared/float-clickthrough'
import type { AppSettings, PomodoroSnapshot, Task } from '../../../shared/types'

const settings = ref<AppSettings>(defaultSettings())
const snapshot = ref<PomodoroSnapshot | null>(null)
const todayTasks = ref<Task[]>([])
const hovered = ref(false)
const menu = ref(false)
const forceMode = ref<'auto' | 'timer' | 'plan'>('auto')

/* ---- 点击穿透：开启后默认穿透（不挡课件），鼠标移到悬浮窗上自动恢复可点，移开自动穿透 ---- */
const ctMode = ref<'interactive' | 'passthrough'>('interactive')
let ctThrottle: number | null = null

function applyCtIgnore(): void {
  void api.setFloatClickThrough(ctMode.value === 'passthrough')
}

function onCtPointerMove(): void {
  if (settings.value.floatClickThrough !== true) return
  if (ctThrottle !== null) return
  ctThrottle = window.setTimeout(() => {
    ctThrottle = null
  }, 150)
  if (ctMode.value === 'interactive') return
  ctMode.value = resolveClickThroughMode('pointer-move')
  hovered.value = true
  applyCtIgnore()
}

function onCtPointerLeave(): void {
  hovered.value = false
  if (settings.value.floatClickThrough !== true) return
  if (ctMode.value === 'passthrough') return
  ctMode.value = resolveClickThroughMode('pointer-leave')
  applyCtIgnore()
}

watch(
  () => settings.value.floatClickThrough,
  (on) => {
    ctMode.value = resolveClickThroughMode(on ? 'feature-on' : 'feature-off')
    applyCtIgnore()
  }
)

onMounted(() => {
  document.addEventListener('mousemove', onCtPointerMove)
  darkMedia?.addEventListener('change', onSystemThemeChange)
})

onBeforeUnmount(() => {
  document.removeEventListener('mousemove', onCtPointerMove)
  if (ctThrottle !== null) clearTimeout(ctThrottle)
  darkMedia?.removeEventListener('change', onSystemThemeChange)
})

/* ---- 主题：悬浮窗是独立窗口（同 html），自己设 data-theme / data-color ---- */
/** 系统深浅色媒体查询：theme === 'auto' 时跟随，change 必须显式监听（matchMedia().matches 不是响应式依赖） */
const darkMedia: MediaQueryList | null =
  typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null
function onSystemThemeChange(): void {
  applyFloatTheme()
}

function prefersDark(): boolean {
  return darkMedia?.matches ?? false
}

function applyFloatTheme(): void {
  const t = settings.value.theme
  const dark = t === 'dark' || (t === 'auto' && prefersDark())
  const el = document.documentElement
  el.setAttribute('data-theme', dark ? 'dark' : 'light')
  el.setAttribute('data-color', settings.value.colorTheme ?? 'cream')
}

watch(
  () => [settings.value.theme, settings.value.colorTheme],
  () => applyFloatTheme(),
  { immediate: true }
)

const dress = computed(() => FLOAT_DRESSES.find((d) => d.id === settings.value.floatDress)?.emoji ?? '')

/** 跨天时强制重算倒计时(浮窗无日期守望,60s 心跳足够) */
const dayTick = ref(0)
const extraDayTimer = setInterval(() => { dayTick.value++ }, 60000)
onBeforeUnmount(() => clearInterval(extraDayTimer))

/** 任务计划用时标签:分钟字段优先,旧数据回退番茄数×专注时长 */
function estMin(t: Task): string {
  const m = t.estimateMinutes ?? t.estimatePomodoros * settings.value.focusMinutes
  return m + 'min'
}

const days = computed(() => {
  void dayTick.value
  try {
    return daysUntilGaokao(settings.value.gaokaoDate)
  } catch {
    return null
  }
})

/** 自定义考试(如浙江首考)倒计时 */
const extraDays = computed(() => {
  void dayTick.value
  const d = settings.value.extraExamDate
  if (!d) return null
  const diff = new Date(d + 'T00:00:00').getTime() - new Date(new Date().toDateString()).getTime()
  return Number.isFinite(diff) ? Math.max(0, Math.round(diff / 86400000)) : null
})

const mode = computed<'timer' | 'plan'>(() => {
  if (forceMode.value !== 'auto') return forceMode.value
  const st = snapshot.value?.state
  return st === 'focusing' || st === 'paused' || st === 'break' || st === 'long-break' ? 'timer' : 'plan'
})

const doneCount = computed(() => todayTasks.value.filter((t) => t.status === 'done').length)

const subjectColors = ref<Record<number, string>>({})

function subjColor(id: number | null): string {
  return id === null ? '#bbb' : (subjectColors.value[id] ?? '#bbb')
}

async function toggle(t: Task): Promise<void> {
  if (t.status === 'done') await api.updateTask(t.id, { status: 'active' } as Partial<Task>)
  else await api.completeTask(t.id)
  todayTasks.value = await api.listToday()
}

function showMain(): void {
  void api.showMain()
}

async function hide(): Promise<void> {
  await api.patchSettings({ floatEnabled: false })
}

onMounted(async () => {
  document.documentElement.style.background = 'transparent'
  document.body.style.background = 'transparent'
  settings.value = await api.getSettings()
  applyFloatTheme()
  snapshot.value = await api.snapshot()
  todayTasks.value = await api.listToday()
  // 科目颜色映射（轻量拉取）
  const subjects = await api.listSubjects()
  for (const s of subjects) subjectColors.value[s.id] = s.color

  let floatDayKey = localDayKey()
  onPcEvent((e) => {
    if (e.type === 'snapshot') {
      snapshot.value = e.data as PomodoroSnapshot
      // 跨午夜：任务列表按天过滤，日期变了重查一次，避免昨天的完成项残留（snapshot 每秒都到，检测零成本）
      const k = localDayKey()
      if (k !== floatDayKey) {
        floatDayKey = k
        void api.listToday().then((l) => (todayTasks.value = l))
      }
    } else if (e.type === 'tasks-changed') void api.listToday().then((l) => (todayTasks.value = l))
    else if (e.type === 'settings-changed') settings.value = e.data as AppSettings
  })
})
</script>

<style>
/* 悬浮窗：窗口透明，仅组件本体可见 */
html,
body {
  background: transparent !important;
}
</style>

<style scoped>
.float {
  /* Windows 无边框窗口带约 2px 隐形 resize 边,内容铺满 100vw/vh 时下侧圆角会被窗口裁成直角:
     四边各缩 2px,圆角完整可见 */
  position: fixed;
  inset: 2px;
  background: var(--card);
  border-radius: 18px;
  border: 1px solid var(--border);
  box-shadow: 0 12px 40px rgba(70, 45, 25, 0.28);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  transition: opacity 0.25s ease;
}

.drag {
  -webkit-app-region: drag;
}

.no-drag,
.no-drag * {
  -webkit-app-region: no-drag;
}

.f-head {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 7px 12px;
  background: linear-gradient(135deg, color-mix(in srgb, var(--primary) 86%, #fff), var(--primary));
  color: #fff;
  font-size: 12px;
  font-weight: 700;
}

.f-head-row {
  display: flex;
  align-items: center;
  gap: 7px;
}

.f-dream {
  font-size: 10px;
  font-weight: 600;
  opacity: 0.92;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.f-bear {
  font-size: 15px;
  position: relative;
}

.f-dress {
  position: absolute;
  top: -7px;
  right: -9px;
  font-size: 10px;
  font-style: normal;
  line-height: 1;
  filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.25));
}

.f-title {
  flex: 1;
}

.f-gaokao {
  background: rgba(255, 255, 255, 0.25);
  border-radius: 999px;
  padding: 1px 8px;
  font-size: 11px;
}

.f-goal {
  font-size: 11px;
  color: var(--text-2);
  background: rgba(128, 128, 128, 0.14);
  border-radius: 8px;
  padding: 1px 7px;
}

.f-goal.hit {
  background: rgba(82, 160, 84, 0.25);
  color: #52a054;
  font-weight: 600;
  box-shadow: 0 0 8px rgba(82, 160, 84, 0.3);
}

.f-timer {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 5px;
  padding: 8px;
  cursor: pointer;
}

.f-clock {
  font-size: 40px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  color: var(--text);
  text-shadow: 0 2px 10px rgba(255, 107, 87, 0.16);
}

.f-clock.paused {
  color: var(--text-2);
}

.f-task {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 600;
  max-width: 100%;
  white-space: nowrap;
  overflow: hidden;
}

.f-hint {
  font-size: 11px;
  color: var(--text-2);
}

/* 计划模式 */
.f-plan {
  flex: 1;
  padding: 8px 12px;
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.f-progress {
  height: 5px;
  background: var(--bg-soft);
  border-radius: 4px;
  overflow: hidden;
  margin-bottom: 4px;
}

.f-progress i {
  display: block;
  height: 100%;
  background: linear-gradient(90deg, var(--accent), var(--primary));
  border-radius: 4px;
  transition: width 0.4s;
}

.f-item {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
}

.f-item.done .f-item-title {
  text-decoration: line-through;
  color: var(--text-2);
}

.f-check {
  width: 16px;
  height: 16px;
  border-radius: 6px;
  border: 1.5px solid var(--border);
  color: #fff;
  font-size: 10px;
  line-height: 1;
  flex-shrink: 0;
  cursor: pointer;
}

.f-check.checked {
  background: var(--green);
  border-color: var(--green);
}

.f-item-title {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.f-item-est {
  margin-left: auto;
  flex-shrink: 0;
  font-size: 10px;
  color: var(--text-2);
  opacity: 0.85;
}

.f-empty {
  font-size: 12px;
  color: var(--text-2);
  cursor: pointer;
}

.f-more {
  font-size: 11px;
  color: var(--text-2);
}

.f-ct-tip {
  font-size: 10px;
  color: var(--text-2);
  text-align: center;
  padding: 2px;
  background: var(--bg-soft);
}

/* 右键菜单 */
.f-menu {
  position: absolute;
  top: 34px;
  right: 8px;
  background: var(--card);
  border: 1px solid var(--border);
  border-radius: 12px;
  box-shadow: var(--shadow-lg);
  z-index: 10;
  display: flex;
  flex-direction: column;
  padding: 4px;
  animation: popIn 0.15s ease;
}

.f-menu button {
  -webkit-app-region: no-drag;
  padding: 7px 14px;
  font-size: 12px;
  border-radius: 8px;
  text-align: left;
}

.f-menu button:hover {
  background: var(--bg-soft);
}
</style>
