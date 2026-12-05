/**
 * 休息提醒调度纯逻辑测试
 */
import { describe, expect, it } from 'vitest'
import { DEFAULT_REST_REMINDER, dueReminders, intervalOf, reminderMessage, reminderLabel } from '../src/shared/rest-reminder'

const MIN = 60_000

describe('intervalOf', () => {
  it('总开关关闭时全部不提醒', () => {
    expect(intervalOf({ ...DEFAULT_REST_REMINDER, enabled: false }, 'eye')).toBeNull()
  })
  it('分项未启用返回 null', () => {
    const cfg = { ...DEFAULT_REST_REMINDER, enabled: true, standEnabled: false }
    expect(intervalOf(cfg, 'stand')).toBeNull()
    expect(intervalOf(cfg, 'eye')).toBe(20)
  })
  it('间隔有下限保护', () => {
    const cfg = { ...DEFAULT_REST_REMINDER, enabled: true, eyeEnabled: true, eyeIntervalMin: 1 }
    expect(intervalOf(cfg, 'eye')).toBe(5)
  })
})

describe('dueReminders', () => {
  const cfg = { ...DEFAULT_REST_REMINDER, enabled: true }

  it('从未触发过：所有启用的种类立即到期', () => {
    expect(dueReminders(cfg, {}, 1000 * MIN)).toEqual(['eye', 'water'])
  })

  it('未到间隔不触发', () => {
    const last = { eye: 1000 * MIN }
    expect(dueReminders(cfg, last, 1000 * MIN + 19 * MIN)).toEqual(['water'])
  })

  it('到达间隔即触发', () => {
    const last = { eye: 1000 * MIN }
    expect(dueReminders(cfg, last, 1000 * MIN + 20 * MIN)).toEqual(['eye', 'water'])
  })

  it('全部到期按 eye→water→stand 排序', () => {
    const cfgAll = { ...cfg, standEnabled: true }
    const t = 2000 * MIN
    expect(dueReminders(cfgAll, { eye: t, water: t, stand: t }, t + 90 * MIN)).toEqual(['eye', 'water', 'stand'])
  })

  it('总开关关闭时永不触发', () => {
    expect(dueReminders({ ...cfg, enabled: false }, {}, 9999 * MIN)).toEqual([])
  })
})

describe('文案', () => {
  it('三类提醒都有文案和标签', () => {
    for (const k of ['eye', 'water', 'stand'] as const) {
      expect(reminderMessage(k).length).toBeGreaterThan(4)
      expect(reminderLabel(k).length).toBeGreaterThan(0)
    }
  })
})
