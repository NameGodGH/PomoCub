/**
 * 统计聚合纯函数单元测试
 */
import { describe, expect, it } from 'vitest'
import { clock, dailyTrend, humanDuration, subjectDistribution, summarizeDay } from '../src/shared/stats'
import type { DistractionRecord, PomodoroRecord, Task } from '../src/shared/types'

function pomo(partial: Partial<PomodoroRecord>): PomodoroRecord {
  return {
    id: 1,
    taskId: null,
    subjectId: null,
    mode: 'pomodoro',
    discipline: 'lenient',
    guardMode: 'gentle',
    dayKey: '2026-11-07',
    startedAt: '2026-11-07T10:00:00+08:00',
    endedAt: '2026-11-07T10:25:00+08:00',
    plannedMinutes: 25,
    actualSeconds: 1500,
    status: 'completed',
    pauseCount: 0,
    abandonReason: null,
    taskSwitched: false,
    isManual: false,
    ...partial
  }
}

function dist(partial: Partial<DistractionRecord>): DistractionRecord {
  return {
    id: 1,
    pomodoroId: null,
    processName: 'wegame.exe',
    windowTitle: '',
    dayKey: '2026-11-07',
    startedAt: '2026-11-07T10:05:00+08:00',
    endedAt: null,
    durationSec: 60,
    kind: 'wander',
    isFalsePositive: false,
    ...partial
  }
}

function task(partial: Partial<Task>): Task {
  return {
    id: 1,
    subjectId: null,
    title: 't',
    note: '',
    priority: 'mid',
    dueDate: null,
    estimatePomodoros: 1,
    actualPomodoros: 0,
    status: 'active',
    intercept: 'follow',
    repeatRule: 'none',
    isToday: true,
    todayDate: null,
    sort: 0,
    createdAt: '',
    completedAt: null,
    ...partial
  }
}

describe('summarizeDay 今日概览', () => {
  it('统计完成/放弃/时长/任务完成率', () => {
    const pomos = [
      pomo({ status: 'completed', actualSeconds: 1500 }),
      pomo({ status: 'completed', actualSeconds: 1500, isManual: true }),
      pomo({ status: 'abandoned', actualSeconds: 300 })
    ]
    const dists = [
      dist({ kind: 'wander', durationSec: 90 }),
      dist({ kind: 'forced', durationSec: 30 }),
      dist({ kind: 'away', durationSec: 300 })
    ]
    const tasks = [task({ status: 'done' }), task({}), task({})]
    const s = summarizeDay(pomos, dists, tasks)
    expect(s.focusCount).toBe(2)
    expect(s.focusSeconds).toBe(3000)
    expect(s.abandonCount).toBe(1)
    expect(s.wanderCount).toBe(2) // wander + away
    expect(s.wanderSeconds).toBe(390)
    expect(s.forcedCount).toBe(1)
    expect(s.taskTotal).toBe(3)
    expect(s.taskDone).toBe(1)
  })

  it('误报不计入走神统计', () => {
    const s = summarizeDay(
      [pomo({})],
      [
        dist({ kind: 'wander', isFalsePositive: true, durationSec: 999 }),
        dist({ kind: 'wander', durationSec: 60 })
      ],
      []
    )
    expect(s.wanderCount).toBe(1)
    expect(s.wanderSeconds).toBe(60)
  })
})

describe('subjectDistribution 学科分布', () => {
  it('按科目累计并按时长降序', () => {
    const pomos = [
      pomo({ subjectId: 1, actualSeconds: 600 }),
      pomo({ subjectId: 1, actualSeconds: 300 }),
      pomo({ subjectId: 2, actualSeconds: 1500 }),
      pomo({ subjectId: null, actualSeconds: 100 })
    ]
    const d = subjectDistribution(pomos)
    expect(d[0].subjectId).toBe(2)
    expect(d[0].seconds).toBe(1500)
    expect(d.find((x) => x.subjectId === 1)?.seconds).toBe(900)
    expect(d.find((x) => x.subjectId === null)?.seconds).toBe(100)
  })

  it('放弃的记录不计入分布', () => {
    const d = subjectDistribution([pomo({ subjectId: 1, status: 'abandoned', actualSeconds: 1500 })])
    expect(d).toHaveLength(0)
  })
})

describe('dailyTrend 趋势', () => {
  it('按 dayKeys 输出每日聚合', () => {
    const pomos = [
      pomo({ dayKey: '2026-11-05' }),
      pomo({ dayKey: '2026-11-06' }),
      pomo({ dayKey: '2026-11-06', status: 'abandoned' }),
      pomo({ dayKey: '2026-11-07' })
    ]
    const tr = dailyTrend(pomos, 3, ['2026-11-05', '2026-11-06', '2026-11-07'])
    expect(tr).toHaveLength(3)
    expect(tr[1].count).toBe(1)
    expect(tr[1].abandoned).toBe(1)
    expect(tr[2].count).toBe(1)
  })
})

describe('格式化', () => {
  it('humanDuration 中文时长', () => {
    expect(humanDuration(1500)).toBe('25 分钟')
    expect(humanDuration(3600)).toBe('1 小时')
    expect(humanDuration(5400)).toBe('1 小时 30 分钟')
  })

  it('clock 计时展示', () => {
    expect(clock(0)).toBe('00:00')
    expect(clock(65)).toBe('01:05')
    expect(clock(3661)).toBe('01:01:01')
    expect(clock(-5)).toBe('00:00')
  })
})
