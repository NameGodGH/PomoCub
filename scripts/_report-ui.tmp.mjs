import { readFileSync, writeFileSync } from 'node:fs'
const f = 'src/renderer/src/pages/Stats.vue'
let s = readFileSync(f, 'utf8')

const lines = s.split('\n')
const tplIdx = lines.findIndex((l) => l.trim() === '</template>')
if (tplIdx < 0) throw new Error('no template close')
const card = [
  '',
  '    <!-- 日报 / 周报 -->',
  "    <div class='card block report'>",
  "      <div class='sec-head'>",
  "        <h3>📝 {{ reportTab === 'day' ? '今日日报' : '本周周报' }}</h3>",
  "        <div class='report-actions'>",
  "          <button class='btn small' :class="{ primary: reportTab === 'day' }" @click="reportTab = 'day'">日报</button>",
  "          <button class='btn small' :class="{ primary: reportTab === 'week' }" @click="reportTab = 'week'">周报</button>",
  "          <button class='btn small' @click='copyReport'>📋 复制文本</button>",
  '        </div>',
  '      </div>',
  '      <pre class=report-text>{{ reportText }}</pre>',
  "      <p class='hint'>小熊写的回顾，可以复制到日记本。数据只在你的电脑上。</p>",
  '    </div>'
]
lines.splice(tplIdx, 0, ...card)
s = lines.join('\n')

const impAnchor = "import { humanDuration } from '../../../shared/stats'"
if (s.split(impAnchor).length - 1 !== 1) throw new Error('imp anchor')
s = s.replace(impAnchor, impAnchor + "\nimport { buildDailyReport, formatDailyReport, buildWeeklyReport, formatWeeklyReport } from '../../../shared/report'")

const stateAnchor = 'const rec = ref({ longestFocusSec: 0, maxPomodorosInDay: 0 })'
if (s.split(stateAnchor).length - 1 !== 1) throw new Error('state anchor')
const stateNew = stateAnchor + `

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
}`
s = s.replace(stateAnchor, stateNew)

const styleIdx = s.lastIndexOf('</style>')
if (styleIdx < 0) throw new Error('no style')
const styleAdd = [
  '.report-text {',
  '  white-space: pre-wrap;',
  '  font-family: inherit;',
  '  font-size: 14px;',
  '  line-height: 1.9;',
  '  margin: 8px 0 0;',
  '}',
  '.report-actions {',
  '  display: flex;',
  '  gap: 6px;',
  '}',
  ''
].join('\n')
s = s.slice(0, styleIdx) + styleAdd + s.slice(styleIdx)

writeFileSync(f, s)
console.log('report UI wired')
