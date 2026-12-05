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

  it('未到期不重复轰炸（按真实节奏每分钟 tick）', () => {
    const { svc, fired } = makeService({ ...DEFAULT_REST_REMINDER, enabled: true })
    const t0 = 1000 * MIN
    expect(svc.tick(t0)).toEqual(['eye', 'water']) // 首次：eye + water 立即到期
    // 之后每分钟 tick 一次（同生产节奏），到 t0+25min
    const kinds: string[] = []
    for (let t = t0 + MIN; t <= t0 + 25 * MIN; t += MIN) kinds.push(...svc.tick(t))
    // 只有 eye 到期一次（间隔 20，在 t0+20min）；water 要 45 分钟
    expect(kinds).toEqual(['eye'])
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
    // 之后按生产节奏每分钟 tick 到 50 分钟
    const kinds: string[] = []
    for (let t = t0 + 2 * MIN; t <= t0 + 50 * MIN; t += MIN) kinds.push(...svc.tick(t))
    // eye 在 20min、40min 各一次；water 在 45min 一次；stand 未启用
    expect(kinds).toEqual(['eye', 'eye', 'water'])
    expect(fired.map((f) => f.kind)).toEqual(['eye', 'eye', 'water'])
  })
})

describe('RestReminderService 休眠恢复', () => {
  it('时间大跳（休眠唤醒）不补偿轰炸，按刚醒来重置计时', () => {
    const { svc, fired } = makeService({ ...DEFAULT_REST_REMINDER, enabled: true })
    svc.apply({ ...DEFAULT_REST_REMINDER, enabled: true })
    const t0 = svc.lastFire().eye!
    // 正常节奏跑 22 分钟：eye 在第 20 分钟响一次
    const kinds: string[] = []
    for (let t = t0 + MIN; t <= t0 + 22 * MIN; t += MIN) kinds.push(...svc.tick(t))
    expect(kinds).toEqual(['eye'])
    // 此刻距上次 tick 30 分钟（>10 分钟阈值）：模拟合盖睡了一觉
    expect(svc.tick(t0 + 52 * MIN)).toEqual([])
    expect(fired.map((f) => f.kind)).toEqual(['eye']) // 没有补偿轰炸
    // 重置后按分钟节奏再跑 21 分钟：eye 又到期一次
    const kinds2: string[] = []
    for (let t = t0 + 53 * MIN; t <= t0 + 52 * MIN + 21 * MIN; t += MIN) kinds2.push(...svc.tick(t))
    expect(kinds2).toEqual(['eye'])
    expect(fired.map((f) => f.kind)).toEqual(['eye', 'eye'])
  })

  it('休息期间 tick 保持计时新鲜，休息结束不误判休眠', () => {
    const cfg = { ...DEFAULT_REST_REMINDER, enabled: true }
    const fired: RestRemindPayload[] = []
    let resting = false
    const svc = new RestReminderService({
      getConfig: () => cfg,
      isResting: () => resting,
      broadcast: (payload) => fired.push(payload)
    })
    svc.apply(cfg)
    const t0 = svc.lastFire().eye!
    // 清醒 1 分钟 → 休息 2 分钟（服务照常每分钟 tick，lastTickAt 保持新鲜）
    svc.tick(t0 + 1 * MIN)
    resting = true
    svc.tick(t0 + 2 * MIN)
    svc.tick(t0 + 3 * MIN)
    resting = false
    // 休息结束 1 分钟后：间隔只过了 1 分钟，不应有任何提醒也不应重置
    expect(svc.tick(t0 + 4 * MIN)).toEqual([])
    // 继续分钟节奏到 24 分钟：eye 正常到期一次
    const kinds: string[] = []
    for (let t = t0 + 5 * MIN; t <= t0 + 24 * MIN; t += MIN) kinds.push(...svc.tick(t))
    expect(kinds).toEqual(['eye'])
    expect(fired.map((f) => f.kind)).toEqual(['eye'])
  })
})
