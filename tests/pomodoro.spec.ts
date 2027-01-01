/**
 * 番茄状态机单元测试（注入内存存储 + 可控时钟）
 */
import { describe, expect, it } from 'vitest'
import { PomodoroEngine } from '../src/main/services/pomodoro.service'
import type { PomodoroStore } from '../src/main/services/pomodoro.service'
import type { AppSettings, PomodoroRecord, Task } from '../src/shared/types'
import { defaultSettings } from '../src/shared/types'

interface MemStore extends PomodoroStore {
  records: PomodoroRecord[]
  tasks: Map<number, Task>
  active: Record<string, unknown> | null
  addTask(title: string, intercept?: Task['intercept']): number
}

function memStore(): MemStore {
  const records: PomodoroRecord[] = []
  const tasks = new Map<number, Task>()
  let nextId = 1
  let nextTaskId = 100
  const store: MemStore = {
    records,
    tasks,
    active: null as Record<string, unknown> | null,
    insertRecord(p: Omit<PomodoroRecord, 'id'>): number {
      const id = nextId++
      records.push({ ...p, id })
      return id
    },
    updateRecord(id: number, patch: Partial<PomodoroRecord>): void {
      const i = records.findIndex((r) => r.id === id)
      if (i >= 0) records[i] = { ...records[i], ...patch }
    },
    findRunningRecord(): PomodoroRecord | undefined {
      return [...records].reverse().find((r) => r.status === 'running')
    },
    taskById(id: number): Task | undefined {
      return tasks.get(id)
    },
    incTaskActualPomodoros(id: number): void {
      const t = tasks.get(id)
      if (t) t.actualPomodoros += 1
    },
    completedTodayCount(): number {
      return records.filter((r) => r.status === 'completed').length
    },
    saveActiveState(p: Record<string, unknown> | null): void {
      store.active = p
    },
    loadActiveState(): Record<string, unknown> | null {
      return store.active
    },
    /** 测试辅助：添加任务 */
    addTask(title: string, intercept: Task['intercept'] = 'follow'): number {
      const id = nextTaskId++
      tasks.set(id, {
        id,
        subjectId: null,
        title,
        note: '',
        priority: 'mid',
        dueDate: null,
        estimatePomodoros: 1,
        estimateMinutes: null,
        actualPomodoros: 0,
        status: 'active',
        intercept,
        repeatRule: 'none',
        isToday: true,
        todayDate: null,
        sort: 0,
        createdAt: new Date().toISOString(),
        completedAt: null
      })
      return id
    },
  }
  return store
}

function makeEngine(store: ReturnType<typeof memStore>, settings: Partial<AppSettings> = {}, startMs = 1_000_000) {
  let t = startMs
  const engine = new PomodoroEngine(
    store,
    () => ({ ...defaultSettings(), ...settings }),
    {
      onSnapshot: () => {},
      onStarted: () => {},
      onPaused: () => {},
      onResumed: () => {},
      onCompleted: () => {},
      onAbandoned: () => {},
      onBreakFinished: () => {}
    },
    () => t
  )
  return {
    engine,
    advance(ms: number): void {
      t += ms
      engine.tick()
    },
    set(ms: number): void {
      t = ms
    }
  }
}

describe('PomodoroEngine 基础流转', () => {
  it('开始专注 → 创建 running 记录，快照为 focusing', () => {
    const store = memStore()
    const { engine } = makeEngine(store)
    engine.start({ mode: 'pomodoro', plannedMinutes: 25 })
    expect(engine.currentState).toBe('focusing')
    expect(store.records).toHaveLength(1)
    expect(store.records[0].status).toBe('running')
    expect(engine.snapshot().state).toBe('focusing')
  })

  it('倒计时到期 → 记录完成并进入短休息', () => {
    const store = memStore()
    const { engine, advance } = makeEngine(store, { focusMinutes: 25, shortBreakMinutes: 5 })
    engine.start({ mode: 'pomodoro', plannedMinutes: 25 })
    advance(25 * 60_000 + 50) // 25 分钟 + 一点余量
    expect(store.records[0].status).toBe('completed')
    expect(store.records[0].actualSeconds).toBe(25 * 60)
    expect(engine.currentState).toBe('break')
    expect(engine.snapshot().remainSeconds).toBeGreaterThan(0)
  })

  it('完成任务番茄 → 任务 actualPomodoros +1', () => {
    const store = memStore()
    const taskId = store.addTask('数学卷')
    const { engine, advance } = makeEngine(store)
    engine.start({ mode: 'pomodoro', taskId, plannedMinutes: 5 })
    advance(5 * 60_000 + 50)
    expect(store.tasks.get(taskId)?.actualPomodoros).toBe(1)
  })

  it('宽容模式可暂停/继续，暂停次数入记录', () => {
    const store = memStore()
    const { engine, advance } = makeEngine(store)
    engine.start({ mode: 'pomodoro', plannedMinutes: 25, discipline: 'lenient' })
    advance(60_000)
    expect(engine.pause()).toBe(true)
    expect(engine.currentState).toBe('paused')
    advance(10 * 60_000) // 暂停期不计时
    expect(engine.snapshot().remainSeconds).toBe(24 * 60)
    expect(engine.resume()).toBe(true)
    expect(engine.snapshot().pauseCount).toBe(1)
    expect(store.records[0].pauseCount).toBe(1)
  })

  it('严格模式不可暂停', () => {
    const store = memStore()
    const { engine } = makeEngine(store)
    engine.start({ mode: 'pomodoro', plannedMinutes: 25, discipline: 'strict' })
    expect(engine.pause()).toBe(false)
    expect(engine.currentState).toBe('focusing')
  })

  it('放弃 → 记录 abandoned + 理由，回 idle', () => {
    const store = memStore()
    const { engine, advance } = makeEngine(store)
    engine.start({ mode: 'pomodoro', plannedMinutes: 25 })
    advance(120_000)
    engine.abandon('临时有事')
    expect(store.records[0].status).toBe('abandoned')
    expect(store.records[0].abandonReason).toBe('临时有事')
    expect(engine.currentState).toBe('idle')
  })

  it('放弃 → 触发 onAbandoned（安慰气泡），退出收尾传 false 不触发', () => {
    const store = memStore()
    let t = 1_000_000
    const got: PomodoroRecord[] = []
    const engine = new PomodoroEngine(
      store,
      () => defaultSettings(),
      {
        onSnapshot: () => {},
        onStarted: () => {},
        onPaused: () => {},
        onResumed: () => {},
        onCompleted: () => {},
        onAbandoned: (rec) => got.push(rec),
        onBreakFinished: () => {}
      },
      () => t
    )
    engine.start({ mode: 'pomodoro', plannedMinutes: 25 })
    t += 120_000
    engine.abandon('临时有事')
    expect(got).toHaveLength(1)
    expect(got[0].status).toBe('abandoned')
    expect(got[0].abandonReason).toBe('临时有事')
    expect(got[0].actualSeconds).toBe(120)

    // 退出应用时的被动收尾不再广播
    engine.start({ mode: 'pomodoro', plannedMinutes: 25 })
    t += 60_000
    engine.abandon('应用退出', false)
    expect(got).toHaveLength(1)
    expect(store.records[1].status).toBe('abandoned')
  })

  it('休息结束 → 回 idle，不自动开始下一个（默认）', () => {
    const store = memStore()
    const { engine, advance } = makeEngine(store, { focusMinutes: 5, shortBreakMinutes: 5 })
    engine.start({ mode: 'pomodoro', plannedMinutes: 5 })
    advance(5 * 60_000 + 50)
    expect(engine.currentState).toBe('break')
    advance(5 * 60_000)
    expect(engine.currentState).toBe('idle')
  })

  it('第 4 个番茄后进入长休息', () => {
    const store = memStore()
    const { engine, advance } = makeEngine(store, {
      focusMinutes: 5,
      shortBreakMinutes: 1,
      longBreakMinutes: 20,
      cyclesBeforeLongBreak: 4
    })
    for (let i = 1; i <= 4; i++) {
      engine.start({ mode: 'pomodoro', plannedMinutes: 5 })
      advance(5 * 60_000 + 50)
      if (i < 4) {
        expect(engine.currentState).toBe('break')
        engine.skipBreak()
      } else {
        expect(engine.currentState).toBe('long-break')
      }
    }
    expect(store.records.filter((r) => r.status === 'completed')).toHaveLength(4)
  })

  it('正计时模式不自动结束，可长时间累计', () => {
    const store = memStore()
    const { engine, advance } = makeEngine(store)
    engine.start({ mode: 'stopwatch' })
    advance(3 * 3600_000)
    expect(engine.currentState).toBe('focusing')
    expect(engine.snapshot().remainSeconds).toBe(3 * 3600)
  })

  it('专注中换绑任务 → 计时继续，记录 taskSwitched', () => {
    const store = memStore()
    const t1 = store.addTask('任务一')
    const t2 = store.addTask('任务二')
    const { engine, advance } = makeEngine(store)
    engine.start({ mode: 'pomodoro', taskId: t1, plannedMinutes: 25 })
    advance(60_000)
    expect(engine.switchTask(t2)).toBe(true)
    expect(engine.snapshot().taskId).toBe(t2)
    expect(store.records[0].taskSwitched).toBe(true)
  })
})

describe('PomodoroEngine 崩溃恢复', () => {
  it('专注中崩溃 → 重启恢复计时（经过时间计入）', () => {
    const store = memStore()
    const { engine, advance, set } = makeEngine(store, {}, 1_000_000)
    engine.start({ mode: 'pomodoro', plannedMinutes: 25 })
    advance(120_000)

    // 模拟重启：新引擎实例（时间继续走）
    set(1_000_000 + 300_000) // 崩溃后 3 分钟过去
    const engine2 = new PomodoroEngine(
      store,
      () => defaultSettings(),
      {
        onSnapshot: () => {},
        onStarted: () => {},
        onPaused: () => {},
        onResumed: () => {},
        onCompleted: () => {},
        onAbandoned: () => {},
        onBreakFinished: () => {}
      },
      () => 1_000_000 + 300_000
    )
    expect(engine2.restore()).toBe(true)
    expect(engine2.currentState).toBe('focusing')
    // 专注进行了 2 分钟（崩溃期 3 分钟也计入真实经过时间）
    const remain = engine2.snapshot().remainSeconds
    expect(remain).toBe(25 * 60 - 5 * 60)
  })

  it('专注已超时崩溃 → 重启按完成计并回 idle', () => {
    const store = memStore()
    const { engine, set } = makeEngine(store, {}, 1_000_000)
    engine.start({ mode: 'pomodoro', plannedMinutes: 25 })
    set(1_000_000 + 26 * 60_000)
    const engine2 = new PomodoroEngine(
      store,
      () => defaultSettings(),
      { onSnapshot: () => {}, onStarted: () => {}, onPaused: () => {}, onResumed: () => {}, onCompleted: () => {}, onAbandoned: () => {}, onBreakFinished: () => {} },
      () => 1_000_000 + 26 * 60_000
    )
    expect(engine2.restore()).toBe(false)
    expect(store.records[0].status).toBe('completed')
  })

  it('无活动状态 → restore 返回 false', () => {
    const store = memStore()
    const { engine } = makeEngine(store)
    expect(engine.restore()).toBe(false)
  })
})

describe('快照暴露当前番茄记录 id（专注速记的挂载点）', () => {
  it('空闲时没有记录 id', () => {
    const store = memStore()
    const { engine } = makeEngine(store)
    expect(engine.snapshot().recordId).toBeNull()
    expect(engine.currentRecordId).toBeNull()
  })

  it('开始专注后指向刚创建的 running 记录', () => {
    const store = memStore()
    const { engine } = makeEngine(store)
    engine.start({ mode: 'pomodoro', plannedMinutes: 25 })
    expect(store.records).toHaveLength(1)
    expect(engine.snapshot().recordId).toBe(store.records[0].id)
    expect(engine.snapshot().recordId).toBe(engine.currentRecordId)
  })

  it('暂停期间仍指向同一条记录（速记继续挂在这个番茄上）', () => {
    const store = memStore()
    const { engine } = makeEngine(store)
    engine.start({ mode: 'pomodoro', plannedMinutes: 25 })
    const rid = engine.snapshot().recordId
    engine.pause()
    expect(engine.snapshot().state).toBe('paused')
    expect(engine.snapshot().recordId).toBe(rid)
  })

  it('完成进入休息后清空（休息不占记录，速记入口随之收起）', () => {
    const store = memStore()
    const { engine, advance } = makeEngine(store, { focusMinutes: 25, shortBreakMinutes: 5 })
    engine.start({ mode: 'pomodoro', plannedMinutes: 25 })
    advance(25 * 60_000 + 50)
    expect(engine.currentState).toBe('break')
    expect(engine.snapshot().recordId).toBeNull()
  })
})
