/**
 * 估时校准洞察单元测试
 */
import { describe, expect, it } from 'vitest'
import { calibrateEstimates, verdictOf } from '../src/shared/calibration'
import type { Subject, Task } from '../src/shared/types'

const subjects: Subject[] = [
  { id: 1, name: '数学', color: '#e85d4c', sort: 0 },
  { id: 2, name: '英语', color: '#4c8de8', sort: 1 }
]

function task(partial: Partial<Task>): Task {
  return {
    id: 1,
    subjectId: 1,
    title: '任务',
    note: '',
    priority: 'mid',
    dueDate: null,
    estimatePomodoros: 2,
    estimateMinutes: null,
    actualPomodoros: 2,
    status: 'done',
    intercept: 'follow',
    repeatRule: 'none',
    isToday: false,
    todayDate: null,
    sort: 0,
    createdAt: '2026-12-01T08:00:00+08:00',
    completedAt: null,
    ...partial
  }
}

describe('calibrateEstimates', () => {
  it('按科目聚合已完成任务并算倍率', () => {
    const report = calibrateEstimates(
      [
        task({ id: 1, subjectId: 1, estimatePomodoros: 2, actualPomodoros: 4 }),
        task({ id: 2, subjectId: 1, estimatePomodoros: 2, actualPomodoros: 2 }),
        task({ id: 3, subjectId: 2, estimatePomodoros: 4, actualPomodoros: 2 })
      ],
      subjects
    )
    const math = report.rows.find((r) => r.subjectId === 1)!
    const en = report.rows.find((r) => r.subjectId === 2)!
    expect(math.tasks).toBe(2)
    expect(math.estimatedTotal).toBe(4)
    expect(math.actualTotal).toBe(6)
    expect(math.ratio).toBe(1.5)
    expect(en.ratio).toBe(0.5)
    expect(report.overallRatio).toBeCloseTo(8 / 8) // (6+2)/(4+4)
  })

  it('未完成 / 预估为 0 的任务不参与；未分科目单独成行', () => {
    const report = calibrateEstimates(
      [
        task({ status: 'active', estimatePomodoros: 3, actualPomodoros: 0 }),
        task({ status: 'done', estimatePomodoros: 0, actualPomodoros: 5 }),
        task({ subjectId: null, estimatePomodoros: 1, actualPomodoros: 3 })
      ],
      subjects
    )
    expect(report.rows).toHaveLength(1)
    expect(report.rows[0].subjectName).toBe('未分科目')
    expect(report.rows[0].ratio).toBe(3)
  })

  it('verdict 分档：超估 / 排太松 / 估得准', () => {
    expect(verdictOf(1.5)).toContain('超')
    expect(verdictOf(0.5)).toContain('满')
    expect(verdictOf(1)).toContain('准')
    expect(verdictOf(null)).not.toContain('超')
  })
})
