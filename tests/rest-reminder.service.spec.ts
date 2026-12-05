/**
 * 休息提醒服务（主进程调度）测试
 */
import { describe, expect, it } from 'vitest'
import { DEFAULT_REST_REMINDER, type RestReminderConfig } from '../src/shared/rest-reminder'
import { RestReminderService } from '../src/main/services/rest-reminder.service'
import type { RestRemindPayload } from '../src/shared/rest-reminder'

const MIN = 60_000

function makeService(cfg: RestReminderConfig, resting = false): {
  svc: RestReminderService
  fired: RestRemindPayload[]
} {
  const fired: RestRemindPayload[] = []
  const svc = new RestReminderService({
    getConfig: () => cfg,
    isResting: () => resting,
    broadcast: (payload) => fired.push(payload)
  })
  return { svc, fired }
}

describe('RestReminderService.tick', () => {
  it('到期时按序广播，并记录触发时间', () => {
    const { svc, fired } = makeService({ ...DEFAULT_REST_REMINDER, enabled: true })
    const due = svc.tick(1000 * MIN)
    expect(due).toEqual(['eye', 'water'])
    expect(fired.map((f) => f.kind)).toEqual(['eye', 'water'])
    expect(fired[0].label.length).toBeGreaterThan(0)
    expect(svc.lastFire().eye).toBe(1000 * MIN)
  })

  it('未到期不重复轰炸', () => {
    const { svc, fired } = makeService({ ...DEFAULT_REST_REMINDER, enabled: true })
    svc.tick(1000 * MIN) // 首次：eye + water 立即到期
    // 5 分钟后：eye（间隔 20）与 water（间隔 45）都没到，且 stand 未启用
    expect(svc.tick(1000 * MIN + 5 * MIN)).toEqual([])
    // 25 分钟后：只有 eye 到期（water 才过 25/45）
    expect(svc.tick(1000 * MIN + 25 * MIN)).toEqual(['eye'])
    expect(fired.map((f) => f.kind)).toEqual(['eye', 'water', 'eye'])
  })

  it('休息段不提醒', () => {
    const { svc, fired } = makeService({ ...DEFAULT_REST_REMINDER, enabled: true }, true)
    expect(svc.tick(1000 * MIN)).toEqual([])
    expect(fired).toEqual([])
  })

  it('总开关关闭不提醒', () => {
    const { svc, fired } = makeService({ ...DEFAULT_REST_REMINDER, enabled: false })
    expect(svc.tick(1000 * MIN)).toEqual([])
    expect(fired).toEqual([])
  })

  it('分项关闭只提醒启用的', () => {
    const cfg: RestReminderConfig = {
      enabled: true,
      eyeEnabled: false,
      eyeIntervalMin: 20,
      waterEnabled: true,
      waterIntervalMin: 45,
      standEnabled: true,
      standIntervalMin: 60
    }
    const { svc, fired } = makeService(cfg)
    expect(svc.tick(1000 * MIN)).toEqual(['water', 'stand'])
    expect(fired.map((f) => f.kind)).toEqual(['water', 'stand'])
  })
})

describe('RestReminderService.apply', () => {
  it('apply 按总开关启停调度器（tick 本身只看配置）', () => {
    const { svc } = makeService({ ...DEFAULT_REST_REMINDER, enabled: false })
    expect(svc.isRunning).toBe(false)
    svc.apply({ ...DEFAULT_REST_REMINDER, enabled: true })
    expect(svc.isRunning).toBe(true)
    svc.apply({ ...DEFAULT_REST_REMINDER, enabled: false })
    expect(svc.isRunning).toBe(false)
    // 重复 apply(true) 不重复启动（幂等）
    svc.apply({ ...DEFAULT_REST_REMINDER, enabled: true })
    svc.apply({ ...DEFAULT_REST_REMINDER, enabled: true })
    expect(svc.isRunning).toBe(true)
  })

  it('启动调度时初始化计时起点：刚启用不立刻轰炸，等满间隔才首提醒', () => {
    const { svc, fired } = makeService({ ...DEFAULT_REST_REMINDER, enabled: true })
    svc.apply({ ...DEFAULT_REST_REMINDER, enabled: true })
    const t0 = svc.lastFire().eye!
    // 刚启用 10 秒：什么都不提醒（此前 lastFireAt 为空会三类同弹）
    expect(svc.tick(t0 + 10_000)).toEqual([])
    // eye 满 20 分钟：只提醒 eye（water 45 分钟未到，stand 未启用）
    expect(svc.tick(t0 + 21 * MIN)).toEqual(['eye'])
    // 50 分钟：eye 上次 +21 已隔 29>20 到期；water 隔 50>45 到期
    expect(svc.tick(t0 + 50 * MIN)).toEqual(['eye', 'water'])
    expect(fired.map((f) => f.kind)).toEqual(['eye', 'eye', 'water'])
  })
})
