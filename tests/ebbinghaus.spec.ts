import { describe, expect, it } from 'vitest'
import { addDays, firstReview, nextReview, isDue, REVIEW_STAGE_DAYS, MAX_REVIEW_STAGE } from '../src/shared/ebbinghaus'

describe('addDays', () => {
  it('跨月/跨年正确', () => {
    expect(addDays('2026-01-31', 1)).toBe('2026-02-01')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01')
  })
})

describe('firstReview / nextReview', () => {
  it('完成次日进入第 1 阶段', () => {
    expect(firstReview('2026-12-12')).toEqual({ stage: 1, dueDayKey: '2026-12-13' })
  })
  it('阶段推进按 1/2/4/7/15 天', () => {
    let p = firstReview('2026-12-01')
    const trail: string[] = []
    while (p !== null) {
      trail.push(p.dueDayKey)
      const nx = nextReview(p.stage, p.dueDayKey)
      if (nx === null) break
      p = nx
    }
    expect(trail).toEqual(['2026-12-02', '2026-12-04', '2026-12-08', '2026-12-15', '2026-12-30'])
    expect(REVIEW_STAGE_DAYS).toEqual([1, 2, 4, 7, 15])
    expect(MAX_REVIEW_STAGE).toBe(5)
  })
  it('最后一阶段完成后毕业(null)', () => {
    expect(nextReview(MAX_REVIEW_STAGE, '2026-12-12')).toBeNull()
    expect(nextReview(0, '2026-12-12')).toBeNull()
  })
})

describe('isDue', () => {
  it('今天及过期都算到期', () => {
    expect(isDue('2026-12-12', '2026-12-12')).toBe(true)
    expect(isDue('2026-12-11', '2026-12-12')).toBe(true)
    expect(isDue('2026-12-13', '2026-12-12')).toBe(false)
  })
})
