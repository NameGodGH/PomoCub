/**
 * 小熊番茄 —— 今日概览聚合纯函数（主进程统计与单元测试共用）
 */
import type { PomodoroRecord, DistractionRecord, Task, TodaySummary } from './types'

/**
 * 聚合某一天的专注概览。
 * @param pomodoros 当天番茄记录（含进行中）
 * @param distractions 当天分心记录（已剔除误报由调用方负责或在此剔除）
 * @param todayTasks 今日任务列表
 */
export function summarizeDay(
  pomodoros: PomodoroRecord[],
  distractions: DistractionRecord[],
  todayTasks: Task[]
): TodaySummary {
  const focus = pomodoros.filter((p) => p.status === 'completed' && !p.isManual)
  const manual = pomodoros.filter((p) => p.status === 'completed' && p.isManual)
  const abandons = pomodoros.filter((p) => p.status === 'abandoned')

  const realDist = distractions.filter((d) => !d.isFalsePositive)
  const wanders = realDist.filter((d) => d.kind === 'wander' || d.kind === 'away')
  const forced = realDist.filter((d) => d.kind === 'forced')

  const focusSeconds =
    focus.reduce((s, p) => s + p.actualSeconds, 0) +
    manual.reduce((s, p) => s + p.actualSeconds, 0)

  return {
    focusCount: focus.length + manual.length,
    focusSeconds,
    abandonCount: abandons.length,
    wanderCount: wanders.length,
    wanderSeconds: wanders.reduce((s, d) => s + d.durationSec, 0),
    forcedCount: forced.length,
    taskTotal: todayTasks.length,
    taskDone: todayTasks.filter((t) => t.status === 'done').length
  }
}

/** 学科时间分布（秒） */
export function subjectDistribution(
  pomodoros: PomodoroRecord[]
): Array<{ subjectId: number | null; seconds: number; count: number }> {
  const map = new Map<number | null, { seconds: number; count: number }>()
  for (const p of pomodoros) {
    if (p.status !== 'completed') continue
    const cur = map.get(p.subjectId) ?? { seconds: 0, count: 0 }
    cur.seconds += p.actualSeconds
    cur.count += 1
    map.set(p.subjectId, cur)
  }
  return [...map.entries()].map(([subjectId, v]) => ({ subjectId, ...v }))
    .sort((a, b) => b.seconds - a.seconds)
}

/** N 日趋势（含今日），按 dayKey 升序 */
export function dailyTrend(
  pomodoros: PomodoroRecord[],
  days: number,
  dayKeys: string[]
): Array<{ dayKey: string; seconds: number; count: number; abandoned: number }> {
  return dayKeys.slice(-days).map((dayKey) => {
    const list = pomodoros.filter((p) => p.dayKey === dayKey)
    return {
      dayKey,
      seconds: list.filter((p) => p.status === 'completed').reduce((s, p) => s + p.actualSeconds, 0),
      count: list.filter((p) => p.status === 'completed').length,
      abandoned: list.filter((p) => p.status === 'abandoned').length
    }
  })
}

/** 秒 → 「X 小时 Y 分钟 / Y 分钟」中文展示 */
export function humanDuration(seconds: number): string {
  const m = Math.round(seconds / 60)
  if (m < 60) return `${m} 分钟`
  const h = Math.floor(m / 60)
  const rest = m % 60
  return rest === 0 ? `${h} 小时` : `${h} 小时 ${rest} 分钟`
}

/** 秒 → mm:ss 或 hh:mm:ss */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  const mm = String(m).padStart(2, '0')
  const ss = String(sec).padStart(2, '0')
  return h > 0 ? `${String(h).padStart(2, '0')}:${mm}:${ss}` : `${mm}:${ss}`
}

/* ============ 科目周目标（v0.2.5） ============ */

/** 本周周一的日期键（YYYY-MM-DD）。周从周一算起，符合学生课表直觉。 */
export function weekStartKey(date = new Date()): string {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  const dow = d.getDay() // 0=周日
  const diff = dow === 0 ? 6 : dow - 1
  d.setDate(d.getDate() - diff)
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}

/**
 * 本周周日的日期键（YYYY-MM-DD）——与 weekStartKey 配成闭区间。
 * 有了它才能把「本周」卡死：只写下界的话，系统时钟错乱或手改数据带进来的
 * 未来日期记录会被算进本周，让周目标进度凭空变高。
 */
export function weekEndKey(date = new Date()): string {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  const dow = d.getDay() // 0=周日
  const diff = dow === 0 ? 0 : 7 - dow
  d.setDate(d.getDate() + diff)
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}

export interface WeekSubjectRow {
  subjectId: number
  subjectName: string
  subjectColor: string
  /** 本周已完成番茄数（completed 口径，与打卡一致） */
  done: number
  /** 周目标（0 或未设 = 不显示进度） */
  goal: number
  /** 0..1（无目标为 null） */
  pct: number | null
}

/**
 * 本周各科目完成数 vs 周目标。只返回设置了目标（>0）的科目；
 * 另带 doneWeek（无目标科目也不丢，供分布卡叠加显示）。
 */
export function weeklySubjectProgress(
  pomodoros: Array<{ subjectId: number | null; dayKey: string; status: string }>,
  subjects: Array<{ id: number; name: string; color: string }>,
  goals: Record<string, number>,
  today = new Date()
): { rows: WeekSubjectRow[]; weekStart: string } {
  const weekStart = weekStartKey(today)
  const weekEnd = weekEndKey(today)
  const doneOf = new Map<number, number>()
  for (const p of pomodoros) {
    if (p.status !== 'completed') continue
    if (p.subjectId === null) continue
    if (p.dayKey < weekStart || p.dayKey > weekEnd) continue // 闭区间：上周与未来都不算
    doneOf.set(p.subjectId, (doneOf.get(p.subjectId) ?? 0) + 1)
  }
  const rows: WeekSubjectRow[] = []
  for (const s of subjects) {
    const goal = goals[String(s.id)] ?? 0
    const done = doneOf.get(s.id) ?? 0
    if (goal <= 0) continue
    rows.push({
      subjectId: s.id,
      subjectName: s.name,
      subjectColor: s.color,
      done,
      goal,
      pct: Math.min(1, done / goal)
    })
  }
  rows.sort((a, b) => b.done / b.goal - a.done / a.goal)
  return { rows, weekStart }
}
