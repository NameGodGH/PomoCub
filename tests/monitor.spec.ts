/**
 * 前台监测状态机单元测试（注入假 FFI + 内存记录簿 + 可控时钟）
 * 不依赖 user32.dll / koffi，可在任意平台 CI 上运行。
 */
import { basename } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MonitorService } from '../src/main/services/monitor.service'
import type { MonitorDeps, MonitorEvent } from '../src/main/services/monitor.service'
import type { AppSettings, DistractionKind } from '../src/shared/types'
import { defaultSettings } from '../src/shared/types'

/* ---------- 假 FFI：可编程的前台窗口与空闲时长 ---------- */
function fakeFns(initial: string | null = null, idleSec = 0) {
  let fg = initial
  let idle = idleSec
  return {
    GetForegroundWindow: () => (fg ? 0x1234n : 0n),
    getWindowTitle: () => '测试窗口标题',
    getPid: () => 4321,
    getProcessName: () => fg ?? '',
    getIdleSeconds: () => idle,
    setForeground(name: string | null) { fg = name },
    setIdle(sec: number) { idle = sec }
  }
}
type FakeFns = ReturnType<typeof fakeFns>

/* ---------- 内存版 MonitorDeps：记录事件与分心流水 ---------- */
function memDeps(opts: {
  settings?: Partial<AppSettings>
  guardMode?: 'gentle' | 'strict'
  active?: boolean
  shielding?: boolean
  onEvent?: MonitorDeps['onEvent']
} = {}) {
  const events: MonitorEvent[] = []
  const records: Array<{ id: number; kind: DistractionKind; process: string | null }> = []
  const closed: Array<{ id: number; durationSec: number }> = []
  let nextId = 1
  const settings: AppSettings = { ...defaultSettings(), ...opts.settings }
  const state = { active: opts.active ?? true, guardMode: (opts.guardMode ?? 'gentle') as 'gentle' | 'strict', shielding: opts.shielding ?? false }
  const deps: MonitorDeps = {
    getSettings: () => settings,
    shouldMonitor: () => ({ active: state.active, guardMode: state.guardMode }),
    onEvent: (e) => { events.push(e); opts.onEvent?.(e) },
    recordDistraction: (kind, info) => {
      const id = nextId++
      records.push({ id, kind, process: info?.processName ?? null })
      return id
    },
    closeDistraction: (id, _endedAt, dur) => { closed.push({ id, durationSec: dur }) },
    isShielding: () => state.shielding
  }
  return {
    deps, events, records, closed, state,
    counts(type: MonitorEvent['type']) { return events.filter((e) => e.type === type).length }
  }
}

describe('监测状态机（温和模式 gentle）', () => {
  let fns: FakeFns

  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  function make(d: ReturnType<typeof memDeps>) {
    return new MonitorService(d.deps, fns)
  }

  it('黑名单进程 → 记录 wander 并发出 wander-start', () => {
    fns = fakeFns('game.exe')
    const d = memDeps({ settings: { blacklist: ['game.exe'] } })
    const m = make(d)
    m.start(1000)
    vi.advanceTimersByTime(1000)

    expect(d.records).toEqual([{ id: 1, kind: 'wander', process: 'game.exe' }])
    expect(d.counts('wander-start')).toBe(1)
    m.stop()
  })

  it('非黑名单进程 → 不记录不提醒', () => {
    fns = fakeFns('code.exe')
    const d = memDeps({ settings: { blacklist: ['game.exe'] } })
    const m = make(d)
    m.start(1000)
    vi.advanceTimersByTime(5000)

    expect(d.records).toHaveLength(0)
    expect(d.events).toHaveLength(0)
    m.stop()
  })

  it('同一黑名单进程 90 秒内不重复提醒，超过后再次轻提醒', () => {
    fns = fakeFns('game.exe')
    const d = memDeps({ settings: { blacklist: ['game.exe'] } })
    const m = make(d)
    m.start(1000)
    // 首个 tick：now=1000，开段并记录 lastRemindAt=1000
    vi.advanceTimersByTime(1000)
    expect(d.counts('wander-start')).toBe(1)
    // 推进到 now=92000：91000 > 90000 触发第二次提醒
    vi.advanceTimersByTime(91000)
    expect(d.counts('wander-start')).toBe(2)
    // 仍是同一段，只开过一次记录
    expect(d.records).toHaveLength(1)
    m.stop()
  })

  it('切回正常软件 → 结段并发出 wander-end（时长按 tick 间隔计）', () => {
    fns = fakeFns('game.exe')
    const d = memDeps({ settings: { blacklist: ['game.exe'] } })
    const m = make(d)
    m.start(1000)
    vi.advanceTimersByTime(1000) // 开段，wanderStart=1000
    fns.setForeground('code.exe')
    vi.advanceTimersByTime(1000) // 下一个 tick（now=2000）立即结段，dur=1

    const end = d.events.find((e) => e.type === 'wander-end')
    expect(end).toBeDefined()
    if (end?.type === 'wander-end') expect(end.durationSec).toBe(1)
    expect(d.closed).toEqual([{ id: 1, durationSec: 1 }])
    m.stop()
  })

  it('切换到另一个违规软件 → 先结上一段再开新段', () => {
    fns = fakeFns('game.exe')
    const d = memDeps({ settings: { blacklist: ['game.exe', 'game2.exe'] } })
    const m = make(d)
    m.start(1000)
    vi.advanceTimersByTime(1000) // game.exe 开段
    fns.setForeground('game2.exe')
    vi.advanceTimersByTime(1000) // 切换

    expect(d.closed).toHaveLength(1) // 上一段已结
    expect(d.counts('wander-end')).toBe(1)
    expect(d.records).toHaveLength(2) // 两段记录
    expect(d.records[1].process).toBe('game2.exe')
    m.stop()
  })

  it('专注结束（active=false）→ 现有 wander 结算且不再新开', () => {
    fns = fakeFns('game.exe')
    const d = memDeps({ settings: { blacklist: ['game.exe'] } })
    const m = make(d)
    m.start(1000)
    vi.advanceTimersByTime(1000) // 开段
    d.state.active = false
    vi.advanceTimersByTime(1000) // 仍停留黑名单

    expect(d.counts('wander-end')).toBe(1)
    expect(d.records).toHaveLength(1) // 未新增
    m.stop()
  })
})

describe('监测状态机（强拦截 strict）', () => {
  let fns: FakeFns

  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  function make(d: ReturnType<typeof memDeps>) {
    return new MonitorService(d.deps, fns)
  }

  it('白名单与中性之外的进程 → 记录 forced 并发出 forced-start', () => {
    fns = fakeFns('somegame.exe')
    const d = memDeps({ guardMode: 'strict', settings: { whitelist: ['code.exe'], neutral: ['explorer.exe'] } })
    const m = make(d)
    m.start(1000)
    vi.advanceTimersByTime(1000)

    expect(d.records).toEqual([{ id: 1, kind: 'forced', process: 'somegame.exe' }])
    expect(d.counts('forced-start')).toBe(1)
    expect(d.counts('wander-start')).toBe(0)
    m.stop()
  })

  it('白名单进程与中性进程 → 不违规', () => {
    const d = memDeps({ guardMode: 'strict', settings: { whitelist: ['code.exe'], neutral: ['explorer.exe'] } })
    fns = fakeFns('code.exe')
    const m = make(d)
    m.start(1000)
    vi.advanceTimersByTime(1000)
    fns.setForeground('explorer.exe')
    vi.advanceTimersByTime(1000)

    expect(d.records).toHaveLength(0)
    expect(d.events).toHaveLength(0)
    m.stop()
  })

  it('strict 下黑名单不再有特权：白名单外的黑名单进程照样 forced', () => {
    fns = fakeFns('game.exe')
    const d = memDeps({ guardMode: 'strict', settings: { blacklist: ['game.exe'], whitelist: [], neutral: [] } })
    const m = make(d)
    m.start(1000)
    vi.advanceTimersByTime(1000)

    expect(d.records[0]?.kind).toBe('forced')
    m.stop()
  })

  it('strict 下切回白名单软件 → 结段发出 forced-end', () => {
    fns = fakeFns('somegame.exe')
    const d = memDeps({ guardMode: 'strict', settings: { whitelist: ['code.exe'], neutral: [] } })
    const m = make(d)
    m.start(1000)
    vi.advanceTimersByTime(1000) // 开段
    fns.setForeground('code.exe')
    vi.advanceTimersByTime(1000)

    expect(d.counts('forced-end')).toBe(1)
    expect(d.closed).toHaveLength(1)
    m.stop()
  })

  it('科目白名单（setSubjectExtras）在 strict 下生效', () => {
    fns = fakeFns('mathtool.exe')
    const d = memDeps({ guardMode: 'strict', settings: { whitelist: [], neutral: [] } })
    const m = make(d)
    m.setSubjectExtras(42, ['mathtool.exe'])
    m.start(1000)
    vi.advanceTimersByTime(1000)

    expect(d.records).toHaveLength(0)
    m.stop()
  })

  it('遮挡层盖屏时前台是自己：不结段不发 forced-end，恢复违规前台后段仍连续', () => {
    const self = basename(process.execPath).toLowerCase()
    fns = fakeFns('somegame.exe')
    const d = memDeps({ guardMode: 'strict', settings: { whitelist: ['code.exe'], neutral: [] } })
    const m = make(d)
    m.start(1000)
    vi.advanceTimersByTime(1000) // 开段 + forced-start + 盖屏
    d.state.shielding = true
    fns.setForeground(self)
    vi.advanceTimersByTime(1000) // 遮挡层占着前台

    expect(d.counts('forced-end')).toBe(0)
    expect(d.closed).toHaveLength(0)
    expect(d.records).toHaveLength(1)

    d.state.shielding = false
    fns.setForeground('somegame.exe')
    vi.advanceTimersByTime(1000) // 用户又切回同一违规软件
    fns.setForeground('code.exe')
    vi.advanceTimersByTime(1000) // 回白名单才真正结段

    expect(d.counts('forced-start')).toBe(1) // 同一违规软件不重开段
    expect(d.counts('forced-end')).toBe(1)
    m.stop()
  })

  it('strict 下违规软件之间切换：结旧段但不发 forced-end（遮挡保持），新段照开', () => {
    fns = fakeFns('gamea.exe')
    const d = memDeps({ guardMode: 'strict', settings: { whitelist: ['code.exe'], neutral: [] } })
    const m = make(d)
    m.start(1000)
    vi.advanceTimersByTime(1000)
    fns.setForeground('gameb.exe')
    vi.advanceTimersByTime(1000)

    expect(d.counts('forced-end')).toBe(0) // 切换不撤遮挡
    expect(d.closed).toHaveLength(1) // 旧段统计照记
    expect(d.records).toEqual([
      { id: 1, kind: 'forced', process: 'gamea.exe' },
      { id: 2, kind: 'forced', process: 'gameb.exe' }
    ])
    expect(d.counts('forced-start')).toBe(2)

    fns.setForeground('code.exe')
    vi.advanceTimersByTime(1000)
    expect(d.counts('forced-end')).toBe(1) // 真回白名单才撤
    m.stop()
  })
})

describe('离开检测（两档通用）', () => {
  let fns: FakeFns

  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  function make(d: ReturnType<typeof memDeps>) {
    return new MonitorService(d.deps, fns)
  }

  it('空闲 ≥300 秒 → 记录 away 并发出 away-start（无前台信息）', () => {
    fns = fakeFns('code.exe', 600)
    const d = memDeps()
    const m = make(d)
    m.start(1000)
    vi.advanceTimersByTime(1000)

    expect(d.records).toEqual([{ id: 1, kind: 'away', process: null }])
    expect(d.counts('away-start')).toBe(1)
    m.stop()
  })

  it('阈值边界：299 秒不触发，300 秒触发', () => {
    fns = fakeFns('code.exe', 299)
    const d = memDeps()
    const m = make(d)
    m.start(1000)
    vi.advanceTimersByTime(1000)
    expect(d.records).toHaveLength(0)

    fns.setIdle(300)
    vi.advanceTimersByTime(1000)
    expect(d.records).toHaveLength(1)
    m.stop()
  })

  it('恢复活动 → 结算 away 发出 away-end', () => {
    fns = fakeFns('code.exe', 600)
    const d = memDeps()
    const m = make(d)
    m.start(1000)
    vi.advanceTimersByTime(1000) // away 开始于 now=1000
    fns.setIdle(0)
    vi.advanceTimersByTime(1000) // 下一个 tick（now=2000）立即结算，dur=1

    const end = d.events.find((e) => e.type === 'away-end')
    expect(end).toBeDefined()
    if (end?.type === 'away-end') expect(end.durationSec).toBe(1)
    expect(d.closed).toEqual([{ id: 1, durationSec: 1 }])
    m.stop()
  })

  it('锁屏/挂机（idle 高）→ 立即结掉未关的 wander 段，不与 away 双计', () => {
    fns = fakeFns('game.exe', 0)
    const d = memDeps({ settings: { blacklist: ['game.exe'] } })
    const m = make(d)
    m.start(1000)
    vi.advanceTimersByTime(1000) // tick1：wander 开段（now=1000）
    fns.setIdle(600)
    vi.advanceTimersByTime(1000) // tick2：away 触发，wander 必须先结（dur=1，不含离开时长）

    const wanderEnd = d.events.find((e) => e.type === 'wander-end')
    expect(wanderEnd).toBeDefined()
    if (wanderEnd?.type === 'wander-end') expect(wanderEnd.durationSec).toBe(1)
    // away 段此刻仍开着（不结），只有 wander 段在离开瞬间结算
    expect(d.closed).toEqual([{ id: 1, durationSec: 1 }])
    expect(d.records).toEqual([
      { id: 1, kind: 'wander', process: 'game.exe' },
      { id: 2, kind: 'away', process: null }
    ])
    m.stop()
  })

  it('away 结束后回到同一违规软件 → 开新段而非续段（解锁回原窗口不吞掉离开时长）', () => {
    fns = fakeFns('game.exe', 0)
    const d = memDeps({ settings: { blacklist: ['game.exe'] } })
    const m = make(d)
    m.start(1000)
    vi.advanceTimersByTime(1000) // wander 开段
    fns.setIdle(600)
    vi.advanceTimersByTime(1000) // away 开段，wander 结束
    fns.setIdle(0)
    vi.advanceTimersByTime(1000) // 回到同一 game.exe：away 结束 + wander 开新段

    expect(d.records).toEqual([
      { id: 1, kind: 'wander', process: 'game.exe' },
      { id: 2, kind: 'away', process: null },
      { id: 3, kind: 'wander', process: 'game.exe' }
    ])
    expect(d.counts('wander-start')).toBe(2)
    expect(d.closed).toEqual([
      { id: 1, durationSec: 1 }, // 第一段 wander：离开瞬间结算
      { id: 2, durationSec: 1 } // away：回来时结算，全程 1s
    ])
    m.stop()
  })

  it('非专注状态不触发 away', () => {
    fns = fakeFns('code.exe', 600)
    const d = memDeps({ active: false })
    const m = make(d)
    m.start(1000)
    vi.advanceTimersByTime(2000)

    expect(d.records).toHaveLength(0)
    expect(d.counts('away-start')).toBe(0)
    m.stop()
  })
})

describe('豁免与健壮性', () => {
  let fns: FakeFns

  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  function make(d: ReturnType<typeof memDeps>) {
    return new MonitorService(d.deps, fns)
  }

  it('自身进程（宿主可执行文件）不算分心', () => {
    // vitest 宿主是 node.exe，selfProcess 即 basename(process.execPath)
    const self = process.execPath.split(/[\\/]/).pop()!.toLowerCase()
    fns = fakeFns(self)
    const d = memDeps({ settings: { blacklist: [self, 'electron.exe'] } })
    const m = make(d)
    m.start(1000)
    vi.advanceTimersByTime(1000)

    expect(d.records).toHaveLength(0)
    m.stop()
  })

  it('显式 electron.exe 进程被豁免（即使进了黑名单）', () => {
    fns = fakeFns('electron.exe')
    const d = memDeps({ settings: { blacklist: ['electron.exe'] } })
    const m = make(d)
    m.start(1000)
    vi.advanceTimersByTime(1000)

    expect(d.records).toHaveLength(0)
    m.stop()
  })

  it('取不到前台窗口（hwnd=0）→ tick 安全通过', () => {
    fns = fakeFns(null)
    const d = memDeps({ settings: { blacklist: ['x.exe'] } })
    const m = make(d)
    m.start(1000)
    vi.advanceTimersByTime(2000)

    expect(d.records).toHaveLength(0)
    expect(d.events).toHaveLength(0)
    m.stop()
  })

  it('单次回调异常被 safeTick 吞掉，监测不断线', () => {
    fns = fakeFns('game.exe')
    let boom = true
    const d = memDeps({
      settings: { blacklist: ['game.exe'] },
      onEvent: () => { if (boom) throw new Error('模拟监听方故障') }
    })
    const m = make(d)
    m.start(1000)
    vi.advanceTimersByTime(1000) // 首个 tick 抛错被吞
    boom = false
    fns.setForeground('code.exe')
    vi.advanceTimersByTime(1000) // 后续 tick 正常运行并结段

    // 第一次 tick：onEvent 抛错，但 recordDistraction 已先执行（事件顺序：先记录后通知）
    expect(d.records).toHaveLength(1)
    expect(d.counts('wander-end')).toBe(1) // 第二次 tick 正常结段，监测未断线
    m.stop()
  })
})

describe('最近外来窗口（设置页「拾取刚才的窗口」数据源）', () => {
  let fns: FakeFns

  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  function make(d: ReturnType<typeof memDeps>) {
    return new MonitorService(d.deps, fns)
  }

  it('初始为空：{ info: null, at: null }', () => {
    fns = fakeFns(null)
    const d = memDeps()
    const m = make(d)
    expect(m.getLastForeignForeground()).toEqual({ info: null, at: null })
  })

  it('非自身前台 → 更新 info 与采样时刻', () => {
    fns = fakeFns('chrome.exe')
    const d = memDeps()
    const m = make(d)
    m.start(1000)
    vi.advanceTimersByTime(1000)

    const r = m.getLastForeignForeground()
    expect(r.info?.processName).toBe('chrome.exe')
    expect(typeof r.at).toBe('string')
    expect(r.at).not.toBeNull()
    m.stop()
  })

  it('切回自身（electron.exe）→ 保留上一次外来窗口，不覆盖', () => {
    fns = fakeFns('chrome.exe')
    const d = memDeps()
    const m = make(d)
    m.start(1000)
    vi.advanceTimersByTime(1000)
    fns.setForeground('electron.exe')
    vi.advanceTimersByTime(1000)

    expect(m.getLastForeignForeground().info?.processName).toBe('chrome.exe')
    m.stop()
  })

  it('监测非活跃（暂停/休息）期间外来窗口仍更新', () => {
    fns = fakeFns('game.exe')
    const d = memDeps({ active: false })
    const m = make(d)
    m.start(1000)
    vi.advanceTimersByTime(1000)

    expect(m.getLastForeignForeground().info?.processName).toBe('game.exe')
    m.stop()
  })

  it('前台采样失败（hwnd=0）→ 不覆盖已有外来窗口', () => {
    fns = fakeFns('chrome.exe')
    const d = memDeps()
    const m = make(d)
    m.start(1000)
    vi.advanceTimersByTime(1000)
    fns.setForeground(null)
    vi.advanceTimersByTime(1000)

    expect(m.getLastForeignForeground().info?.processName).toBe('chrome.exe')
    m.stop()
  })
})
