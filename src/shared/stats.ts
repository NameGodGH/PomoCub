/**
 * 小熊蕃茄 —— 今日概览聚合纯函数（主进程统计与单元测试共用）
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
