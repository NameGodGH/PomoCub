import { describe, expect, it } from 'vitest'
import { inSleepWindow, parseHHmm } from '../src/shared/sleep'
import { SleepGuardService } from '../src/main/services/sleep-guard.service'

describe('parseHHmm', () => {
  it('解析合法时间', () => {
    expect(parseHHmm('22:30')).toBe(1350)
    expect(parseHHmm('6:05')).toBe(365)
    expect(parseHHmm('00:00')).toBe(0)
  })
  it('拒绝非法输入', () => {
    expect(parseHHmm('25:00')).toBeNull()
    expect(parseHHmm('abc')).toBeNull()
    expect(parseHHmm('12:70')).toBeNull()
    expect(parseHHmm('')).toBeNull()
  })
})

describe('inSleepWindow', () => {
  it('同日区间', () => {
    expect(inSleepWindow(13 * 60 + 30, 13 * 60, 15 * 60)).toBe(true)
    expect(inSleepWindow(12 * 60, 13 * 60, 15 * 60)).toBe(false)
    expect(inSleepWindow(15 * 60, 13 * 60, 15 * 60)).toBe(false)
  })
  it('跨午夜区间（22:30~06:30）', () => {
    const s = 22 * 60 + 30
    const e = 6 * 60 + 30
    expect(inSleepWindow(23 * 60, s, e)).toBe(true)
    expect(inSleepWindow(3 * 60, s, e)).toBe(true)
    expect(inSleepWindow(6 * 60 + 29, s, e)).toBe(true)
    expect(inSleepWindow(6 * 60 + 30, s, e)).toBe(false)
    expect(inSleepWindow(22 * 60 + 29, s, e)).toBe(false)
    expect(inSleepWindow(12 * 60, s, e)).toBe(false)
  })
  it('起止相等视为关闭', () => {
    expect(inSleepWindow(600, 600, 600)).toBe(false)
  })
})

function makeDeps(cfg: { enabled: boolean; start: string; end: string }, nowFn: () => number) {
  const calls: string[] = []
  return {
    calls,
    deps: {
      getSettings: () => ({ sleepGuard: cfg }),
      showSleepShield: () => calls.push('show'),
      hideShield: () => calls.push('hide'),
      now: nowFn
    }
  }
}

describe('SleepGuardService', () => {
  it('区间内展示一次，不重复弹', () => {
    let t = 1000
    const { calls, deps } = makeDeps({ enabled: true, start: '22:30', end: '06:30' }, () => t)
    const g = new SleepGuardService(deps)
    g.tick(23 * 60, '2026-11-29')
    g.tick(23 * 60 + 1, '2026-11-29')
    expect(calls).toEqual(['show'])
    expect(g.isShowing).toBe(true)
  })

  it('区间外隐藏', () => {
    let t = 1000
    const { calls, deps } = makeDeps({ enabled: true, start: '22:30', end: '06:30' }, () => t)
    const g = new SleepGuardService(deps)
    g.tick(23 * 60, '2026-11-29')
    g.tick(8 * 60, '2026-11-29')
    expect(calls).toEqual(['show', 'hide'])
    expect(g.isShowing).toBe(false)
  })

  it('关闭配置不弹', () => {
    const { calls, deps } = makeDeps({ enabled: false, start: '22:30', end: '06:30' }, () => 1000)
    const g = new SleepGuardService(deps)
    g.tick(23 * 60, '2026-11-29')
    expect(calls).toEqual([])
  })

  it('非法时间配置不弹', () => {
    const { calls, deps } = makeDeps({ enabled: true, start: 'bad', end: '06:30' }, () => 1000)
    const g = new SleepGuardService(deps)
    g.tick(23 * 60, '2026-11-29')
    expect(calls).toEqual([])
  })

  it('贪睡后冷却期内不重弹，冷却后重弹', () => {
    let t = 1000
    const { calls, deps } = makeDeps({ enabled: true, start: '22:30', end: '06:30' }, () => t)
    const g = new SleepGuardService(deps)
    g.tick(23 * 60, '2026-11-29')
    g.snooze(10, '2026-11-29')
    expect(g.isShowing).toBe(false)
    g.tick(23 * 60 + 1, '2026-11-29') // 冷却中
    expect(calls).toEqual(['show', 'hide'])
    t += 11 * 60_000
    g.tick(23 * 60 + 12, '2026-11-29') // 冷却结束
    expect(calls).toEqual(['show', 'hide', 'show'])
    expect(g.usedSnoozes).toBe(1)
  })

  it('说晚安后当天不再打扰，跨天重置', () => {
    const { calls, deps } = makeDeps({ enabled: true, start: '22:30', end: '06:30' }, () => 1000)
    const g = new SleepGuardService(deps)
    g.tick(23 * 60, '2026-11-29')
    g.dismissToday('2026-11-29')
    g.tick(23 * 60 + 30, '2026-11-29')
    expect(calls).toEqual(['show', 'hide'])
    g.tick(23 * 60 + 31, '2026-11-30') // 跨天（跨午夜区间仍活跃）
    expect(calls).toEqual(['show', 'hide', 'show'])
  })

  it('贪睡次数用完当天不再打扰', () => {
    const { calls, deps } = makeDeps({ enabled: true, start: '22:30', end: '06:30' }, () => 1000)
    const g = new SleepGuardService(deps)
    g.tick(23 * 60, 'd1')
    g.snooze(1, 'd1')
    g.tick(23 * 60 + 5, 'd1')
    g.snooze(1, 'd1')
    g.tick(23 * 60 + 10, 'd1')
    g.snooze(1, 'd1') // 第 3 次：达到上限，当天熄火
    g.tick(23 * 60 + 40, 'd1')
    const shows = calls.filter((c) => c === 'show').length
    expect(shows).toBe(1)
  })
})
