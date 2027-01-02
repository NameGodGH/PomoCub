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

      <!-- 高效时段热力 + 走神来源 -->
      <div class="card block">
        <h3>⏰ 高效时段</h3>
        <div v-if="!heat || heat.totalDone === 0" class="empty">
          完成第一个番茄后，这里会告诉你一天中你最专注的时段。
        </div>
        <template v-else>
          <div class="heat">
            <div class="heat-col" v-for="h in heat.byHour" :key="h.hour" :title="heatTitle(h)">
              <div class="heat-bar" :style="{ height: heatHeight(h) + 'px' }" :class="{ best: h.hour === heat.bestHour, hasd: h.distractCount > 0 }"></div>
              <span class="heat-label" v-if="h.hour % 3 === 0">{{ h.hour }}</span><span class="heat-label" v-else></span>
            </div>
          </div>
          <p class="hint" v-if="heat.bestHour !== null">
            🏆 你的黄金时段是 <b>{{ heat.bestHour }}~{{ heat.bestHour + 1 }} 点</b> —— 历史共完成 {{ heat.totalDone }} 个番茄，走神合计约 {{ Math.round(heat.totalDistractSec / 60) }} 分钟。重要任务尽量排在黄金时段。
          </p>
        </template>
        <template v-if="heat && heat.topSources.length > 0">
          <div class="sec-head src-head">
            <h3>🙈 走神来源 Top5</h3>
            <span class="wk-start">已剔除误报</span>
          </div>
          <div class="dist">
            <div class="dist-row" v-for="w in heat.topSources" :key="w.process" :title="w.process">
              <span class="d-name">{{ w.process }}</span>
              <div class="d-bar"><i :style="{ width: srcBar(w) + '%' }"></i></div>
              <span class="d-val">{{ w.count }} 次 · {{ Math.round(w.sec / 60) }} 分钟</span>
            </div>
          </div>
        </template>
      </div>
    </div>

    <!-- 网站使用（伴生扩展，一期只统计；设置里可关） -->
    <div class="card block web" v-if="store.settings.webStatsEnabled !== false">
      <div class="sec-head">
        <h3>🌐 今日网站使用</h3>
        <span class="wk-start" v-if="webTotalText">共 {{ webTotalText }}</span>
      </div>
      <div v-if="webTop.length === 0" class="empty">
        装好浏览器伴生扩展后，这里会如实记录各网站的停留时长（无痕模式不计）。
      </div>
      <div class="dist" v-else>
        <div class="dist-row" v-for="w in webTop" :key="w.domain">
          <span class="d-name">{{ w.domain }}</span>
          <div class="d-bar"><i :style="{ width: webBar(w) + '%' }"></i></div>
          <span class="d-val">{{ w.text }}</span>
        </div>
      </div>
      <p class="hint">小熊只是记下来，不会拦你 —— 看见了，就是改变的开始。</p>
    </div>

    <!-- 打卡日历 -->
    <div class="card block cal">
      <div class="sec-head">
        <h3>📅 打卡日历</h3>
        <div class="cal-nav">
          <span class="streak" :class="{ on: streak > 0 }">🔥 连续 {{ streak }} 天</span>
          <button class="btn small" @click="prevMonth">‹</button>
          <span class="cal-title">{{ viewYear }} 年 {{ viewMonth }} 月</span>
          <button class="btn small" @click="nextMonth">›</button>
        </div>
      </div>
      <div class="cal-grid">
        <span class="dow" v-for="d in dows" :key="d">{{ d }}</span>
        <template v-for="(c, i) in calCells" :key="i">
          <div
            v-if="c.key"
            class="cell"
            :class="['heat-' + c.heat, { today: c.key === todayKeyStr }]"
            :title="cellTitle(c.key)"
          >
            <span>{{ c.day }}</span>
          </div>
          <div v-else class="cell blank"></div>
        </template>
      </div>
      <div class="cal-legend">
        <span>少</span>
        <i class="lg heat-0"></i><i class="lg heat-1"></i><i class="lg heat-2"></i><i class="lg heat-3"></i><i class="lg heat-4"></i>
        <span>多（专注分钟数）</span>
      </div>
      <p class="hint">完成 1 个番茄即打卡；颜色越深当天专注越久。断一天不清空历史，明天继续就好。</p>
    </div>

    <!-- 成就墙 -->
    <div class="card block ach">
      <div class="sec-head">
        <h3>🎖️ 成就墙（{{ unlockedCount }}/{{ achievements.length }}）</h3>
      </div>
      <div class="ach-grid">
        <div
          v-for="a in achievements"
          :key="a.def.id"
          class="ach-item"
          :class="{ locked: !a.unlocked }"
          :title="a.def.desc"
        >
          <span class="ach-icon">{{ a.def.icon }}</span>
          <b class="ach-name">{{ a.def.name }}</b>
          <div class="ach-bar"><i :style="{ width: Math.round(a.progress * 100) + '%' }"></i></div>
          <span class="ach-desc">{{ a.unlocked ? '已解锁 ✦' : a.def.desc }}</span>
        </div>
      </div>
    </div>

      <!-- 本周科目目标 -->
      <div class="card block">
        <div class="sec-head">
          <h3>🎯 本周科目目标</h3>
          <span class="wk-start">本周从 {{ weekStart }} 开始</span>
          <span v-if="weekAllDone && weekRows.length" class="wk-start on">全部达成 🎉</span>
        </div>
        <div class="dist">
          <div class="dist-row" v-for="w in weekRows" :key="String(w.subjectId)">
            <span class="d-name" :style="{ color: w.subjectColor }">{{ w.subjectName }}</span>
            <div class="d-bar"><i :style="{ width: Math.round((w.pct ?? 0) * 100) + '%', background: w.subjectColor }"></i></div>
            <span class="d-val">{{ w.done }}/{{ w.goal }}</span>
          </div>
        </div>
        <p class="hint">在设置里给科目定每周番茄数，这里看进度；周一自动重开。</p>
    </div>

      <!-- 估时校准 -->
      <div class="card block">
        <h3>⏱️ 估时校准</h3>
        <p v-if="calibRows.length" class="hint">{{ calibVerdict }}「实际 ÷ 预估」，大于 1 常超时要留余量，小于 0.7 说明可以排更满。</p>
        <p v-else class="hint">完成几个设了预估番茄的任务后，这里会出现校准洞察～</p>
        <div class="dist" v-if="calibRows.length">
          <div class="dist-row" v-for="c in calibRows" :key="String(c.subjectId)">
            <span class="d-name" :style="{ color: c.subjectColor }">{{ c.subjectName }}</span>
            <div class="d-bar"><i :style="{ width: calibBar(c) + '%', background: c.subjectColor }"></i></div>
            <span class="d-val">{{ c.ratio === null ? '—' : '×' + c.ratio.toFixed(2) }}</span>
          </div>
        </div>
    </div>

    <!-- 专注分享卡 -->
    <div class="card block share-card">
      <div class="sec-head">
        <h3>📸 专注分享卡</h3>
        <div class="share-actions">
          <button class="btn small" @click="copyShare">📋 复制图片</button>
          <button class="btn small" @click="saveShare">⬇️ 保存图片</button>
        </div>
      </div>
      <p class="hint">把今天的成果做成一张图，发班级群/朋友圈打卡都行。</p>
      <canvas ref="shareCanvas" width="900" height="1200" class="share-canvas"></canvas>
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

    <!-- 速记回看：跨番茄、跨天汇总专注时随手记的念头 -->
    <div class="card block notes-hist">
      <div class="sec-head">
        <h3>🗒️ 速记回看（最近 {{ notesRecent.length }} 条）</h3>
        <button class="btn small" @click="loadNotesRecent">刷新</button>
      </div>
      <div v-if="notesRecent.length === 0" class="empty">还没有速记。专注时随手记下的念头会汇总到这里。</div>
      <ul v-else class="nh-list">
        <li v-for="n in notesRecent" :key="n.id">
          <span class="nh-day">{{ n.dayKey ? n.dayKey.slice(5) : '—' }}</span>
          <span class="nh-subj" :style="{ color: subjColor(n.subjectId) }">{{ n.pomodoroId === null ? '速记' : subjName(n.subjectId) }}</span>
          <span class="nh-text">{{ n.content }}</span>
          <button class="nh-del" :disabled="noteBusy" title="删除这条速记" @click="removeNote(n.id)">✕</button>
        </li>
      </ul>
      <p class="hint">只存在你自己的电脑上；记错的可以点 ✕ 删掉。</p>
    </div>

    <!-- 个人纪录 -->
    <div class="card block records">
      <div class="sec-head">
        <h3>🏆 个人纪录</h3>
        <button class="btn small" :disabled="exporting" @click="exportCsv">📊 导出全部数据（CSV）</button>
      </div>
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
import { computed, onMounted, ref, watch } from 'vue'
import { useAppStore } from '../stores/app'
import { api } from '../api'
import { humanDuration } from '../../../shared/stats'
import { buildDailyReport, formatDailyReport, buildWeeklyReport, formatWeeklyReport } from '../../../shared/report'
import type { DistractionRecord, HeatmapStats, QuickNoteHistory } from '../../../shared/types'
import { firstWeekdayOfMonth, heatLevel, monthDayKeys } from '../../../shared/badges'
import type { DayHeat } from '../../../shared/badges'
import { localDayKey, daysUntilGaokao } from '../../../shared/types'
import type { WeekSubjectRow } from '../../../shared/stats'
import { calibrateEstimates } from '../../../shared/calibration'
import type { CalibrationRow } from '../../../shared/calibration'
import { topWebDomains, webReportSection } from '../../../shared/web-visit'
import type { WebVisitRecord } from '../../../shared/web-visit'

const store = useAppStore()
const summary = ref({ focusCount: 0, focusSeconds: 0, abandonCount: 0, wanderCount: 0, wanderSeconds: 0, forcedCount: 0 })
const intercepted = ref(0)
const dist = ref<Array<{ subjectId: number | null; seconds: number; count: number }>>([])
const trend = ref<Array<{ dayKey: string; seconds: number; count: number; abandoned: number }>>([])
const dists = ref<DistractionRecord[]>([])
const heat = ref<HeatmapStats | null>(null)
const rec = ref({ longestFocusSec: 0, maxPomodorosInDay: 0 })
const weekRows = ref<WeekSubjectRow[]>([])
const weekStart = ref('')
const weekAllDone = computed(() => weekRows.value.length > 0 && weekRows.value.every((w) => w.done >= w.goal))
const calib = ref<{ rows: CalibrationRow[]; overallRatio: number | null; verdict: string } | null>(null)
const calibRows = computed(() => calib.value?.rows ?? [])
const calibVerdict = computed(() => calib.value?.verdict ?? '')
function calibBar(c: CalibrationRow): number {
  return c.ratio === null ? 0 : Math.min(100, Math.round(c.ratio * 100))
}

// ---------- 速记回看（v0.3.3） ----------
const notesRecent = ref<QuickNoteHistory[]>([])
const noteBusy = ref(false)

async function loadNotesRecent(): Promise<void> {
  notesRecent.value = await api.notesRecent(20)
}

async function removeNote(id: number): Promise<void> {
  if (noteBusy.value) return
  noteBusy.value = true
  try {
    await api.removeNote(id)
    // 只摘掉本地这一行：整页重刷会让列表滚动位置和「刚删掉的那条」一起消失得更突兀
    notesRecent.value = notesRecent.value.filter((n) => n.id !== id)
  } finally {
    noteBusy.value = false
  }
}

// ---------- 分享卡 ----------
const shareCanvas = ref<HTMLCanvasElement | null>(null)

function drawShare(): void {
  const cv = shareCanvas.value
  if (!cv) return
  const ctx = cv.getContext('2d')
  if (!ctx) return
  const W = cv.width
  const H = cv.height
  // 底：暖色渐变
  const bg = ctx.createLinearGradient(0, 0, W, H)
  bg.addColorStop(0, '#fff7ef')
  bg.addColorStop(0.55, '#ffeedd')
  bg.addColorStop(1, '#ffe3cf')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)
  // 氛围光斑
  const glow = ctx.createRadialGradient(W * 0.8, H * 0.15, 0, W * 0.8, H * 0.15, W * 0.6)
  glow.addColorStop(0, 'rgba(255, 190, 120, 0.35)')
  glow.addColorStop(1, 'rgba(255, 190, 120, 0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, W, H)
  // 描边卡片
  ctx.strokeStyle = 'rgba(196, 106, 60, 0.25)'
  ctx.lineWidth = 3
  ctx.strokeRect(28, 28, W - 56, H - 56)

  const cx = W / 2
  ctx.textAlign = 'center'
  // 顶部品牌
  ctx.fillStyle = '#c46a3c'
  ctx.font = '600 34px system-ui, "Microsoft YaHei", sans-serif'
  ctx.fillText('小熊番茄 · 学习打卡', cx, 120)
  ctx.fillStyle = '#8a6a52'
  ctx.font = '28px system-ui, "Microsoft YaHei", sans-serif'
  ctx.fillText(localDayKey() + '  今天也是认真的一天', cx, 170)
  // 小熊
  ctx.font = '150px system-ui, "Segoe UI Emoji", sans-serif'
  ctx.fillText('🐻', cx, 340)
  // 大数字：今日番茄
  ctx.fillStyle = '#3d2c1e'
  ctx.font = '900 120px system-ui, "Microsoft YaHei", sans-serif'
  ctx.fillText(String(s.value.focusCount), cx, 540)
  ctx.fillStyle = '#8a6a52'
  ctx.font = '34px system-ui, "Microsoft YaHei", sans-serif'
  ctx.fillText('个番茄 · 专注 ' + humanDuration(s.value.focusSeconds), cx, 600)
  // 徽章行
  const line2 = '🔥 连续 ' + streak.value + ' 天   ·   🎖️ 成就 ' + unlockedCount.value + '/' + achievements.value.length
  ctx.fillStyle = '#3d2c1e'
  ctx.font = '600 40px system-ui, "Microsoft YaHei", sans-serif'
  ctx.fillText(line2, cx, 690)
  // 高考倒计时（日期未设时跳过这一行，不画 NaN）
  const dLeft = daysUntilGaokao(store.settings.gaokaoDate)
  if (dLeft !== null) {
    ctx.fillStyle = '#c46a3c'
    ctx.font = '700 44px system-ui, "Microsoft YaHei", sans-serif'
    ctx.fillText('距高考 ' + Math.max(0, dLeft) + ' 天', cx, 790)
  }
  if (store.settings.dreamSchool) {
    ctx.fillStyle = '#8a6a52'
    ctx.font = '34px system-ui, "Microsoft YaHei", sans-serif'
    ctx.fillText('目标：' + store.settings.dreamSchool, cx, 850)
  }
  // 底部口号
  ctx.fillStyle = 'rgba(138, 106, 82, 0.75)'
  ctx.font = '26px system-ui, "Microsoft YaHei", sans-serif'
  ctx.fillText('小熊番茄 PomoCub · 高考生的专注学伴', cx, H - 70)
}

async function copyShare(): Promise<void> {
  const cv = shareCanvas.value
  if (!cv) return
  try {
    const blob: Blob = await new Promise((resolve, reject) => cv.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob null'))), 'image/png'))
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
    store.say('cheer', '已复制到剪贴板，去粘贴吧！')
  } catch {
    store.say('info', '复制失败，试试「保存图片」')
  }
}

function saveShare(): void {
  const cv = shareCanvas.value
  if (!cv) return
  const a = document.createElement('a')
  a.href = cv.toDataURL('image/png')
  a.download = `pomocub-打卡-${localDayKey()}.png`
  a.click()
  store.say('cheer', '图片已保存')
}

// ---------- 日报 / 周报 ----------
const reportTab = ref<'day' | 'week'>('day')

// ---------- 网站使用（伴生扩展） ----------
const web = ref<WebVisitRecord[]>([])
const webTop = computed(() =>
  topWebDomains(web.value, 6).map((t) => ({ domain: t.domain, seconds: t.seconds, text: humanDuration(t.seconds) }))
)
const webTotalText = computed(() =>
  web.value.length === 0 ? '' : humanDuration(web.value.reduce((a, v) => a + v.durationSec, 0))
)
function webBar(w: { seconds: number }): number {
  const max = webTop.value[0]?.seconds ?? 1
  return Math.max(4, Math.round((w.seconds / max) * 100))
}

const dailyReport = computed(() =>
  buildDailyReport({
    dayKey: localDayKey(),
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
    distractions: dists.value,
    web: webReportSection(web.value) ?? undefined
  })
)

const weeklyReport = computed(() =>
  buildWeeklyReport({ dayKeys: trend.value.map((t) => t.dayKey), trend: trend.value })
)

const reportText = computed(() =>
  reportTab.value === 'day' ? formatDailyReport(dailyReport.value) : formatWeeklyReport(weeklyReport.value)
)

async function copyReport(): Promise<void> {
  try {
    await navigator.clipboard.writeText(reportText.value)
    store.say('cheer', '报告已复制，去写日记吧 📖')
  } catch {
    store.say('info', '复制没成功：窗口可能刚失焦，再点一次试试')
  }
}

// ---------- 打卡日历 / 成就墙 / 导出 ----------
interface CalendarData {
  days: Array<{ dayKey: string; count: number; seconds: number; abandoned: number }>
  streak: number
  achievements: Array<{
    def: { id: string; icon: string; name: string; desc: string; goal: number; metric: string }
    unlocked: boolean
    progress: number
  }>
}

const calendar = ref<CalendarData>({ days: [], streak: 0, achievements: [] })
const viewYear = ref(new Date().getFullYear())
const viewMonth = ref(new Date().getMonth() + 1)
/** 今天(YYYY-MM-DD)：由主进程跨天广播驱动（store.dayKey），不再本页 30 秒轮询 */
const todayKeyStr = computed(() => store.dayKey)
const exporting = ref(false)

const dows = ['日', '一', '二', '三', '四', '五', '六']

const dayMap = computed(() => new Map(calendar.value.days.map((d) => [d.dayKey, d])))
const streak = computed(() => calendar.value.streak)
const achievements = computed(() => calendar.value.achievements)
const unlockedCount = computed(() => achievements.value.filter((a) => a.unlocked).length)

const calCells = computed<Array<{ day: number; key: string | null; heat: DayHeat }>>(() => {
  const cells: Array<{ day: number; key: string | null; heat: DayHeat }> = []
  const lead = firstWeekdayOfMonth(viewYear.value, viewMonth.value)
  for (let i = 0; i < lead; i++) cells.push({ day: 0, key: null, heat: 0 })
  for (const k of monthDayKeys(viewYear.value, viewMonth.value)) {
    cells.push({ day: Number(k.slice(8)), key: k, heat: heatLevel(dayMap.value.get(k)) })
  }
  return cells
})

function cellTitle(key: string): string {
  const d = dayMap.value.get(key)
  if (!d || d.count === 0) return key + '：还没打卡'
  return `${key}：${d.count} 个番茄 · ${humanDuration(d.seconds)}`
}

function prevMonth(): void {
  if (viewMonth.value === 1) {
    viewYear.value -= 1
    viewMonth.value = 12
  } else viewMonth.value -= 1
}

function nextMonth(): void {
  if (viewMonth.value === 12) {
    viewYear.value += 1
    viewMonth.value = 1
  } else viewMonth.value += 1
}

async function exportCsv(): Promise<void> {
  exporting.value = true
  try {
    const r = await api.exportCsv()
    if (r.ok) store.say('cheer', '数据已导出 📊 就在 ' + (r.path ?? '').split('\\').pop())
    else store.say('info', '导出已取消')
  } finally {
    exporting.value = false
  }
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

/* ---- 高效时段热力 ---- */
const heatMaxDone = computed(() => Math.max(1, ...(heat.value?.byHour ?? []).map((h) => h.done)))
function heatHeight(h: { done: number }): number {
  if (h.done === 0) return 3
  return 10 + (h.done / heatMaxDone.value) * 96
}
const maxSrcCount = computed(() => Math.max(1, ...(heat.value?.topSources ?? []).map((w) => w.count)))
function srcBar(w: { count: number }): number {
  return Math.max(6, (w.count / maxSrcCount.value) * 100)
}
function heatTitle(h: { hour: number; done: number; total: number; distractCount: number }): string {
  return h.hour + '~' + (h.hour + 1) + ' 时:完成 ' + h.done + '/' + h.total + ',走神 ' + h.distractCount + ' 次'
}

async function markFp(d: DistractionRecord): Promise<void> {
  await api.markFalsePositive(d.id, !d.isFalsePositive)
  await refresh()
}

async function refresh(): Promise<void> {
  const [today, subj, tr, personal, cal, wk, webs, hm, notes] = await Promise.all([
    api.statsToday(),
    api.statsSubject(),
    api.statsTrend(7),
    api.statsPersonal(),
    api.statsCalendar(),
    api.statsWeek(),
    api.statsWeb(),
    api.statsHeatmap(),
    api.notesRecent(20)
  ])
  summary.value = today.summary
  intercepted.value = today.intercepted
  dist.value = subj.distribution
  trend.value = tr.trend
  dists.value = (await api.distractionsToday()).filter((d) => d.kind !== 'away' || d.durationSec >= 60)
  rec.value = personal
  calendar.value = cal
  weekRows.value = wk.rows
  weekStart.value = wk.weekStart
  web.value = webs.records
  heat.value = hm
  notesRecent.value = notes
  calib.value = calibrateEstimates(await api.listTasks(), store.subjects)
  drawShare()
}

onMounted(() => {
  void refresh()
})
/* 跨天：主进程广播 day-changed → store.dayKey 更新 → 重刷统计与日历「今天」高亮 */
watch(
  () => store.dayKey,
  () => void refresh()
)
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

/* 高效时段热力:24 根小时柱 */
.heat {
  display: flex;
  align-items: flex-end;
  gap: 2px;
  height: 132px;
  padding: 0 4px;
}

.heat-col {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  gap: 3px;
  min-width: 0;
}

.heat-bar {
  width: 100%;
  max-width: 14px;
  min-height: 3px;
  border-radius: 3px 3px 2px 2px;
  background: linear-gradient(180deg, var(--primary), var(--accent));
  opacity: 0.88;
}

.heat-bar.hasd {
  box-shadow: 0 -2px 0 0 #e5484d inset;
}

.heat-bar.best {
  opacity: 1;
  outline: 2px solid var(--primary);
  outline-offset: 1px;
}

.heat-label {
  font-size: 9px;
  color: var(--text-2);
  min-height: 12px;
  line-height: 12px;
}

.src-head {
  margin-top: 14px;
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

/* ---------- 打卡日历 ---------- */
.cal-nav {
  display: flex;
  align-items: center;
  gap: 8px;
}

.streak {
  font-size: 13px;
  color: var(--text-2);
  margin-right: auto;
}

.streak.on {
  color: #e85d4c;
  font-weight: 600;
}

.cal-title {
  font-size: 13px;
  min-width: 90px;
  text-align: center;
  color: var(--text-2);
}

.cal-grid {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 6px;
}

.dow {
  font-size: 12px;
  color: var(--text-2);
  text-align: center;
  padding-bottom: 2px;
}

.cell {
  aspect-ratio: 1;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  color: var(--text-2);
}

.cell.blank {
  visibility: hidden;
}

.cell.heat-0 {
  background: rgba(128, 128, 128, 0.12);
}

.cell.heat-1 {
  background: rgba(232, 93, 76, 0.28);
}

.cell.heat-2 {
  background: rgba(232, 93, 76, 0.55);
}

.cell.heat-3 {
  background: rgba(232, 93, 76, 0.8);
  color: #fff;
}

.cell.heat-4 {
  background: #e85d4c;
  color: #fff;
  font-weight: 600;
}

.cell.today {
  outline: 2px solid var(--primary);
  outline-offset: 1px;
}

.cal-legend {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  color: var(--text-2);
  margin-top: 10px;
}

.cal-legend .lg {
  width: 14px;
  height: 14px;
  border-radius: 4px;
  display: inline-block;
}

.cal-legend .lg.heat-0 {
  background: rgba(128, 128, 128, 0.12);
}

.cal-legend .lg.heat-1 {
  background: rgba(232, 93, 76, 0.28);
}

.cal-legend .lg.heat-2 {
  background: rgba(232, 93, 76, 0.55);
}

.cal-legend .lg.heat-3 {
  background: rgba(232, 93, 76, 0.8);
}

.cal-legend .lg.heat-4 {
  background: #e85d4c;
}

/* ---------- 成就墙 ---------- */
.ach-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: 12px;
}

.ach-item {
  border: 1px solid rgba(128, 128, 128, 0.18);
  border-radius: 12px;
  padding: 12px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  text-align: center;
}

.ach-item.locked {
  opacity: 0.55;
  filter: grayscale(0.6);
}

.ach-icon {
  font-size: 30px;
  line-height: 1;
}

.ach-name {
  font-size: 13px;
}

.ach-bar {
  width: 100%;
  height: 5px;
  border-radius: 3px;
  background: rgba(128, 128, 128, 0.18);
  overflow: hidden;
}

.ach-bar i {
  display: block;
  height: 100%;
  background: var(--primary);
  border-radius: 3px;
}

.ach-desc {
  font-size: 11px;
  color: var(--text-2);
}


/* ---- 周目标 / 校准 / 分享卡（v0.2.5） ---- */
.wk-start {
  font-size: 12px;
  color: var(--text-2, #8a7a6a);
  font-weight: 400;
}
.wk-start.on {
  color: #3e8e5a;
  font-weight: 700;
}
.share-card .sec-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.share-actions {
  display: flex;
  gap: 8px;
}
.share-canvas {
  width: 300px;
  max-width: 100%;
  height: auto;
  border-radius: 12px;
  box-shadow: var(--shadow, 0 6px 24px rgba(120, 80, 40, 0.14));
  display: block;
}

/* ---- 速记回看（v0.3.3） ---- */
.notes-hist .nh-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: 260px;
  overflow-y: auto;
}

.notes-hist .nh-list li {
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding: 4px 6px;
  border-radius: 8px;
  font-size: 13px;
}

.notes-hist .nh-list li:hover {
  background: rgba(196, 106, 60, 0.06);
}

.nh-day {
  font-size: 12px;
  color: var(--text-2);
  font-variant-numeric: tabular-nums;
  flex: 0 0 auto;
}

.nh-subj {
  font-size: 12px;
  flex: 0 0 auto;
  max-width: 88px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.nh-text {
  flex: 1;
  word-break: break-word;
}

.nh-del {
  opacity: 0.35;
  border: none;
  background: transparent;
  color: var(--text-2);
  cursor: pointer;
}

.nh-del:hover:not(:disabled) {
  opacity: 1;
  color: var(--danger);
}
</style>
