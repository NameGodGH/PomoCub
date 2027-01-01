import { describe, expect, it } from 'vitest'
import { inTodayList } from '../src/shared/today-list'

const t = (status: string, todayDate: string | null, isToday = true) => ({ status, todayDate, isToday })
const TODAY = '2026-12-29'

describe('inTodayList（与 tasksRepo.listToday 的 SQL 口径一致）', () => {
  it('未完成、无日期 → 属于今日（历史数据 / 未指定日期）', () => {
    expect(inTodayList(t('active', null), TODAY)).toBe(true)
    expect(inTodayList(t('active', ''), TODAY)).toBe(true)
  })

  it('未完成、日期不晚于今天 → 属于今日（含过期自动顺延）', () => {
    expect(inTodayList(t('active', TODAY), TODAY)).toBe(true)
    expect(inTodayList(t('active', '2026-12-20'), TODAY)).toBe(true)
  })

  it('未完成、日期在明天或更远 → 不属于今日（顺延过后不该再出现在今日）', () => {
    expect(inTodayList(t('active', '2026-12-30'), TODAY)).toBe(false)
    expect(inTodayList(t('active', '2027-01-05'), TODAY)).toBe(false)
  })

  it('已完成只看今天完成的', () => {
    expect(inTodayList(t('done', TODAY), TODAY)).toBe(true)
    expect(inTodayList(t('done', '2026-12-28'), TODAY)).toBe(false)
    expect(inTodayList(t('done', '2026-12-30'), TODAY)).toBe(false)
  })

  it('已完成、无日期 → 算今日（与 SQL 的 today_date IS NULL 分支一致）', () => {
    expect(inTodayList(t('done', null), TODAY)).toBe(true)
  })

  it('其它状态一律不算', () => {
    expect(inTodayList(t('archived', TODAY), TODAY)).toBe(false)
    expect(inTodayList(t('', TODAY), TODAY)).toBe(false)
  })

  it('没放进「今日待办」的任务一律不算（SQL 的 is_today = 1 前置条件）', () => {
    expect(inTodayList(t('active', TODAY, false), TODAY)).toBe(false)
    expect(inTodayList(t('active', null, false), TODAY)).toBe(false)
    expect(inTodayList(t('done', TODAY, false), TODAY)).toBe(false)
  })

  it('日期比较是字符串字典序，跨月跨年同样正确', () => {
    expect(inTodayList(t('active', '2026-12-31'), '2027-01-01')).toBe(true)
    expect(inTodayList(t('done', '2027-01-01'), '2026-12-31')).toBe(false)
  })
})
