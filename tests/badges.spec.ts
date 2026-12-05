/**
 * 打卡日历与成就徽章纯逻辑测试
 */
import { describe, expect, it } from 'vitest'
import {
  aggregateDays, heatLevel, isCheckInDay, computeStreak, monthDayKeys,
  firstWeekdayOfMonth, buildStat, evaluateAchievements, ACHIEVEMENTS
} from '../src/shared/badges'
import type { PomodoroRecord } from '../src/shared/types'

function pomo(over: Partial<PomodoroRecord>): PomodoroRecord {
  return {
    id: 1, taskId: null, subjectId: null, mode: 'pomodoro', discipline: 'lenient',
    guardMode: 'gentle', dayKey: '2026-12-05', startedAt: '', endedAt: null,
    plannedMinutes: 25, actualSeconds: 1500, status: 'completed', pauseCount: 0,
    abandonReason: null, taskSwitched: false, isManual: false, ...over
  }
}

describe('aggregateDays / heatLevel', () => {
  it('完成与放弃分别聚合', () => {
    const m = aggregateDays([
      pomo({ dayKey: '2026-12-04', actualSeconds: 1200 }),
      pomo({ dayKey: '2026-12-04', actualSeconds: 600 }),
      pomo({ dayKey: '2026-12-04', status: 'abandoned', actualSeconds: 300 }),
      pomo({ dayKey: '2026-12-05', actualSeconds: 1500 })
    ])
    expect(m.get('2026-12-04')).toEqual({ dayKey: '2026-12-04', count: 2, seconds: 1800, abandoned: 1 })
    expect(m.get('2026-12-05')?.count).toBe(1)
  })

  it('补记也算打卡', () => {
    const m = aggregateDays([pomo({ dayKey: '2026-12-01', isManual: true })])
    expect(isCheckInDay(m.get('2026-12-01'))).toBe(true)
  })

  it('热力档位按分钟分 4 档', () => {
    expect(heatLevel(undefined)).toBe(0)
    expect(heatLevel({ dayKey: 'x', count: 1, seconds: 10 * 60, abandoned: 0 })).toBe(1)   // 10 分钟
    expect(heatLevel({ dayKey: 'x', count: 2, seconds: 45 * 60, abandoned: 0 })).toBe(2)   // 45 分钟
    expect(heatLevel({ dayKey: 'x', count: 3, seconds: 90 * 60, abandoned: 0 })).toBe(3)   // 90 分钟
    expect(heatLevel({ dayKey: 'x', count: 5, seconds: 150 * 60, abandoned: 0 })).toBe(4)  // 150 分钟
    expect(heatLevel({ dayKey: 'x', count: 0, seconds: 9999, abandoned: 2 })).toBe(0)      // 只有放弃
  })
})

describe('computeStreak', () => {
  const key = (y: number, m: number, d: number): string => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`

  it('今天打卡：从今天回数', () => {
    const set = new Set([key(2026, 12, 5), key(2026, 12, 4), key(2026, 12, 3)])
    expect(computeStreak(set, key(2026, 12, 5))).toBe(3)
  })

  it('今天没打卡：从昨天回数（今天还有机会，不断签）', () => {
    const set = new Set([key(2026, 12, 4), key(2026, 12, 3)])
    expect(computeStreak(set, key(2026, 12, 5))).toBe(2)
  })

  it('昨天也没打卡：streak 归零', () => {
    const set = new Set([key(2026, 12, 1)])
    expect(computeStreak(set, key(2026, 12, 5))).toBe(0)
  })

  it('跨月连续正确（11-30 → 12-01）', () => {
    const set = new Set([key(2026, 11, 30), key(2026, 12, 1), key(2026, 12, 2)])
    expect(computeStreak(set, key(2026, 12, 2))).toBe(3)
  })

  it('跨年连续正确（12-31 → 01-01）', () => {
    const set = new Set([key(2026, 12, 31), key(2027, 1, 1)])
    expect(computeStreak(set, key(2027, 1, 1))).toBe(2)
  })
})

describe('月历', () => {
  it('monthDayKeys 天数正确', () => {
    expect(monthDayKeys(2026, 12)).toHaveLength(31)
    expect(monthDayKeys(2026, 2)).toHaveLength(28)
    expect(monthDayKeys(2028, 2)).toHaveLength(29) // 闰年
  })
  it('firstWeekdayOfMonth：2026-12-01 是周二', () => {
    expect(firstWeekdayOfMonth(2026, 12)).toBe(2)
  })
})

describe('成就', () => {
  it('定义表无重复 id', () => {
    const ids = ACHIEVEMENTS.map((a) => a.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('零数据全未解锁、进度 0', () => {
    const stat = buildStat([], 0)
    const states = evaluateAchievements(stat)
    expect(states.every((s) => !s.unlocked)).toBe(true)
    expect(states.every((s) => s.progress === 0)).toBe(true)
  })

  it('首番茄解锁 first-tomato', () => {
    const stat = buildStat([pomo({})], 0)
    const st = evaluateAchievements(stat).find((s) => s.def.id === 'first-tomato')
    expect(st?.unlocked).toBe(true)
  })

  it('进度截断在 1', () => {
    const stat = buildStat([pomo({ actualSeconds: 7200 }), pomo({ id: 2, actualSeconds: 7200 })], 0)
    const total = evaluateAchievements(stat).find((s) => s.def.id === 'hours-10')
    expect(total?.unlocked).toBe(false)
    const one = evaluateAchievements(buildStat([pomo({ actualSeconds: 36000 })], 0)).find((s) => s.def.id === 'hours-10')
    expect(one?.unlocked).toBe(true)
    const over = evaluateAchievements(buildStat([pomo({ actualSeconds: 72000 })], 0)).find((s) => s.def.id === 'hours-10')
    expect(over?.progress).toBe(1)
  })

  it('单日最多番茄数正确统计', () => {
    const stat = buildStat([
      pomo({ dayKey: '2026-12-04' }), pomo({ id: 2, dayKey: '2026-12-04' }),
      pomo({ id: 3, dayKey: '2026-12-04' }), pomo({ id: 4, dayKey: '2026-12-05' })
    ], 0)
    expect(stat.maxPomodorosInDay).toBe(3)
    expect(stat.totalPomodoros).toBe(4)
  })
})
