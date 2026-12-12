/**
 * 小熊番茄 —— 打卡日历与成就徽章纯逻辑
 *
 * 全部从番茄记录实时推导，零数据库迁移：
 * - 打卡日：当天有 ≥1 个完成番茄（含补记）
 * - 热力浓度：按当天专注分钟分 4 档
 * - 连续打卡 streak：从今天（或昨天）往回数连续打卡日
 * - 成就：依据聚合统计对照定义表解锁，实时计算无状态
 */
import type { PomodoroRecord } from './types'

/* ============ 打卡日历 ============ */

export type DayHeat = 0 | 1 | 2 | 3 | 4

export interface DayAggregate {
  dayKey: string
  /** 完成番茄数（含补记） */
  count: number
  /** 专注秒数（含补记） */
  seconds: number
  abandoned: number
}

/** 聚合若干天的记录（调用方保证都落在关注的 dayKey 集合内） */
export function aggregateDays(records: PomodoroRecord[]): Map<string, DayAggregate> {
  const map = new Map<string, DayAggregate>()
  for (const p of records) {
    const cur = map.get(p.dayKey) ?? { dayKey: p.dayKey, count: 0, seconds: 0, abandoned: 0 }
    if (p.status === 'completed') {
      cur.count += 1
      cur.seconds += p.actualSeconds
    } else if (p.status === 'abandoned') {
      cur.abandoned += 1
    }
    map.set(p.dayKey, cur)
  }
  return map
}

/** 热力档位：0 未打卡；1 <30 分钟；2 <60；3 <120；4 ≥120 */
export function heatLevel(agg: DayAggregate | undefined): DayHeat {
  if (!agg || agg.count === 0) return 0
  const min = agg.seconds / 60
  if (min < 30) return 1
  if (min < 60) return 2
  if (min < 120) return 3
  return 4
}

/** 是否打卡日（当天有完成番茄） */
export function isCheckInDay(agg: DayAggregate | undefined): boolean {
  return (agg?.count ?? 0) > 0
}

/**
 * 连续打卡天数（streak）。
 * @param checkedDayKeys 有打卡的 dayKey 集合（任意范围，函数内部回溯）
 * @param todayKey 今天
 * 规则：今天打卡 → 从今天数；今天没打卡 → 从昨天数（今天还有机会，不断签）。
 */
export function computeStreak(checkedDayKeys: Set<string>, todayKey: string): number {
  const dayMs = 86400000
  const parse = (key: string): number => new Date(key + 'T00:00:00').getTime()
  const fmt = (ms: number): string => {
    const d = new Date(ms)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  }
  let cursor = parse(todayKey)
  if (!checkedDayKeys.has(todayKey)) cursor -= dayMs
  let streak = 0
  while (checkedDayKeys.has(fmt(cursor))) {
    streak += 1
    cursor -= dayMs
  }
  return streak
}
/** 历史最长连续打卡天数(断签不衰减;成就徽章按它判定,达成过就永久达成) */
export function computeBestStreak(checkedDayKeys: Set<string>): number {
  const dayMs = 86400000
  const toTime = (key: string): number => new Date(key + 'T00:00:00').getTime()
  const days = [...checkedDayKeys].map(toTime).filter((n) => Number.isFinite(n)).sort((a, b) => a - b)
  let best = 0
  let run = 0
  let prev: number | null = null
  for (const d of days) {
    run = prev !== null && d - prev === dayMs ? run + 1 : 1
    if (run > best) best = run
    prev = d
  }
  return best
}


/** 生成某月的 dayKey 序列（YYYY-MM-DD），用于月历渲染 */
export function monthDayKeys(year: number, month1to12: number): string[] {
  const days = new Date(year, month1to12, 0).getDate()
  const out: string[] = []
  for (let d = 1; d <= days; d++) {
    out.push(`${year}-${String(month1to12).padStart(2, '0')}-${String(d).padStart(2, '0')}`)
  }
  return out
}

/** 月历首日星期（0=周日）：用于月历空格占位 */
export function firstWeekdayOfMonth(year: number, month1to12: number): number {
  return new Date(year, month1to12 - 1, 1).getDay()
}

/* ============ 成就徽章 ============ */

export interface AchievementStat {
  totalPomodoros: number
  totalSeconds: number
  currentStreak: number
  /** 历史最长连续打卡天数(断签不衰减,成就判定用) */
  bestStreak: number
  maxPomodorosInDay: number
  longestFocusSec: number
}

export interface AchievementDef {
  id: string
  icon: string
  name: string
  desc: string
  /** 达标值 */
  goal: number
  metric: keyof AchievementStat
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first-tomato', icon: '🌱', name: '第一颗番茄', desc: '完成第一个专注番茄', goal: 1, metric: 'totalPomodoros' },
  { id: 'tomato-50', icon: '🍅', name: '番茄新手', desc: '累计完成 50 个番茄', goal: 50, metric: 'totalPomodoros' },
  { id: 'tomato-100', icon: '🧺', name: '百番茄俱乐部', desc: '累计完成 100 个番茄', goal: 100, metric: 'totalPomodoros' },
  { id: 'tomato-500', icon: '👑', name: '番茄大师', desc: '累计完成 500 个番茄', goal: 500, metric: 'totalPomodoros' },
  { id: 'hours-10', icon: '⏳', name: '十小时之旅', desc: '累计专注 10 小时', goal: 10 * 3600, metric: 'totalSeconds' },
  { id: 'hours-50', icon: '🧗', name: '五十小时登攀', desc: '累计专注 50 小时', goal: 50 * 3600, metric: 'totalSeconds' },
  { id: 'streak-3', icon: '🔥', name: '三日之约', desc: '连续打卡 3 天', goal: 3, metric: 'bestStreak' },
  { id: 'streak-7', icon: '⚡', name: '一周不断签', desc: '连续打卡 7 天', goal: 7, metric: 'bestStreak' },
  { id: 'streak-21', icon: '🌙', name: '21 天习惯', desc: '连续打卡 21 天', goal: 21, metric: 'bestStreak' },
  { id: 'streak-66', icon: '💎', name: '66 天传奇', desc: '连续打卡 66 天（习惯养成定理）', goal: 66, metric: 'bestStreak' },
  { id: 'day-8', icon: '🚀', name: '单日八番茄', desc: '一天完成 8 个番茄', goal: 8, metric: 'maxPomodorosInDay' },
  { id: 'focus-60', icon: '🎯', name: '一小时马拉松', desc: '单次专注满 60 分钟', goal: 60 * 60, metric: 'longestFocusSec' }
]

export interface AchievementState {
  def: AchievementDef
  unlocked: boolean
  /** 解锁进度 0..1（>1 截断） */
  progress: number
}

/** 评估全部成就状态（实时计算，无存储） */
export function evaluateAchievements(stat: AchievementStat): AchievementState[] {
  return ACHIEVEMENTS.map((def) => {
    const value = stat[def.metric]
    return {
      def,
      unlocked: value >= def.goal,
      progress: Math.max(0, Math.min(1, value / def.goal))
    }
  })
}

/** 从聚合数据构建成就统计输入 */
export function buildStat(records: PomodoroRecord[], currentStreak: number): AchievementStat {
  const completed = records.filter((p) => p.status === 'completed')
  const perDay = new Map<string, number>()
  let longest = 0
  for (const p of completed) {
    perDay.set(p.dayKey, (perDay.get(p.dayKey) ?? 0) + 1)
    if (p.actualSeconds > longest) longest = p.actualSeconds
  }
  let maxDay = 0
  for (const c of perDay.values()) if (c > maxDay) maxDay = c
  const checkedKeys = new Set(completed.map((p) => p.dayKey))
  return {
    totalPomodoros: completed.length,
    totalSeconds: completed.reduce((s, p) => s + p.actualSeconds, 0),
    currentStreak,
    bestStreak: computeBestStreak(checkedKeys),
    maxPomodorosInDay: maxDay,
    longestFocusSec: longest
  }
}
