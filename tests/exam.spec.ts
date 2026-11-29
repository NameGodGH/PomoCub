import { describe, expect, it } from 'vitest'
import { EXAM_PRESETS, emptyExamReport, formatExamReport } from '../src/shared/exam'

describe('EXAM_PRESETS', () => {
  it('提供四档常见整卷时长', () => {
    expect(EXAM_PRESETS.map((p) => p.min)).toEqual([45, 60, 90, 120])
    for (const p of EXAM_PRESETS) expect(p.label).toContain(String(p.min))
  })
})

describe('formatExamReport', () => {
  it('没有记录时温和兜底', () => {
    const text = formatExamReport(emptyExamReport())
    expect(text).toContain('没有留下记录')
  })

  it('考完且零走神给正反馈', () => {
    const text = formatExamReport({
      found: true,
      plannedMinutes: 90,
      actualSeconds: 90 * 60,
      status: 'completed',
      abandonReason: null,
      distractionCount: 0,
      distractionSeconds: 0
    })
    expect(text).toContain('考完了')
    expect(text).toContain('90 分钟')
    expect(text).toContain('没有一次走神')
  })

  it('考完但有走神如实陈述', () => {
    const text = formatExamReport({
      found: true,
      plannedMinutes: 60,
      actualSeconds: 60 * 60,
      status: 'completed',
      abandonReason: null,
      distractionCount: 3,
      distractionSeconds: 240
    })
    expect(text).toContain('走神 3 次')
    expect(text).toContain('4 分钟')
  })

  it('中断时说明原因且不评判', () => {
    const text = formatExamReport({
      found: true,
      plannedMinutes: 120,
      actualSeconds: 30 * 60,
      status: 'abandoned',
      abandonReason: '太累了，想休息',
      distractionCount: 1,
      distractionSeconds: 30
    })
    expect(text).toContain('中断了')
    expect(text).toContain('太累了，想休息')
    expect(text).toContain('放弃不丢人')
  })

  it('不足一分钟的时长显示友好', () => {
    const text = formatExamReport({
      found: true,
      plannedMinutes: 45,
      actualSeconds: 40,
      status: 'abandoned',
      abandonReason: '选错任务了',
      distractionCount: 0,
      distractionSeconds: 0
    })
    expect(text).toContain('不到 1 分钟')
  })
})
