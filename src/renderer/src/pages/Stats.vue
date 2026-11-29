<template>
  <div class="page stats">
    <!-- 今日概览 -->
    <div class="kpis">
      <div class="kpi card"><b>{{ s.focusCount }}</b><span>今日番茄</span></div>
      <div class="kpi card"><b>{{ humanDuration(s.focusSeconds) }}</b><span>专注时长</span></div>
      <div class="kpi card"><b>{{ s.abandonCount }}</b><span>放弃</span></div>
      <div class="kpi card"><b>{{ s.wanderCount }}</b><span>走神/离开</span></div>
      <div class="kpi card"><b>{{ s.forcedCount }}</b><span>强行突破</span></div>
      <div class="kpi card"><b>{{ intercepted }}</b><span>🛡️ 拦下诱惑</span></div>
    </div>

    <div class="grid">
      <!-- 学科分布 -->
      <div class="card block">
        <h3>📚 学科时间分布</h3>
        <div v-if="dist.length === 0" class="empty">完成几个番茄后，这里会告诉你有没有偏科～</div>
        <div v-else class="dist">
          <div class="dist-row" v-for="d in dist" :key="String(d.subjectId)">
            <span class="d-name" :style="{ color: subjColor(d.subjectId) }">{{ subjName(d.subjectId) }}</span>
            <div class="d-bar"><i :style="{ width: (d.seconds / dist[0].seconds) * 100 + '%', background: subjColor(d.subjectId) }"></i></div>
            <span class="d-val">{{ humanDuration(d.seconds) }}</span>
          </div>
        </div>
        <p class="hint" v-if="warnSubject">🐻 小熊发现「{{ warnSubject }}」投入偏少，要不要今天补一点？</p>
      </div>

      <!-- 7 日趋势 -->
      <div class="card block">
        <h3>📈 近 7 日趋势</h3>
        <div class="chart">
          <div class="bar-col" v-for="d in trend" :key="d.dayKey" :title="`${d.dayKey}：${d.count} 个番茄`">
            <span class="bar-num">{{ d.count || '' }}</span>
            <div class="bar" :style="{ height: barHeight(d.count) + 'px' }" :class="{ ab: d.abandoned > 0 }"></div>
            <span class="bar-label">{{ d.dayKey.slice(5) }}</span>
          </div>
        </div>
      </div>
    </div>

    <!-- 走神记录 + 误报标记 -->
    <div class="card block">
      <div class="sec-head">
        <h3>👀 今日走神记录（可标记误报）</h3>
        <button class="btn small" @click="refresh">刷新</button>
      </div>
      <div v-if="dists.length === 0" class="empty">今天没有走神记录，保持住！🎉</div>
      <div class="dist-list">
        <div v-for="d in dists" :key="d.id" class="dist-item" :class="{ fp: d.isFalsePositive }">
          <span class="kind">{{ kindLabel(d.kind) }}</span>
          <b>{{ d.processName }}</b>
          <span class="w-title">{{ d.windowTitle }}</span>
          <span class="dur">{{ d.durationSec >= 60 ? Math.round(d.durationSec / 60) + ' 分钟' : d.durationSec + ' 秒' }}</span>
          <label class="fp-chk">
            <input type="checkbox" :checked="d.isFalsePositive" @change="markFp(d)" />
            刚才是我需要的
          </label>
        </div>
      </div>
      <p class="hint">标记为「我需要的」不计入走神统计（比如查词典、看网课）。同一软件误报 3 次后，小熊会建议加入白名单（P1）。</p>
    </div>

    <!-- 个人纪录 -->
    <div class="card block records">
      <h3>🏆 个人纪录</h3>
      <span class="tag">最长单次专注 {{ humanDuration(rec.longestFocusSec) }}</span>
      <span class="tag">单日最多 {{ rec.maxPomodorosInDay }} 个番茄</span>
    </div>

    <!-- 日报 / 周报 -->
    <div class="card block report">
      <div class="sec-head">
        <h3>📝 {{ reportTab === 'day' ? '今日日报' : '本周周报' }}</h3>
        <div class="report-actions">
          <button class="btn small" :class="{ primary: reportTab === 'day' }" @click="reportTab = 'day'">日报</button>
          <button class="btn small" :class="{ primary: reportTab === 'week' }" @click="reportTab = 'week'">周报</button>
          <button class="btn small" @click="copyReport">📋 复制文本</button>
        </div>
      </div>
      <pre class="report-text">{{ reportText }}</pre>
      <p class="hint">小熊写的回顾，可以复制到日记本。数据只在你的电脑上。</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useAppStore } from '../stores/app'
import { api } from '../api'
import { humanDuration } from '../../../shared/stats'
import { buildDailyReport, formatDailyReport, buildWeeklyReport, formatWeeklyReport } from '../../../shared/report'
import type { DistractionRecord } from '../../../shared/types'

const store = useAppStore()
const summary = ref({ focusCount: 0, focusSeconds: 0, abandonCount: 0, wanderCount: 0, wanderSeconds: 0, forcedCount: 0 })
const intercepted = ref(0)
const dist = ref<Array<{ subjectId: number | null; seconds: number; count: number }>>([])
const trend = ref<Array<{ dayKey: string; seconds: number; count: number; abandoned: number }>>([])
const dists = ref<DistractionRecord[]>([])
const rec = ref({ longestFocusSec: 0, maxPomodorosInDay: 0 })

// ---------- 日报 / 周报 ----------
const reportTab = ref<'day' | 'week'>('day')

const dailyReport = computed(() =>
  buildDailyReport({
    dayKey: new Date().toISOString().slice(0, 10),
    summary: {
      focusCount: s.value.focusCount,
      focusSeconds: s.value.focusSeconds,
      abandonCount: s.value.abandonCount,
      wanderCount: s.value.wanderCount,
      wanderSeconds: s.value.wanderSeconds,
      forcedCount: s.value.forcedCount,
      taskDone: store.todayTasks.filter((t) => t.status === 'done').length,
      taskTotal: store.todayTasks.length
    },
    subjects: dist.value.map((d) => ({ name: subjName(d.subjectId), seconds: d.seconds, count: d.count })),
    distractions: dists.value
  })
)

const weeklyReport = computed(() =>
  buildWeeklyReport({ dayKeys: trend.value.map((t) => t.dayKey), trend: trend.value })
)

const reportText = computed(() =>
  reportTab.value === 'day' ? formatDailyReport(dailyReport.value) : formatWeeklyReport(weeklyReport.value)
)

async function copyReport(): Promise<void> {
  await navigator.clipboard.writeText(reportText.value)
  store.say('cheer', '报告已复制，去写日记吧 📖')
}

const s = computed(() => summary.value)

const warnSubject = computed(() => {
  if (dist.value.length < 2) return ''
  const total = dist.value.reduce((x, d) => x + d.seconds, 0)
  const lowest = dist.value[dist.value.length - 1]
  if (lowest && lowest.seconds / Math.max(1, total) < 0.08) return subjName(lowest.subjectId) || '未分类'
  return ''
})

function subjColor(id: number | null): string {
  if (id === null) return '#999'
  return store.subjects.find((x) => x.id === id)?.color ?? '#999'
}

function subjName(id: number | null): string {
  if (id === null) return '未分类'
  return store.subjects.find((x) => x.id === id)?.name ?? '未分类'
}

function kindLabel(k: string): string {
  if (k === 'forced') return '🛡️强行'
  if (k === 'away') return '💤离开'
  return '👀走神'
}

function barHeight(count: number): number {
  const max = Math.max(1, ...trend.value.map((d) => d.count))
  return 10 + (count / max) * 120
}

async function markFp(d: DistractionRecord): Promise<void> {
  await api.markFalsePositive(d.id, !d.isFalsePositive)
  await refresh()
}

async function refresh(): Promise<void> {
  const [today, subj, tr, personal] = await Promise.all([
    api.statsToday(),
    api.statsSubject(),
    api.statsTrend(7),
    api.statsPersonal()
  ])
  summary.value = today.summary
  intercepted.value = today.intercepted
  dist.value = subj.distribution
  trend.value = tr.trend
  dists.value = (await api.distractionsToday()).filter((d) => d.kind !== 'away' || d.durationSec >= 60)
  rec.value = personal
}

onMounted(refresh)
</script>

<style scoped>
.stats {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.kpis {
  display: grid;
  grid-template-columns: repeat(6, 1fr);
  gap: 10px;
}

.kpi {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 14px 8px;
}

.kpi b {
  font-size: 20px;
  color: var(--primary);
}

.kpi span {
  font-size: 12px;
  color: var(--text-2);
  margin-top: 4px;
}

.grid {
  display: grid;
  grid-template-columns: 1.3fr 1fr;
  gap: 14px;
}

.block h3 {
  font-size: 15px;
  margin-bottom: 12px;
}

.empty {
  color: var(--text-2);
  font-size: 13px;
  text-align: center;
  padding: 20px 0;
}

.dist-row {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 10px;
}

.d-name {
  width: 56px;
  font-size: 13px;
  font-weight: 700;
  text-align: right;
}

.d-bar {
  flex: 1;
  height: 14px;
  background: var(--bg-soft);
  border-radius: 8px;
  overflow: hidden;
}

.d-bar i {
  display: block;
  height: 100%;
  border-radius: 8px;
}

.d-val {
  width: 90px;
  font-size: 12px;
  color: var(--text-2);
}

.chart {
  display: flex;
  align-items: flex-end;
  gap: 10px;
  height: 190px;
  padding: 0 6px;
}

.bar-col {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  height: 100%;
  gap: 4px;
}

.bar {
  width: 26px;
  border-radius: 8px 8px 3px 3px;
  background: linear-gradient(180deg, var(--primary), var(--accent));
  min-height: 6px;
}

.bar.ab {
  background: linear-gradient(180deg, #c9a27e, var(--accent));
}

.bar-num {
  font-size: 11px;
  color: var(--text-2);
  min-height: 14px;
}

.bar-label {
  font-size: 10px;
  color: var(--text-2);
}

.sec-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
}

.dist-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 4px;
  border-bottom: 1px dashed var(--border);
  font-size: 13px;
}

.dist-item.fp {
  opacity: 0.5;
}

.kind {
  width: 60px;
}

.w-title {
  flex: 1;
  color: var(--text-2);
  font-size: 12px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dur {
  width: 64px;
  text-align: right;
}

.fp-chk {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  color: var(--text-2);
  cursor: pointer;
  white-space: nowrap;
}

.records {
  display: flex;
  align-items: center;
  gap: 12px;
}

.hint {
  margin-top: 8px;
  font-size: 12px;
  color: var(--text-2);
}
.report-text {
  white-space: pre-wrap;
  font-family: inherit;
  font-size: 14px;
  line-height: 1.9;
  margin: 8px 0 0;
}
.report-actions {
  display: flex;
  gap: 6px;
}
</style>
