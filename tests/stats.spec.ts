/**
 * 统计聚合纯函数单元测试
 */
import { describe, expect, it } from 'vitest'
import { clock, dailyTrend, humanDuration, subjectDistribution, summarizeDay, weekStartKey, weeklySubjectProgress } from '../src/shared/stats'
import { weekEndKey } from '../src/shared/stats'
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
    estimateMinutes: null,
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

describe('weekStartKey', () => {
  it('周一返回当天，周日回退 6 天', () => {
    expect(weekStartKey(new Date('2026-12-07T12:00:00'))).toBe('2026-12-07') // 周一
    expect(weekStartKey(new Date('2026-12-13T12:00:00'))).toBe('2026-12-07') // 周日
    expect(weekStartKey(new Date('2026-12-06T12:00:00'))).toBe('2026-11-30') // 周日（前一周）
  })
})

describe('weekEndKey', () => {
  it('周一推到本周日，周日返回当天，跨月也正确', () => {
    expect(weekEndKey(new Date('2026-12-07T12:00:00'))).toBe('2026-12-13') // 周一 → 周日
    expect(weekEndKey(new Date('2026-12-13T12:00:00'))).toBe('2026-12-13') // 周日 → 当天
    expect(weekEndKey(new Date('2026-12-06T12:00:00'))).toBe('2026-12-06') // 前一周的周日 → 当天
    expect(weekEndKey(new Date('2026-12-30T12:00:00'))).toBe('2027-01-03') // 跨年跨月
  })

  it('与 weekStartKey 配成 7 天闭区间', () => {
    const d = new Date('2026-12-10T09:00:00') // 周四
    const start = weekStartKey(d)
    const end = weekEndKey(d)
    expect(start).toBe('2026-12-07')
    expect(end).toBe('2026-12-13')
    expect(new Date(end + 'T00:00:00').getTime() - new Date(start + 'T00:00:00').getTime()).toBe(6 * 86400000)
  })
})

describe('weeklySubjectProgress', () => {
  const subjects = [
    { id: 1, name: '数学', color: '#e85d4c' },
    { id: 2, name: '英语', color: '#4c8de8' }
  ]
  const monday = new Date('2026-12-07T12:00:00')

  function p(subjectId: number | null, dayKey: string, status = 'completed') {
    return { subjectId, dayKey, status }
  }

  it('只统计本周且完成且有科目的番茄', () => {
    const r = weeklySubjectProgress(
      [
        p(1, '2026-12-07'),
        p(1, '2026-12-08'),
        p(1, '2026-12-06'), // 上周不算
        p(2, '2026-12-08', 'abandoned'), // 放弃不算
        p(null, '2026-12-08') // 未分科目不算
      ],
      subjects,
      { '1': 5, '2': 1 },
      monday
    )
    expect(r.weekStart).toBe('2026-12-07')
    const math = r.rows.find((x) => x.subjectId === 1)!
    const en = r.rows.find((x) => x.subjectId === 2)!
    expect(math.done).toBe(2)
    expect(math.pct).toBeCloseTo(0.4)
    expect(en.done).toBe(0)
    expect(en.pct).toBe(0)
  })

  it('goal<=0 的科目不出现', () => {
    const r = weeklySubjectProgress([p(1, '2026-12-07')], subjects, { '1': 0 }, monday)
    expect(r.rows).toHaveLength(0)
  })

  it('未来日期的记录不算进本周（上界卡到周日）', () => {
    const r = weeklySubjectProgress(
      [
        p(1, '2026-12-07'), // 本周一
        p(1, '2026-12-13'), // 本周日，仍在区间内
        p(1, '2026-12-14'), // 下周一，不算
        p(1, '2027-01-05') // 系统时钟错乱/手改数据带进来的未来记录，不算
      ],
      subjects,
      { '1': 10 },
      monday
    )
    const math = r.rows.find((x) => x.subjectId === 1)!
    expect(math.done).toBe(2)
    expect(math.pct).toBeCloseTo(0.2)
  })

  it('pct 封顶 1，rows 按完成度降序', () => {
    const r = weeklySubjectProgress(
      [p(1, '2026-12-07'), p(1, '2026-12-07'), p(1, '2026-12-07'), p(2, '2026-12-07')],
      subjects,
      { '1': 2, '2': 2 },
      monday
    )
    expect(r.rows[0].subjectId).toBe(1)
    expect(r.rows[0].pct).toBe(1)
    expect(r.rows[1].pct).toBe(0.5)
  })
})
