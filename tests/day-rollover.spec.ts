import { describe, expect, it } from 'vitest'
import { DayRolloverService } from '../src/main/services/day-rollover.service'
import { localDayKey } from '../src/shared/types'

/** 造一个可拨动的本地时钟（年月日时分秒均按本地时区解释，跨时区测试也稳） */
function clockAt(y: number, m: number, d: number, h = 12, min = 0): { now: () => Date; set: (y: number, m: number, d: number, h?: number, min?: number) => void } {
  let cur = new Date(y, m - 1, d, h, min, 0, 0)
  return {
    now: () => new Date(cur.getTime()),
    set: (yy, mm, dd, hh = 12, mi = 0) => {
      cur = new Date(yy, mm - 1, dd, hh, mi, 0, 0)
    }
  }
}

describe('DayRolloverService（跨天滚动）', () => {
  it('同一天内反复 check 不回调', () => {
    const c = clockAt(2026, 12, 29, 8)
    const changes: string[] = []
    const svc = new DayRolloverService({ now: c.now, onChange: (k) => changes.push(k) })
    c.set(2026, 12, 29, 23, 59)
    expect(svc.check()).toBeNull()
    expect(svc.check()).toBeNull()
    expect(changes).toEqual([])
    expect(svc.currentDayKey).toBe('2026-12-29')
  })

  it('跨过零点回调一次并返回新日期', () => {
    const c = clockAt(2026, 12, 29, 23, 59)
    const changes: string[] = []
    const svc = new DayRolloverService({ now: c.now, onChange: (k) => changes.push(k) })
    c.set(2026, 12, 30, 0, 1)
    expect(svc.check()).toBe('2026-12-30')
    expect(changes).toEqual(['2026-12-30'])
    expect(svc.currentDayKey).toBe('2026-12-30')
  })

  it('跨天之后同一天不再重复回调（不会每秒刷一次）', () => {
    const c = clockAt(2026, 12, 29, 23, 59)
    const changes: string[] = []
    const svc = new DayRolloverService({ now: c.now, onChange: (k) => changes.push(k) })
    c.set(2026, 12, 30, 0, 0)
    svc.check()
    svc.check()
    svc.check()
    expect(changes).toEqual(['2026-12-30'])
  })

  it('一次跨多天只回调一次，拿到最终日期', () => {
    const c = clockAt(2026, 12, 29, 8)
    const changes: string[] = []
    const svc = new DayRolloverService({ now: c.now, onChange: (k) => changes.push(k) })
    c.set(2027, 1, 2, 9) // 休眠/挂起后醒来
    expect(svc.check()).toBe('2027-01-02')
    expect(changes).toEqual(['2027-01-02'])
  })

  it('时钟回拨（改小日期）也算跨天：宁可刷新一次', () => {
    const c = clockAt(2026, 12, 29, 8)
    const changes: string[] = []
    const svc = new DayRolloverService({ now: c.now, onChange: (k) => changes.push(k) })
    c.set(2026, 12, 28, 8)
    expect(svc.check()).toBe('2026-12-28')
    expect(changes).toEqual(['2026-12-28'])
  })

  it('initialDayKey 可指定基准日（用于从持久状态恢复）', () => {
    const c = clockAt(2026, 12, 29, 8)
    const changes: string[] = []
    const svc = new DayRolloverService({ now: c.now, initialDayKey: '2026-12-28', onChange: (k) => changes.push(k) })
    expect(svc.currentDayKey).toBe('2026-12-28')
    expect(svc.check()).toBe('2026-12-29')
    expect(changes).toEqual(['2026-12-29'])
  })

  it('默认时钟与本地日一致（不写 UTC）', () => {
    const svc = new DayRolloverService({ onChange: () => {} })
    expect(svc.currentDayKey).toBe(localDayKey())
    expect(svc.check()).toBeNull()
  })
})
