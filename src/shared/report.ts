/**
 * 小熊蕃茄 —— 日报/周报生成纯函数（渲染层组装数据，测试与 UI 共用）
 *
 * 语气原则：小熊是学伴不是监工。报告只陈述事实 + 温和鼓励，
 * 不评判、不施压（说「走神 3 次」而不说「你分心太严重」）。
 */
import type { DistractionRecord, Task, TodaySummary } from './types'
import { humanDuration } from './stats'
import { QUOTES, type Quote } from './quotes'

/** 按日期稳定抽取一条当日语录（同一天永远同一条，无随机） */
export function quoteOfDay(dayKey: string): Quote {
  let h = 0
  for (let i = 0; i < dayKey.length; i++) h = (h * 31 + dayKey.charCodeAt(i)) >>> 0
  return QUOTES[h % QUOTES.length]
}

export interface DailyReport {
  dayKey: string
  focusText: string
  focusCount: number
  taskDone: number
  taskTotal: number
  /** 走神/离开次数（wander + away） */
  wanderCount: number
  wanderText: string
  /** 严格模式挡屏提醒次数 */
  forcedCount: number
  /** 网站使用段（可选，仅伴生扩展上报时有） */
  web?: { top: Array<{ domain: string; text: string }>; totalText: string }
  /** 最投入的学科（已带名称），最多两条 */
  topSubjects: Array<{ name: string; text: string }>
  quote: Quote
}

export interface DailyReportInput {
  dayKey: string
  summary: TodaySummary
  /** 学科分布（subjectId 已换成名称），按秒数降序 */
  subjects: Array<{ name: string; seconds: number; count: number }>
  distractions: DistractionRecord[]
  /** 网站使用段（伴生扩展统计；扩展未连接或缺省时不出现） */
  web?: { top: Array<{ domain: string; text: string }>; totalText: string }
}

export function buildDailyReport(input: DailyReportInput): DailyReport {
  const { dayKey, summary, subjects, distractions } = input
  const real = distractions.filter((d) => !d.isFalsePositive)
  const wanders = real.filter((d) => d.kind === 'wander' || d.kind === 'away')
  const forced = real.filter((d) => d.kind === 'forced')
  return {
    dayKey,
    focusText: humanDuration(summary.focusSeconds),
    focusCount: summary.focusCount,
    taskDone: summary.taskDone,
    taskTotal: summary.taskTotal,
    wanderCount: wanders.length,
    wanderText: humanDuration(wanders.reduce((s, d) => s + d.durationSec, 0)),
    forcedCount: forced.length,
    topSubjects: subjects.slice(0, 2).map((s) => ({ name: s.name, text: humanDuration(s.seconds) })),
    quote: quoteOfDay(dayKey),
    web: input.web,
  }
}

export function formatDailyReport(r: DailyReport): string {
  const lines: string[] = []
  lines.push(`🐻 小熊蕃茄 · ${r.dayKey} 日报`)
  lines.push(`今天专注 ${r.focusText}，共 ${r.focusCount} 个番茄`)
  if (r.taskTotal > 0) lines.push(`任务完成 ${r.taskDone}/${r.taskTotal}`)
  if (r.topSubjects.length > 0) {
    lines.push(`最投入：${r.topSubjects.map((s) => `${s.name} ${s.text}`).join('、')}`)
  }
  if (r.wanderCount > 0) lines.push(`走神 ${r.wanderCount} 次（共 ${r.wanderText}），下次铃响了先回来坐好`)
  else lines.push(`一次都没走神，定力很稳 👏`)
  if (r.forcedCount > 0) lines.push(`挡屏提醒 ${r.forcedCount} 次`)
  if (r.web && r.web.top.length > 0) {
    lines.push(`网站使用（伴生扩展统计）：${r.web.top.map((w) => `${w.domain} ${w.text}`).join('、')}，共 ${r.web.totalText}`)
    lines.push('数字只是给你看的，想少刷的时候小熊陪你一起 🌱')
  }
  lines.push(`「${r.quote.text}」——${r.quote.author}`)
  return lines.join('\n')
}

export interface WeeklyReport {
  /** 报告覆盖的天数（如 7） */
  spanDays: number
  /** 有专注记录的天数 */
  activeDays: number
  totalText: string
  totalCount: number
  /** 平均每天（按有记录的天数计） */
  avgText: string
  bestDay: { dayKey: string; text: string } | null
  abandonedCount: number
  quote: Quote
}

export interface WeeklyReportInput {
  dayKeys: string[]
  trend: Array<{ dayKey: string; seconds: number; count: number; abandoned: number }>
  quoteDayKey?: string
}

export function buildWeeklyReport(input: WeeklyReportInput): WeeklyReport {
  const { dayKeys, trend } = input
  const spanDays = dayKeys.length
  const withFocus = trend.filter((d) => d.count > 0)
  const totalSeconds = trend.reduce((s, d) => s + d.seconds, 0)
  const totalCount = trend.reduce((s, d) => s + d.count, 0)
  const abandonedCount = trend.reduce((s, d) => s + d.abandoned, 0)
  const best = withFocus.reduce<{ dayKey: string; seconds: number } | null>(
    (acc, d) => (acc === null || d.seconds > acc.seconds ? { dayKey: d.dayKey, seconds: d.seconds } : acc),
    null
  )
  const activeDays = withFocus.length
  const avg = activeDays > 0 ? Math.round(totalSeconds / activeDays) : 0
  return {
    spanDays,
    activeDays,
    totalText: humanDuration(totalSeconds),
    totalCount,
    avgText: humanDuration(avg),
    bestDay: best ? { dayKey: best.dayKey, text: humanDuration(best.seconds) } : null,
    abandonedCount,
    quote: quoteOfDay(input.quoteDayKey ?? dayKeys[dayKeys.length - 1] ?? ''),
  }
}

export function formatWeeklyReport(r: WeeklyReport): string {
  const lines: string[] = []
  lines.push(`🐻 小熊蕃茄 · 近 ${r.spanDays} 天周报`)
  if (r.totalCount === 0) {
    lines.push(`这 ${r.spanDays} 天还没有专注记录，从今天的第一个番茄开始吧 🍅`)
    lines.push(`「${r.quote.text}」——${r.quote.author}`)
    return lines.join('\n')
  }
  lines.push(`专注 ${r.totalText}（${r.totalCount} 个番茄），其中 ${r.activeDays} 天有记录`)
  lines.push(`平均每个专注日 ${r.avgText}`)
  if (r.bestDay) lines.push(`最佳一天：${r.bestDay.dayKey}（${r.bestDay.text}）`)
  if (r.abandonedCount > 0) lines.push(`中途放弃 ${r.abandonedCount} 次——放弃不丢人，回来继续就好`)
  lines.push(`「${r.quote.text}」——${r.quote.author}`)
  return lines.join('\n')
}
