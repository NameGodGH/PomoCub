import { describe, expect, it } from 'vitest'
import {
  buildDailyReport,
  formatDailyReport,
  buildWeeklyReport,
  formatWeeklyReport,
  quoteOfDay,
} from '../src/shared/report'
import type { DistractionRecord, TodaySummary } from '../src/shared/types'
import { QUOTES } from '../src/shared/quotes'

function summary(partial: Partial<TodaySummary>): TodaySummary {
  return {
    focusCount: 0,
    focusSeconds: 0,
    abandonCount: 0,
    wanderCount: 0,
    wanderSeconds: 0,
    forcedCount: 0,
    taskTotal: 0,
    taskDone: 0,
    ...partial,
  }
}

function dist(partial: Partial<DistractionRecord>): DistractionRecord {
  return {
    id: 1,
    pomodoroId: 1,
    kind: 'wander',
    processName: 'game.exe',
    windowTitle: 'Game',
    startedAt: 1000,
    endedAt: 2000,
    durationSec: 60,
    isFalsePositive: false,
    ...partial,
  } as DistractionRecord
}

describe('quoteOfDay', () => {
  it('同一天永远同一条', () => {
    expect(quoteOfDay('2026-11-29')).toEqual(quoteOfDay('2026-11-29'))
  })
  it('落在语录库范围内', () => {
    const q = quoteOfDay('2026-01-01')
    expect(QUOTES).toContainEqual(q)
  })
})

describe('buildDailyReport', () => {
  it('汇总专注/任务/学科/分心', () => {
    const r = buildDailyReport({
      dayKey: '2026-11-29',
      summary: summary({ focusSeconds: 5400, focusCount: 6, taskDone: 2, taskTotal: 4 }),
      subjects: [
        { name: '数学', seconds: 3600, count: 4 },
        { name: '英语', seconds: 1800, count: 2 },
        { name: '物理', seconds: 600, count: 1 },
      ],
      distractions: [
        dist({ kind: 'wander', durationSec: 120 }),
        dist({ kind: 'away', durationSec: 300, id: 2 }),
        dist({ kind: 'forced', durationSec: 30, id: 3 }),
        dist({ kind: 'wander', durationSec: 10, isFalsePositive: true, id: 4 }),
      ],
    })
    expect(r.focusText).toBe('1 小时 30 分钟')
    expect(r.taskDone).toBe(2)
    expect(r.wanderCount).toBe(2) // 误报不计
    expect(r.forcedCount).toBe(1)
    expect(r.topSubjects).toHaveLength(2) // 最多两条
    expect(r.topSubjects[0].name).toBe('数学')
  })
  it('零分心时 wanderCount=0', () => {
    const r = buildDailyReport({
      dayKey: '2026-11-29',
      summary: summary({}),
      subjects: [],
      distractions: [],
    })
    expect(r.wanderCount).toBe(0)
    expect(r.forcedCount).toBe(0)
  })
})

describe('formatDailyReport', () => {
  it('文本包含关键数字与语录出处', () => {
    const r = buildDailyReport({
      dayKey: '2026-11-29',
      summary: summary({ focusSeconds: 1500, focusCount: 1, taskDone: 1, taskTotal: 3 }),
      subjects: [{ name: '数学', seconds: 1500, count: 1 }],
      distractions: [dist({ kind: 'wander', durationSec: 60 })],
    })
    const text = formatDailyReport(r)
    expect(text).toContain('2026-11-29')
    expect(text).toContain('25 分钟')
    expect(text).toContain('任务完成 1/3')
    expect(text).toContain('数学 25 分钟')
    expect(text).toContain('走神 1 次')
    expect(text).toContain(r.quote.author)
  })
  it('零走神给正反馈', () => {
    const r = buildDailyReport({
      dayKey: '2026-11-29',
      summary: summary({ focusSeconds: 600, focusCount: 1 }),
      subjects: [],
      distractions: [],
    })
    expect(formatDailyReport(r)).toContain('一次都没走神')
  })
})

describe('buildWeeklyReport', () => {
  const trend = [
    { dayKey: '2026-11-23', seconds: 3600, count: 3, abandoned: 0 },
    { dayKey: '2026-11-24', seconds: 0, count: 0, abandoned: 0 },
    { dayKey: '2026-11-25', seconds: 7200, count: 6, abandoned: 1 },
    { dayKey: '2026-11-26', seconds: 0, count: 0, abandoned: 0 },
    { dayKey: '2026-11-27', seconds: 1800, count: 2, abandoned: 0 },
    { dayKey: '2026-11-28', seconds: 0, count: 0, abandoned: 0 },
    { dayKey: '2026-11-29', seconds: 5400, count: 5, abandoned: 0 },
  ]
  it('聚合 7 天：总数/活跃天/最佳日', () => {
    const r = buildWeeklyReport({ dayKeys: trend.map((t) => t.dayKey), trend })
    expect(r.spanDays).toBe(7)
    expect(r.activeDays).toBe(4)
    expect(r.totalCount).toBe(16)
    expect(r.totalText).toBe('5 小时')
    expect(r.avgText).toBe('1 小时 15 分钟') // 18000s / 4 活跃日
    expect(r.bestDay?.dayKey).toBe('2026-11-25')
    expect(r.abandonedCount).toBe(1)
  })
  it('全空周给开场白', () => {
    const empty = trend.map((t) => ({ ...t, seconds: 0, count: 0, abandoned: 0 }))
    const r = buildWeeklyReport({ dayKeys: trend.map((t) => t.dayKey), trend: empty })
    expect(r.totalCount).toBe(0)
    expect(formatWeeklyReport(r)).toContain('还没有专注记录')
  })
  it('周报文本包含最佳日与放弃表述', () => {
    const r = buildWeeklyReport({ dayKeys: trend.map((t) => t.dayKey), trend })
    const text = formatWeeklyReport(r)
    expect(text).toContain('最佳一天：2026-11-25')
    expect(text).toContain('中途放弃 1 次')
    expect(text).toContain(r.quote.author)
  })
})

describe('formatDailyReport · 网站使用段', () => {
  const base = {
    dayKey: '2026-12-06',
    summary: summary({ focusCount: 2, focusSeconds: 3000 }),
    subjects: [],
    distractions: []
  }
  it('有伴生数据时输出网站行与温和提示', () => {
    const text = formatDailyReport(
      buildDailyReport({ ...base, web: { top: [{ domain: 'bilibili.com', text: '30 分钟' }], totalText: '45 分钟' } })
    )
    expect(text).toContain('网站使用（伴生扩展统计）')
    expect(text).toContain('bilibili.com 30 分钟')
    expect(text).toContain('共 45 分钟')
  })
  it('没有伴生数据时不出现网站行', () => {
    const text = formatDailyReport(buildDailyReport(base))
    expect(text).not.toContain('网站使用')
  })
})
