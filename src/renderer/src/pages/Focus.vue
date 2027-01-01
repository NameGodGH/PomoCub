<template>
  <div class="page focus">
    <!-- ========== 休息引导 ========== -->
    <div v-if="store.inBreak" class="break-view">
      <div class="card break-card">
        <BearAvatar mood="rest" :size="120" />
        <h2>{{ snapshot?.state === 'long-break' ? '长休息 ☕' : '休息一下 🌿' }}</h2>
        <div class="break-clock">{{ clock(snapshot?.remainSeconds ?? 0) }}</div>
        <div class="break-tips">
          <div class="bt">👀 <b>20-20-20</b><span>看 6 米外 20 秒，护眼</span></div>
          <div class="bt">💧 <b>喝口水</b><span>起来走两步更好</span></div>
          <div class="bt">🧘 <b>拉伸</b><span>肩颈手腕转一转</span></div>
        </div>
        <button class="btn" @click="skip">跳过休息</button>
        <AmbientBar style="margin-top: 12px" />
      </div>
    </div>

    <!-- ========== 专注中 ========== -->
    <div v-else-if="store.isFocusing" class="focus-view">
      <div class="mode-chip">{{ modeLabel }} · {{ guardLabel }}{{ snapshot?.discipline === 'strict' ? ' · 严格' : '' }}</div>
      <div class="big-clock" :class="{ paused: snapshot?.state === 'paused' }">
        {{ clock(snapshot?.remainSeconds ?? 0) }}
      </div>
      <div class="focus-task">
        <span class="dot" :style="{ background: snapshot?.subjectColor || 'var(--primary)' }"></span>
        {{ snapshot?.taskTitle || '自由专注' }}
        <span class="cycle" v-if="snapshot?.mode === 'pomodoro'">第 {{ snapshot?.cycleIndex }} 个番茄</span>
      </div>

      <div class="focus-actions">
        <button
          v-if="snapshot?.discipline !== 'strict' && snapshot?.state === 'focusing'"
          class="btn"
          @click="pause"
        >
          ⏸ 暂停
        </button>
        <button v-if="snapshot?.state === 'paused'" class="btn primary" @click="resume">▶️ 继续</button>
        <button class="btn danger" @click="showAbandon = true">🚪 放弃</button>
        <select v-if="store.todayTasks.length" class="switch" @change="onSwitch" title="换绑任务">
          <option :value="-1" disabled selected>🔄 换任务…</option>
          <option v-for="t in store.todayTasks.filter((x) => x.status === 'active' && x.id !== snapshot?.taskId)" :key="t.id" :value="t.id">
            {{ t.title }}
          </option>
        </select>
      </div>
      <div class="hint" v-if="snapshot?.discipline === 'strict'">严格模式：专注中不可暂停，坚持住！</div>
      <AmbientBar style="margin-top: 10px" />

      <!-- 专注速记：快捷键记下的、手动补的，都挂在这个番茄记录上 -->
      <div v-if="snapshot?.recordId" class="notes">
        <div class="n-head">
          ✏️ 专注速记
          <small>{{ notes.length ? notes.length + ' 条' : '想到什么就记下来，不打断计时' }} · Alt+Shift+N</small>
        </div>
        <ul v-if="notes.length" class="n-list">
          <li v-for="n in notes" :key="n.id">
            <span class="n-text">{{ n.content }}</span>
            <button class="n-del" title="删除这条速记" :disabled="noteBusy" @click="removeNote(n.id)">✕</button>
          </li>
        </ul>
        <div class="n-add">
          <input v-model="noteDraft" :maxlength="NOTE_MAX" placeholder="记一笔…（Enter 保存）" @keyup.enter="addNote" />
          <button class="btn small" :disabled="!noteDraft.trim() || noteBusy" @click="addNote">保存</button>
        </div>
      </div>
    </div>

    <!-- ========== 空闲：配置 + 确认卡 ========== -->
    <div v-else class="idle-view">
      <div class="card setup">
        <div class="modes">
          <button v-for="m in modes" :key="m.key" class="mode" :class="{ sel: mode === m.key }" @click="mode = m.key">
            <span class="mode-icon">{{ m.icon }}</span>
            <b>{{ m.label }}</b>
            <small>{{ m.tip }}</small>
          </button>
        </div>

        <div class="form">
          <label>绑定任务
            <select v-model="taskId">
              <option :value="null">不绑定（自由专注）</option>
              <option v-for="t in store.todayTasks.filter((x) => x.status === 'active')" :key="t.id" :value="t.id">
                {{ t.title }}{{ taskIntercept(t) }}
              </option>
            </select>
          </label>

          <template v-if="mode !== 'stopwatch'">
            <label>专注时长 <b>{{ minutes }} 分钟</b>
              <input type="range" min="5" max="120" step="5" v-model.number="minutes" />
            </label>
            <div class="quick-mins">
              <button v-for="m in [15, 25, 40, 50]" :key="m" class="btn small" :class="{ primary: minutes === m }" @click="minutes = m">
                {{ m }} 分钟
              </button>
            </div>
          </template>

          <label>自律模式
            <select v-model="discipline">
              <option value="lenient">宽容（可暂停，暂停会计入统计）</option>
              <option value="strict">严格（专注中不可暂停）</option>
            </select>
          </label>
        </div>

        <button class="btn primary big" @click="showConfirm = true">🚀 开始专注</button>
        <button class="btn big" @click="showExam = true">📝 模拟考</button>
        <p class="hint">快捷键：Alt+Shift+S 开始 / 暂停 · Alt+Shift+N 专注速记</p>
      </div>
    </div>

    <!-- 开始前确认卡（仪式感） -->
    <div v-if="showConfirm" class="mask" @click.self="showConfirm = false">
      <div class="card confirm">
        <BearAvatar mood="focus" :size="76" />
        <div class="cf-rows">
          <div class="cf"><span>🎯 任务</span><b>{{ taskTitle || '自由专注' }}</b></div>
          <div class="cf"><span>🛡️ 档位</span><b>{{ guardLabel }}</b></div>
          <div class="cf"><span>⏱ 时长</span><b>{{ mode === 'stopwatch' ? '正计时（不限时）' : minutes + ' 分钟' }}</b></div>
        </div>
        <p class="cf-say">「准备好了吗？我们一起搞定{{ mode === 'stopwatch' ? '这段时间' : `这 ${minutes} 分钟` }}！<br />浏览器里的娱乐标签，先和它说再见啦～」</p>
        <div class="cf-foot">
          <button class="btn" @click="showConfirm = false">再想想</button>
          <button class="btn primary" @click="confirmStart">开始专注 🚀</button>
        </div>
      </div>
    </div>

    <!-- 模拟考设置卡 -->
    <div v-if="showExam" class="mask" @click.self="showExam = false">
      <div class="card confirm">
        <BearAvatar mood="focus" :size="76" />
        <h3>📝 模拟考</h3>
        <p class="hint">像考场一样坐满一整段时间：强制严格档，走神会被挡回来并记录。</p>
        <label>绑定任务
          <select v-model="examTaskId">
            <option :value="0">自由专注（整卷）</option>
            <option v-for="t in store.todayTasks" :key="t.id" :value="t.id">{{ t.title }}</option>
          </select>
        </label>
        <div class="exam-presets">
          <button v-for="p in EXAM_PRESETS" :key="p.min" class="btn small" :class="{ primary: examMinutes === p.min }" @click="examMinutes = p.min">{{ p.min }} 分钟</button>
        </div>
        <div class="cf-foot">
          <button class="btn" @click="showExam = false">再想想</button>
          <button class="btn primary" @click="startExam">开考 ✊</button>
        </div>
      </div>
    </div>

    <!-- 考纪卡（考完/中断后弹出） -->
    <div v-if="examReport" class="mask" @click.self="examReport = null">
      <div class="card confirm">
        <BearAvatar mood="cheer" :size="76" />
        <h3>📋 考纪回顾</h3>
        <p class="cf-say" style="white-space: pre-wrap">{{ examReportText }}</p>
        <div class="cf-foot">
          <button class="btn primary" @click="examReport = null">知道了 🐻</button>
        </div>
      </div>
    </div>

    <!-- 放弃确认（温和/强拦截） -->
    <div v-if="showAbandon" class="mask" @click.self="showAbandon = false; holdDone = false">
      <div class="card abandon">
        <h3>确定要放弃这个番茄吗？</h3>
        <p class="hint">放弃会被如实记录（但小熊不会怪你）。</p>
        <label>理由（帮未来的你分析）
          <select v-model="abandonReason">
            <option>任务比预期难</option>
            <option>临时有事</option>
            <option>太累了，想休息</option>
            <option>选错任务了</option>
            <option>其他</option>
          </select>
        </label>

        <template v-if="pwNeeded">
          <label>自律密码
            <input type="password" v-model="abandonPw" @keyup.enter="abandon" />
          </label>
          <p class="hint" v-if="abandonMsg">{{ abandonMsg }}</p>
        </template>

        <!-- 温和：直接确认 -->
        <button v-if="!isStrictGuard" class="btn danger big" @click="abandon">放弃并记录</button>

        <!-- 强拦截：长按 5 秒冷静确认 -->
        <div v-else class="hold-zone">
          <button
            class="btn danger big hold"
            :style="{ '--p': holdProgress + '%' }"
            @pointerdown="holdStart"
            @pointerup="holdCancel"
            @pointerleave="holdCancel"
          >
            {{ holdDone ? '已确认，点击放弃' : '长按 5 秒冷静确认…' }}
          </button>
          <div class="hold-bar"><i :style="{ width: holdProgress + '%' }"></i></div>
        </div>
        <button class="btn ghost" @click="showAbandon = false; holdDone = false">再坚持一下</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useAppStore } from '../stores/app'
import { api } from '../api'
import { clock } from '../../../shared/stats'
import { EXAM_PRESETS, formatExamReport, type ExamReport } from '../../../shared/exam'
import { NOTES_MAX_CHARS, type QuickNoteRecord, type Task } from '../../../shared/types'
import BearAvatar from '../components/BearAvatar.vue'
import AmbientBar from '../components/AmbientBar.vue'

const store = useAppStore()
const snapshot = computed(() => store.snapshot)

const modes = [
  { key: 'pomodoro' as const, icon: '🍅', label: '标准番茄', tip: '专注+短休循环' },
  { key: 'stopwatch' as const, icon: '⏱️', label: '正计时', tip: '刷题不打断' },
  { key: 'countdown' as const, icon: '⏳', label: '倒计时', tip: '一次性不强制休息' }
]
const mode = ref<'pomodoro' | 'stopwatch' | 'countdown'>('pomodoro')
const minutes = ref(store.settings.focusMinutes)
const taskId = ref<number | null>(null)
const discipline = ref(store.settings.discipline)
const showConfirm = ref(false)
// ---------- 模拟考 ----------
const showExam = ref(false)
const examMinutes = ref(90)
const examTaskId = ref(0)
const examActive = ref(false)
const examStartedAt = ref('')
const examReport = ref<ExamReport | null>(null)
const examReportText = computed(() => (examReport.value ? formatExamReport(examReport.value) : ''))

async function startExam(): Promise<void> {
  examStartedAt.value = new Date().toISOString()
  examActive.value = true
  examReport.value = null
  showExam.value = false
  await api.start({
    mode: 'pomodoro',
    plannedMinutes: examMinutes.value,
    guardMode: 'strict',
    discipline: 'strict',
    taskId: examTaskId.value > 0 ? examTaskId.value : null
  })
}

async function finishExam(): Promise<void> {
  examActive.value = false
  const toIso = new Date().toISOString()
  examReport.value = await api.examReport(examStartedAt.value, toIso)
}

watch(
  () => store.snapshot?.state,
  (st, prev) => {
    if (examActive.value && (st === 'break' || st === 'idle') && (prev === 'focusing' || prev === 'paused')) {
      void finishExam()
    }
  }
)
const showAbandon = ref(false)
const abandonReason = ref('临时有事')
// ---------- 自律密码拦截 ----------
const pwNeeded = computed(() => !!store.settings.disciplinePasswordHash)
const abandonPw = ref('')
const abandonMsg = ref('')

/* 长按冷静确认 */
const holdProgress = ref(0)
const holdDone = ref(false)
let holdTimer: ReturnType<typeof setInterval> | null = null

const task = computed(() => store.allTasks.find((t) => t.id === taskId.value))
const taskTitle = computed(() => task.value?.title ?? '')
const isStrictGuard = computed(() => {
  if (task.value?.intercept === 'strict') return true
  if (task.value?.intercept === 'gentle') return false
  return store.settings.guardMode === 'strict'
})
const guardLabel = computed(() =>
  task.value?.intercept === 'strict'
    ? '学霸强拦截（任务指定）'
    : task.value?.intercept === 'gentle'
      ? '温和（任务指定）'
      : store.settings.guardMode === 'strict' ? '学霸强拦截' : '温和'
)
const modeLabel = computed(() => modes.find((m) => m.key === mode.value)?.label ?? '')

function taskIntercept(t: Task): string {
  return t.intercept === 'strict' ? '（🛡️强拦截）' : t.intercept === 'gentle' ? '（🧸温和）' : ''
}

async function confirmStart(): Promise<void> {
  showConfirm.value = false
  await api.start({
    mode: mode.value,
    taskId: taskId.value,
    plannedMinutes: mode.value === 'stopwatch' ? 0 : minutes.value,
    discipline: discipline.value
  })
}

async function pause(): Promise<void> {
  await api.pause()
}

async function resume(): Promise<void> {
  await api.resume()
}

async function skip(): Promise<void> {
  await api.skipBreak()
}

async function onSwitch(e: Event): Promise<void> {
  const v = Number((e.target as HTMLSelectElement).value)
  if (v > 0) {
    await api.switchTask(v)
    store.say('info', '已换绑任务，计时继续～')
  }
}

function holdStart(): void {
  if (holdDone.value) {
    void abandon()
    return
  }
  const t0 = Date.now()
  holdTimer = setInterval(() => {
    holdProgress.value = Math.min(100, ((Date.now() - t0) / 5000) * 100)
    if (holdProgress.value >= 100) {
      holdDone.value = true
      if (holdTimer) clearInterval(holdTimer)
      holdTimer = null
    }
  }, 100)
}

function holdCancel(): void {
  if (holdTimer) clearInterval(holdTimer)
  holdTimer = null
  if (!holdDone.value) holdProgress.value = 0
}

async function abandon(): Promise<void> {
  if (pwNeeded.value) {
    const ok = await api.verifyPassword(abandonPw.value)
    if (!ok) {
      abandonMsg.value = '密码不对。设锁时的你在为现在的你把关 🐻'
      return
    }
  }
  await api.abandon(abandonReason.value)
  showAbandon.value = false
  holdDone.value = false
  holdProgress.value = 0
  abandonPw.value = ''
  abandonMsg.value = ''
}

/* ---------- 专注速记（挂在当前番茄记录上） ---------- */
const NOTE_MAX = NOTES_MAX_CHARS
const notes = ref<QuickNoteRecord[]>([])
const noteDraft = ref('')
const noteBusy = ref(false)

async function loadNotes(): Promise<void> {
  const rid = store.snapshot?.recordId
  if (!rid) {
    notes.value = []
    return
  }
  notes.value = await api.notesByPomodoro(rid)
}

async function addNote(): Promise<void> {
  const text = noteDraft.value.trim()
  if (!text || noteBusy.value) return
  noteBusy.value = true
  try {
    await api.addNote(text)
    noteDraft.value = ''
    // 以库为准回读：id、时间戳与「是否真的落库」都由主进程决定
    await loadNotes()
  } finally {
    noteBusy.value = false
  }
}

/** 删错的一条速记：以库为准回读，删失败（比如别的窗口已删）也不会留下幽灵条目 */
async function removeNote(id: number): Promise<void> {
  if (noteBusy.value) return
  noteBusy.value = true
  try {
    await api.removeNote(id)
    await loadNotes()
  } finally {
    noteBusy.value = false
  }
}

/** 换番茄记录就换一批速记 */
watch(() => store.snapshot?.recordId, () => void loadNotes(), { immediate: true })
/** 快捷键速记发生在迷你窗，主进程广播 note-added 后刷新本页 */
let offNoteAdded: (() => void) | null = null
onMounted(() => {
  offNoteAdded = window.pc.onEvent((e) => {
    if (e.type === 'note-added') void loadNotes()
  })
})

// 本页会被 v-if 频繁挂载/卸载：退订必须成对，否则每进一次专注页就多一条常驻监听
onUnmounted(() => {
  offNoteAdded?.()
  offNoteAdded = null
  holdCancel()
})
</script>

<style scoped>
.focus {
  display: flex;
  flex-direction: column;
}

/* 空闲 */
.idle-view {
  display: flex;
  justify-content: center;
  padding-top: 20px;
}

.setup {
  width: 560px;
  max-width: 100%;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.modes {
  display: flex;
  gap: 10px;
}

.mode {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 14px 8px;
  border-radius: 14px;
  border: 1.5px solid var(--border);
  background: var(--card-2);
  transition: all 0.18s ease;
}

.mode:hover {
  transform: translateY(-2px);
  border-color: color-mix(in srgb, var(--primary) 40%, var(--border));
  box-shadow: var(--shadow-sm);
}

.mode.sel {
  border-color: var(--primary);
  background: var(--primary-soft);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--primary) 14%, transparent), var(--shadow-sm);
}

.mode-icon {
  font-size: 26px;
  transition: transform 0.18s ease;
}

.mode.sel .mode-icon {
  transform: scale(1.12);
}

.mode b {
  font-size: 14px;
}

.mode small {
  color: var(--text-2);
  font-size: 11px;
}

.form {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.form label {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 13px;
}

.form label b {
  color: var(--primary);
  min-width: 60px;
  text-align: right;
}

.form label select {
  flex: 1;
}

.form input[type='range'] {
  flex: 1;
  accent-color: var(--primary);
  padding: 0;
  border: none;
  background: transparent;
}

.quick-mins {
  display: flex;
  gap: 8px;
  justify-content: center;
}

.btn.big {
  padding: 13px;
  font-size: 15px;
  justify-content: center;
}

.hint {
  font-size: 12px;
  color: var(--text-2);
  text-align: center;
}

/* 专注中 */
.focus-view {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
  padding: 30px 0 20px;
}

.mode-chip {
  font-size: 12px;
  background: var(--primary-soft);
  color: var(--primary);
  border: 1px solid color-mix(in srgb, var(--primary) 22%, transparent);
  border-radius: 999px;
  padding: 4px 14px;
  font-weight: 700;
}

.big-clock {
  font-size: 108px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  letter-spacing: 2px;
  color: var(--text);
  text-shadow:
    0 4px 16px rgba(255, 107, 87, 0.22),
    0 1px 2px rgba(74, 59, 50, 0.06);
  animation: breathe 4s ease-in-out infinite;
}

.big-clock.paused {
  color: var(--text-2);
  animation: none;
  text-shadow: none;
}

.focus-task {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 16px;
  font-weight: 600;
}

.cycle {
  font-size: 12px;
  color: var(--text-2);
  font-weight: 400;
}

.focus-actions {
  display: flex;
  gap: 10px;
  margin-top: 8px;
  align-items: center;
}

.switch {
  width: auto;
}

/* 专注速记 */
.notes {
  width: 100%;
  max-width: 520px;
  margin-top: 12px;
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--card);
  border: 1px solid color-mix(in srgb, var(--border) 70%, transparent);
}

.n-head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-size: 13px;
  font-weight: 600;
}

.n-head small {
  font-weight: 400;
  font-size: 11px;
  color: var(--text-2);
}

.n-list {
  margin: 8px 0 0;
  padding-left: 18px;
  max-height: 120px;
  overflow: auto;
  font-size: 13px;
  color: var(--text);
}

.n-list li {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin: 3px 0;
}

.n-text {
  flex: 1;
  word-break: break-word;
}

/* 删除按钮平时几乎隐身，鼠标移上去才亮，避免速记列表看起来像一堆控件 */
.n-del {
  flex: 0 0 auto;
  padding: 0 2px;
  border: none;
  background: transparent;
  color: var(--text-2);
  font-size: 11px;
  line-height: 1.5;
  opacity: 0.35;
  cursor: pointer;
}

.n-del:hover:not(:disabled) {
  opacity: 1;
  color: var(--danger);
}

.n-del:disabled {
  cursor: default;
}

.n-add {
  display: flex;
  gap: 8px;
  margin-top: 8px;
}

.n-add input {
  flex: 1;
}

/* 休息 */
.break-view {
  display: flex;
  justify-content: center;
  padding-top: 20px;
}

.break-card {
  width: 480px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 28px;
  background: linear-gradient(165deg, var(--card) 55%, color-mix(in srgb, var(--green) 7%, var(--card)));
}

.break-card h2 {
  font-size: 20px;
}

.break-clock {
  font-size: 56px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  color: var(--green);
  text-shadow: 0 3px 14px rgba(82, 160, 84, 0.25);
}

.break-tips {
  display: flex;
  gap: 10px;
  width: 100%;
}

.bt {
  flex: 1;
  background: var(--card-2);
  border: 1px solid color-mix(in srgb, var(--border) 60%, transparent);
  border-radius: 12px;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
  transition: transform 0.15s ease, box-shadow 0.15s ease;
}

.bt:hover {
  transform: translateY(-2px);
  box-shadow: var(--shadow-sm);
}

.bt b {
  font-size: 13px;
}

.bt span {
  color: var(--text-2);
}

/* 弹层 */
.mask {
  position: fixed;
  inset: 0;
  background: rgba(60, 44, 32, 0.4);
  backdrop-filter: blur(3px);
  z-index: 400;
  display: flex;
  align-items: center;
  justify-content: center;
}

.confirm {
  width: 430px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
  padding: 24px;
  text-align: center;
}

.cf-rows {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.cf {
  display: flex;
  justify-content: space-between;
  background: var(--card-2);
  border-radius: 10px;
  padding: 9px 14px;
  font-size: 13px;
}

.cf span {
  color: var(--text-2);
}

.cf-say {
  font-size: 13px;
  color: var(--text-2);
  line-height: 1.8;
}

.cf-foot {
  display: flex;
  gap: 10px;
}

.exam-presets {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.abandon {
  width: 400px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 22px;
}

.abandon h3 {
  font-size: 16px;
}

.abandon label {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 13px;
}

.abandon label select {
  flex: 1;
}

.hold-zone {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.hold-bar {
  height: 5px;
  border-radius: 4px;
  background: var(--bg-soft);
  overflow: hidden;
}

.hold-bar i {
  display: block;
  height: 100%;
  background: var(--danger);
  transition: width 0.1s linear;
}
</style>
