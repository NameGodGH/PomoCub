<template>
  <div class="page today">
    <!-- 倒计时：高考 + 自定义考试（如浙江首考） -->
    <div class="countdown-row">
      <div v-if="days !== null" class="card countdown" :style="{ background: 'linear-gradient(135deg, ' + gradA + ',' + gradB + ')' }">
      <div class="cd-left">
        <div class="cd-num">{{ days }}</div>
        <div class="cd-unit">天</div>
      </div>
      <div class="cd-right">
        <div class="cd-title">距离高考（{{ store.settings.gaokaoDate }}）</div>
        <div class="cd-dream" v-if="store.settings.dreamSchool">🎯 目标：{{ store.settings.dreamSchool }}</div>
        <div class="cd-dream" v-else>写下的目标，就是每天的理由 ✍️（在小熊页许愿）</div>
        <div class="cd-stat">
          今日 {{ summary?.focusCount ?? 0 }} 个专注 · {{ humanDuration(summary?.focusSeconds ?? 0) }}
          <template v-if="summary && summary.taskTotal > 0">
            · 任务 {{ summary.taskDone }}/{{ summary.taskTotal }}
          </template>
        </div>
      </div>
      <BearAvatar class="cd-bear" mood="cheer" :size="86" />
      </div>

      <div v-if="extraDays !== null" class="card countdown extra">
        <div class="cd-left">
          <div class="cd-num">{{ extraDays }}</div>
          <div class="cd-unit">天</div>
        </div>
        <div class="cd-right">
          <div class="cd-title">距离{{ store.settings.extraExamName }}（{{ store.settings.extraExamDate }}）</div>
          <div class="cd-dream">🚩 首考在即，稳住节奏，一科一科拿下！</div>
          <div class="cd-stat">设置中可自定义名称与日期</div>
        </div>
      </div>
    </div>

    <!-- 今日专注目标 -->
    <div v-if="goal > 0" class="card goal-card">
      <div class="goal-head">
        <b>🎯 今日目标</b>
        <span class="goal-num">{{ done }}/{{ goal }} 个番茄</span>
        <span v-if="done >= goal" class="goal-done">达成！🎉</span>
        <span v-else class="goal-left">还差 {{ goal - done }} 个</span>
      </div>
      <div class="goal-bar"><i :style="{ width: Math.min(100, (done / goal) * 100) + '%' }"></i></div>
    </div>

    <!-- 本周科目目标 -->
    <div v-if="weekRows.length" class="card goal-card">
      <div class="wk-chips">
        <span class="wk-chip" v-for="w in weekRows" :key="String(w.subjectId)" :class="{ hit: w.done >= w.goal }">
          <i class="wk-dot" :style="{ background: w.subjectColor }"></i>
          {{ w.subjectName }} {{ w.done }}/{{ w.goal }}
        </span>
      </div>
    </div>

    <!-- 艾宾浩斯复习 -->
    <div v-if="reviews.length && store.settings.ebbinghausEnabled !== false" class="card review-card">
      <div class="tl-head">
        <h3>🔁 今天该复习</h3>
        <span class="hint">遗忘曲线安排 · 共 {{ reviews.length }} 项</span>
      </div>
      <div class="task-rows">
        <div v-for="r in reviews" :key="r.id" class="task-row">
          <span class="dot" :style="{ background: subjectColor(r.subjectId) }"></span>
          <div class="tr-main">
            <div class="tr-title">{{ r.title }}</div>
            <div class="tr-meta">
              <span class="tag">第 {{ r.stage }}/5 轮</span>
              <span v-if="r.dueDayKey < todayKey" class="tag warn">逾期（原定 {{ r.dueDayKey }}）</span>
            </div>
          </div>
          <button class="btn small primary" @click="completeReview(r)">🧠 记住了</button>
        </div>
      </div>
      <p v-if="reviewsTomorrow.length" class="hint">🌙 明天预告：还有 {{ reviewsTomorrow.length }} 项复习等着你。</p>
    </div>

    <!-- 今日待办 -->
    <div class="today-list card">
      <div class="tl-head">
        <h3>📌 今日待办</h3>
        <div class="tl-actions">
          <button class="btn small" @click="showManual = true">➕ 补记专注</button>
          <button class="btn small" @click="postpone">📥 未完成顺延到明天</button>
        </div>
      </div>

      <div v-if="store.todayTasks.length === 0" class="empty">
        <BearAvatar mood="doubt" :size="64" />
        <p>今天还没有计划，从右边「任务」页挑几件事，或按 Alt+Shift+Q 快速添加～</p>
      </div>

      <div v-else class="task-rows">
        <div v-for="t in store.todayTasks" :key="t.id" class="task-row" :class="{ done: t.status === 'done' }">
          <button class="check" :class="{ checked: t.status === 'done' }" @click="toggle(t)">
            {{ t.status === 'done' ? '✓' : '' }}
          </button>
          <span class="dot" :style="{ background: subjectColor(t.subjectId) }"></span>
          <div class="tr-main">
            <div class="tr-title">{{ t.title }}</div>
            <div class="tr-meta">
              <span v-if="subjectName(t.subjectId)" class="tag">{{ subjectName(t.subjectId) }}</span>
              <span v-if="t.repeatRule !== 'none'" class="tag">🔁 {{ repeatLabel(t.repeatRule) }}</span>
              <span class="tag" :class="{ warn: t.actualPomodoros > t.estimatePomodoros }">
                🍅 {{ t.actualPomodoros }}/{{ t.estimatePomodoros }}
              </span>
              <span v-if="t.intercept !== 'follow'" class="tag">{{ interceptLabel(t.intercept) }}</span>
            </div>
          </div>
          <button
            v-if="t.status !== 'done'"
            class="btn small primary"
            @click="startFor(t)"
            :disabled="store.isFocusing"
          >
            🍅 专注
          </button>
        </div>
      </div>
    </div>

    <!-- 每日名言（30 分钟轮换，给学习打打气） -->
    <div class="card quote-card">
      <span class="q-mark">“</span>
      <div class="q-body">
        <p class="q-text">{{ quote.text }}</p>
        <p class="q-author">—— {{ quote.author }}</p>
      </div>
      <button class="q-refresh" title="换一条" @click="nextQuote">🔄</button>
      <span class="q-tip">每 30 分钟换一条</span>
    </div>

    <!-- 补记弹层 -->
    <div v-if="showManual" class="mask" @click.self="showManual = false">
      <div class="card manual">
        <h3>补记专注</h3>
        <p class="hint">忘开番茄钟但实际学习了？如实补上，统计更真实。</p>
        <label>任务
          <select v-model="manual.taskId">
            <option :value="null">（不关联）</option>
            <option v-for="t in store.allTasks.filter((x) => x.status === 'active')" :key="t.id" :value="t.id">
              {{ t.title }}
            </option>
          </select>
        </label>
        <label>专注了 <input type="number" v-model.number="manual.minutes" min="1" max="240" /> 分钟</label>
        <label>时间段
          <select v-model="manual.hoursAgo">
            <option :value="0">刚刚</option>
            <option :value="1">1 小时前</option>
            <option :value="2">2 小时前</option>
            <option :value="3">3 小时前</option>
          </select>
        </label>
        <div class="manual-foot">
          <button class="btn" @click="showManual = false">取消</button>
          <button class="btn primary" @click="submitManual">补记</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useAppStore } from '../stores/app'
import { api } from '../api'
import { clock, humanDuration } from '../../../shared/stats'
import { QUOTES } from '../../../shared/quotes'
import type { ReviewRecord, Task, TodaySummary } from '../../../shared/types'
import { daysUntilGaokao, localDayKey } from '../../../shared/types'
import BearAvatar from '../components/BearAvatar.vue'

const store = useAppStore()
/** 今天(YYYY-MM-DD)。用 ref 存:应用挂着跨天时,守望定时器发现日期变化就整页刷新 */
const todayKey = ref(localDayKey(new Date()))
let dayWatchTimer: ReturnType<typeof setInterval> | null = null
const summary = ref<TodaySummary | null>(null)
const intercepted = ref(0)
const showManual = ref(false)
const manual = ref({ taskId: null as number | null, minutes: 25, hoursAgo: 1 })

const goal = computed(() => store.settings.dailyGoalPomodoros ?? 0)
const done = computed(() => store.snapshot?.completedToday ?? summary.value?.focusCount ?? 0)
const weekRows = computed(() => store.weekRows)
const weekStart = computed(() => store.weekStart)

const days = computed(() => {
  void todayKey.value // 跨天时重新计算倒计时
  const d = daysUntilGaokao(store.settings.gaokaoDate)
  return d === null ? null : Math.max(0, d)
})

const gradA = computed(() => ((days.value ?? 0) <= 200 ? '#ff6b57' : '#ff9a57'))
const gradB = computed(() => ((days.value ?? 0) <= 200 ? '#ffb65c' : '#ffd28c'))

/** 自定义考试（如浙江首考）倒计时 */
const extraDays = computed(() => {
  void todayKey.value // 跨天时重新计算倒计时
  const d = store.settings.extraExamDate
  if (!d) return null
  const diff = new Date(d + 'T00:00:00').getTime() - new Date(new Date().toDateString()).getTime()
  return Number.isFinite(diff) ? Math.max(0, Math.round(diff / 86400000)) : null
})

/* 艾宾浩斯复习：今天到期（含逾期补露）+ 明天预告 */
const reviews = ref<ReviewRecord[]>([])
const reviewsTomorrow = ref<ReviewRecord[]>([])

async function loadReviews(): Promise<void> {
  try {
    reviews.value = await api.reviewsDue()
    reviewsTomorrow.value = await api.reviewsScheduledTomorrow()
  } catch {
    /* 功能开关关闭或旧库结构时静默 */
  }
}

async function completeReview(r: ReviewRecord): Promise<void> {
  await api.reviewComplete(r.id)
  await loadReviews()
}

/** 每日名言：30 分钟轮换 */
const quote = ref(QUOTES[0])
let quoteTimer: ReturnType<typeof setInterval> | null = null
function nextQuote(): void {
  if (QUOTES.length < 2) return
  let i = Math.floor(Math.random() * QUOTES.length)
  if (QUOTES[i] === quote.value) i = (i + 1) % QUOTES.length
  quote.value = QUOTES[i]
}
onMounted(() => {
  nextQuote()
  quoteTimer = setInterval(nextQuote, 30 * 60 * 1000)
  void loadReviews()
  /* 跨天守望:应用挂着过夜后,日期一变就刷新复习卡/待办/今日概览 */
  dayWatchTimer = setInterval(() => {
    const k = localDayKey(new Date())
    if (k === todayKey.value) return
    todayKey.value = k
    void loadReviews()
    void store.refreshTasks()
    void refreshSummary()
  }, 30 * 1000)
})
onUnmounted(() => {
  if (quoteTimer) clearInterval(quoteTimer)
  if (dayWatchTimer) clearInterval(dayWatchTimer)
})

function subjectColor(id: number | null): string {
  return store.subjects.find((s) => s.id === id)?.color ?? 'var(--border)'
}

function subjectName(id: number | null): string {
  return store.subjects.find((s) => s.id === id)?.name ?? ''
}

function repeatLabel(rule: string): string {
  if (rule === 'daily') return '每天'
  if (rule === 'weekly') return '每周'
  if (rule === 'weekday') return '工作日'
  return ''
}

function interceptLabel(i: string): string {
  if (i === 'strict') return '🛡️ 强拦截'
  if (i === 'gentle') return '🧸 温和'
  return ''
}

async function refreshSummary(): Promise<void> {
  const r = await api.statsToday()
  summary.value = r.summary
  intercepted.value = r.intercepted
}

async function toggle(t: Task): Promise<void> {
  if (t.status === 'done') await api.reopenTask(t.id)
  else await api.completeTask(t.id)
  await store.refreshTasks()
  if (t.status !== 'done') {
    store.say('cheer', `完成「${t.title}」！小熊给你点赞👍`)
  }
  await refreshSummary()
}

async function postpone(): Promise<void> {
  await api.postponeToday()
  await store.refreshTasks()
  store.say('comfort', '没完成的都挪到明天啦，今晚好好休息～')
}

async function startFor(t: Task): Promise<void> {
  await api.start({
    mode: 'pomodoro',
    taskId: t.id,
    plannedMinutes: store.settings.focusMinutes,
    discipline: store.settings.discipline
  })
  store.say('cheer', `「${t.title}」开始！我们一起专注～`)
}

async function submitManual(): Promise<void> {
  const startedAt = new Date(Date.now() - manual.value.hoursAgo * 3600_000 - manual.value.minutes * 60_000)
  const task = store.allTasks.find((t) => t.id === manual.value.taskId)
  await api.addManual(manual.value.taskId, task?.subjectId ?? null, manual.value.minutes, startedAt.toISOString())
  showManual.value = false
  await refreshSummary()
  store.say('cheer', `已补记 ${manual.value.minutes} 分钟专注！`)
}

onMounted(refreshSummary)
</script>

<style scoped>
.today {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.countdown-row {
  display: flex;
  gap: 14px;
}

.countdown-row .countdown {
  flex: 1;
  min-width: 0;
}

.countdown.extra {
  background: linear-gradient(135deg, #4c7ee8, #3cb8b4);
}

.countdown {
  display: flex;
  align-items: center;
  gap: 18px;
  color: #fff;
  padding: 20px 24px;
  position: relative;
  overflow: hidden;
  border-color: transparent;
}

/* 卡片里的两团柔光装饰 */
.countdown::before,
.countdown::after {
  content: '';
  position: absolute;
  border-radius: 50%;
  pointer-events: none;
}

.countdown::before {
  right: -50px;
  top: -70px;
  width: 200px;
  height: 200px;
  background: rgba(255, 255, 255, 0.14);
}

.countdown::after {
  left: -36px;
  bottom: -80px;
  width: 150px;
  height: 150px;
  background: rgba(255, 255, 255, 0.1);
}

.cd-left {
  display: flex;
  align-items: baseline;
}

.cd-num {
  font-size: 66px;
  font-weight: 800;
  line-height: 1;
  text-shadow: 0 3px 12px rgba(0, 0, 0, 0.18);
  font-variant-numeric: tabular-nums;
}

.cd-unit {
  font-size: 18px;
  margin-left: 6px;
  font-weight: 700;
}

.cd-right {
  flex: 1;
  z-index: 1;
}

.cd-title {
  font-size: 14px;
  font-weight: 700;
  opacity: 0.95;
}

.cd-dream {
  font-size: 13px;
  margin: 6px 0;
  opacity: 0.92;
}

.cd-stat {
  font-size: 12px;
  background: rgba(255, 255, 255, 0.22);
  border: 1px solid rgba(255, 255, 255, 0.3);
  backdrop-filter: blur(6px);
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.1);
  display: inline-flex;
  padding: 4px 12px;
  border-radius: 999px;
}

.cd-bear {
  position: absolute;
  right: 20px;
  bottom: -8px;
  opacity: 0.95;
  z-index: 1;
  animation: bob 4s ease-in-out infinite;
}

.tl-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
}

.tl-head h3 {
  font-size: 15px;
}

.tl-actions {
  display: flex;
  gap: 8px;
}

.empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding: 26px 0;
  color: var(--text-2);
  font-size: 13px;
  text-align: center;
}

/* 名言卡 */
.quote-card {
  position: relative;
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 18px 58px 18px 20px;
  background: linear-gradient(135deg, var(--card-2), var(--card));
  overflow: hidden;
}

.q-mark {
  font-size: 46px;
  font-family: Georgia, serif;
  color: var(--primary);
  line-height: 1;
  opacity: 0.85;
  flex-shrink: 0;
}

.q-body {
  flex: 1;
  min-width: 0;
}

.q-text {
  font-size: 15px;
  font-style: italic;
  font-weight: 600;
  line-height: 1.7;
}

.q-author {
  margin-top: 6px;
  font-size: 12px;
  color: var(--text-2);
  text-align: right;
}

.q-refresh {
  position: absolute;
  right: 14px;
  top: 50%;
  transform: translateY(-50%);
  font-size: 16px;
  opacity: 0.55;
  padding: 6px;
  transition: transform 0.35s ease, opacity 0.15s ease;
}

.q-refresh:hover {
  opacity: 1;
  transform: translateY(-50%) rotate(180deg);
}

.q-tip {
  position: absolute;
  right: 14px;
  bottom: 6px;
  font-size: 10px;
  color: var(--text-2);
  opacity: 0.7;
}

.task-rows {
  display: flex;
  flex-direction: column;
}

.task-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 8px;
  margin: 0 -8px;
  border-radius: 10px;
  border-bottom: 1px dashed var(--border);
  transition: background 0.15s ease;
}

.task-row:hover {
  background: var(--bg-soft);
}

.task-row:last-child {
  border-bottom: none;
}

.task-row.done .tr-title {
  text-decoration: line-through;
  color: var(--text-2);
}

.check {
  width: 22px;
  height: 22px;
  border-radius: 8px;
  border: 2px solid var(--border);
  color: #fff;
  font-size: 13px;
  line-height: 1;
  flex-shrink: 0;
  transition: all 0.15s ease;
}

.check:hover {
  border-color: var(--green);
}

.check.checked {
  background: var(--green);
  border-color: var(--green);
  animation: popIn 0.25s ease;
}

.tr-main {
  flex: 1;
  min-width: 0;
}

.tr-title {
  font-size: 14px;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.tr-meta {
  display: flex;
  gap: 6px;
  margin-top: 4px;
}

.tag.warn {
  color: var(--danger);
  background: #fde8e4;
}

.mask {
  position: fixed;
  inset: 0;
  background: rgba(60, 44, 32, 0.35);
  backdrop-filter: blur(3px);
  z-index: 400;
  display: flex;
  align-items: center;
  justify-content: center;
}

.manual {
  width: 380px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.manual h3 {
  font-size: 16px;
}

.hint {
  font-size: 12px;
  color: var(--text-2);
}

.manual label {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 13px;
}

.manual label input,
.manual label select {
  flex: 1;
}

.manual-foot {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}

.clock-hidden {
  display: none;
}

/* ---------- 今日目标 ---------- */
.goal-card {
  padding: 14px 18px;
}

.goal-head {
  display: flex;
  align-items: baseline;
  gap: 10px;
  margin-bottom: 8px;
}

.goal-num {
  font-size: 13px;
  color: var(--text-2);
}

.goal-left {
  font-size: 12px;
  color: var(--text-2);
}

.goal-done {
  font-size: 13px;
  color: #52a054;
  font-weight: 600;
}

.goal-bar {
  height: 10px;
  border-radius: 5px;
  background: rgba(128, 128, 128, 0.15);
  overflow: hidden;
}

.goal-bar i {
  display: block;
  height: 100%;
  background: linear-gradient(90deg, #e85d4c, #f0907f);
  border-radius: 5px;
  box-shadow: 0 0 10px rgba(232, 93, 76, 0.45);
  transition: width 0.4s ease;
}


/* ---- 本周科目目标 chips（v0.2.5） ---- */
.wk-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.wk-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--text, #3d2c1e) 8%, transparent);
  font-size: 12px;
}
.wk-chip.hit {
  background: color-mix(in srgb, #22a06b 14%, transparent);
  color: #1c7a52;
  font-weight: 600;
}
.wk-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  display: inline-block;
}
</style>
