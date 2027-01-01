/**
 * 小熊番茄 —— 番茄计时状态机（运行于主进程，崩溃可恢复）
 *
 * 设计要点（对应 V1.0 设计文档第六章）：
 * - 状态：idle / confirm / focusing / paused / break / long-break
 * - 严格模式不可暂停；宽容模式暂停计数入统计
 * - 放弃后回 idle，绝不自动开始下一个
 * - 专注中可换绑任务（记录 taskSwitched）
 * - 每次状态变化持久化，重启后恢复进行中的番茄
 */
import type {
  AppSettings,
  Discipline,
  GuardMode,
  PomodoroRecord,
  PomodoroSnapshot,
  Task,
  TimerMode
} from '../../shared/types'
import { localDayKey } from '../../shared/types'

/* ---------- 存储适配接口（主进程用 SQLite 实现，单元测试用内存实现） ---------- */

export interface PomodoroStore {
  insertRecord(p: Omit<PomodoroRecord, 'id'>): number
  updateRecord(id: number, patch: Partial<PomodoroRecord>): void
  findRunningRecord(): PomodoroRecord | undefined
  taskById(id: number): Task | undefined
  incTaskActualPomodoros(id: number): void
  completedTodayCount(): number
  saveActiveState(payload: Record<string, unknown> | null): void
  loadActiveState(): Record<string, unknown> | null
}

export interface PomodoroCallbacks {
  onSnapshot(_s: PomodoroSnapshot): void
  onStarted(): void
  onPaused(): void
  onResumed(): void
  onCompleted(_rec: PomodoroRecord, _next: 'break' | 'long-break' | 'idle'): void
  onAbandoned(_rec: PomodoroRecord): void
  onBreakFinished(): void
}

export interface StartOptions {
  mode: TimerMode
  taskId?: number | null
  plannedMinutes?: number
  discipline?: Discipline
  guardMode?: GuardMode
}

interface ActiveState {
  state: PomodoroSnapshot['state']
  mode: TimerMode
  discipline: Discipline
  guardMode: GuardMode
  taskId: number | null
  startedAtMs: number
  accumulatedMs: number
  pausedAtMs: number | null
  plannedMinutes: number
  cycleIndex: number
  recordId: number | null
  pauseCount: number
  taskSwitched: boolean
  breakUntilMs: number | null
}

export class PomodoroEngine {
  private state: ActiveState = {
    state: 'idle',
    mode: 'pomodoro',
    discipline: 'lenient',
    guardMode: 'gentle',
    taskId: null,
    startedAtMs: 0,
    accumulatedMs: 0,
    pausedAtMs: null,
    plannedMinutes: 25,
    cycleIndex: 0,
    recordId: null,
    pauseCount: 0,
    taskSwitched: false,
    breakUntilMs: null
  }

  private breakKind: 'break' | 'long-break' = 'break'

  constructor(
    private store: PomodoroStore,
    private getSettings: () => AppSettings,
    private cb: PomodoroCallbacks,
    private now: () => number = () => Date.now()
  ) {}

  /* ---------- 查询 ---------- */

  get currentState(): PomodoroSnapshot['state'] {
    return this.state.state
  }

  get isFocusing(): boolean {
    return this.state.state === 'focusing' || this.state.state === 'paused'
  }

  get currentRecordId(): number | null {
    return this.state.recordId
  }

  /** 恢复进行中的番茄后，装配层用它重算任务科目白名单 */
  get currentTaskId(): number | null {
    return this.state.taskId
  }

  get currentGuardMode(): GuardMode | null {
    return this.isFocusing ? this.state.guardMode : null
  }

  elapsedMs(): number {
    const s = this.state
    if (s.state === 'focusing') return s.accumulatedMs + (this.now() - s.startedAtMs)
    if (s.state === 'paused') return s.accumulatedMs
    return 0
  }

  totalMs(): number {
    return this.state.plannedMinutes * 60_000
  }

  remainSeconds(): number {
    const s = this.state
    if (s.mode === 'stopwatch') return Math.floor(this.elapsedMs() / 1000)
    if (s.state === 'break' || s.state === 'long-break') {
      return s.breakUntilMs ? Math.max(0, Math.ceil((s.breakUntilMs - this.now()) / 1000)) : 0
    }
    return Math.max(0, Math.ceil((this.totalMs() - this.elapsedMs()) / 1000))
  }

  snapshot(): PomodoroSnapshot {
    const s = this.state
    const task = s.taskId ? this.store.taskById(s.taskId) : undefined
    const subjectName = task?.subjectId ? this.subjectName(task) : ''
    const showRemain = s.mode === 'stopwatch' ? Math.floor(this.elapsedMs() / 1000) : this.remainSeconds()
    return {
      state: s.state,
      mode: s.mode,
      discipline: s.discipline,
      guardMode: s.guardMode,
      taskId: s.taskId,
      taskTitle: task?.title ?? (s.mode === 'stopwatch' ? '自由专注' : ''),
      subjectName,
      subjectColor: task?.subjectId ? this.subjectColor(task) : '',
      remainSeconds: showRemain,
      totalSeconds: s.mode === 'stopwatch' ? Math.floor(this.elapsedMs() / 1000) : this.totalMs() / 1000,
      pauseCount: s.pauseCount,
      completedToday: this.store.completedTodayCount(),
      cycleIndex: (s.cycleIndex % this.getSettings().cyclesBeforeLongBreak) + (this.isFocusing ? 1 : 0),
      recordId: s.recordId
    }
  }

  private subjectName(_task: Task): string {
    return ''
  }
  private subjectColor(_task: Task): string {
    return ''
  }

  /* ---------- 指令 ---------- */

  /** 支持科目信息注入（由外部装配层提供，避免引擎直接依赖科目表） */
  setSubjectResolver(resolve: (subjectId: number | null) => { name: string; color: string }): void {
    this.subjectName = (t: Task) => resolve(t.subjectId).name
    this.subjectColor = (t: Task) => resolve(t.subjectId).color
  }

  start(opts: StartOptions): void {
    if (this.state.state === 'focusing' || this.state.state === 'paused') return
    const settings = this.getSettings()
    const task = opts.taskId ? this.store.taskById(opts.taskId) : undefined
    const s = this.state
    s.state = 'focusing'
    s.mode = opts.mode
    s.discipline = opts.discipline ?? settings.discipline
    s.guardMode = opts.guardMode ?? settings.guardMode
    s.taskId = opts.taskId ?? null
    s.plannedMinutes = opts.plannedMinutes ?? (opts.mode === 'pomodoro' ? settings.focusMinutes : 25)
    s.startedAtMs = this.now()
    s.accumulatedMs = 0
    s.pausedAtMs = null
    s.pauseCount = 0
    s.taskSwitched = false
    s.breakUntilMs = null
    s.recordId = this.store.insertRecord({
      taskId: s.taskId,
      subjectId: task?.subjectId ?? null,
      mode: s.mode,
      discipline: s.discipline,
      guardMode: s.guardMode,
      dayKey: localDayKey(),
      startedAt: new Date(s.startedAtMs).toISOString(),
      endedAt: null,
      plannedMinutes: s.plannedMinutes,
      actualSeconds: 0,
      status: 'running',
      pauseCount: 0,
      abandonReason: null,
      taskSwitched: false,
      isManual: false
    })
    this.persist()
    this.cb.onStarted()
    this.emit()
  }

  pause(): boolean {
    const s = this.state
    if (s.state !== 'focusing') return false
    if (s.discipline === 'strict') return false // 严格模式不可暂停
    s.accumulatedMs += this.now() - s.startedAtMs
    s.pausedAtMs = this.now()
    s.pauseCount += 1
    s.state = 'paused'
    if (s.recordId) this.store.updateRecord(s.recordId, { pauseCount: s.pauseCount })
    this.persist()
    this.cb.onPaused()
    this.emit()
    return true
  }

  resume(): boolean {
    const s = this.state
    if (s.state !== 'paused') return false
    s.startedAtMs = this.now()
    s.pausedAtMs = null
    s.state = 'focusing'
    this.persist()
    this.cb.onResumed()
    this.emit()
    return true
  }

  /** 专注中换绑任务：计时继续，记录一次换绑 */
  switchTask(taskId: number): boolean {
    const s = this.state
    if (s.state !== 'focusing' && s.state !== 'paused') return false
    const task = this.store.taskById(taskId)
    if (!task) return false
    s.taskId = taskId
    s.taskSwitched = true
    if (s.recordId) {
      this.store.updateRecord(s.recordId, { taskId, subjectId: task.subjectId ?? null, taskSwitched: true })
    }
    this.persist()
    this.emit()
    return true
  }

  /**
   * 放弃：记录未完成，回 idle（不自动开始下一个）
   * @param notify 是否触发 onAbandoned（退出应用时的被动收尾传 false，避免销毁前多余广播）
   */
  abandon(reason = '', notify = true): void {
    const s = this.state
    if (s.state !== 'focusing' && s.state !== 'paused' && s.state !== 'break' && s.state !== 'long-break') return
    const elapsed = this.elapsedMs()
    const abandonReason = reason || '主动放弃'
    let rec: PomodoroRecord | null = null
    if (s.recordId) {
      this.store.updateRecord(s.recordId, {
        status: 'abandoned',
        endedAt: new Date(this.now()).toISOString(),
        actualSeconds: Math.floor(elapsed / 1000),
        abandonReason
      })
      // 放弃也要回给装配层（安慰气泡），此前回调注册了却从未触发
      rec = {
        id: s.recordId,
        taskId: s.taskId,
        subjectId: null,
        mode: s.mode,
        discipline: s.discipline,
        guardMode: s.guardMode,
        dayKey: localDayKey(),
        startedAt: new Date(s.startedAtMs).toISOString(),
        endedAt: new Date(this.now()).toISOString(),
        plannedMinutes: s.plannedMinutes,
        actualSeconds: Math.floor(elapsed / 1000),
        status: 'abandoned',
        pauseCount: s.pauseCount,
        abandonReason,
        taskSwitched: s.taskSwitched,
        isManual: false
      }
    }
    this.toIdle()
    if (rec && notify) this.cb.onAbandoned(rec)
    this.emit()
  }

  /** 跳过休息 */
  skipBreak(): void {
    const s = this.state
    if (s.state !== 'break' && s.state !== 'long-break') return
    this.toIdle()
    this.emit()
  }

  /** 每秒 tick：由外部 setInterval 驱动（便于测试） */
  tick(): void {
    const s = this.state
    if (s.state === 'focusing') {
      if (s.mode !== 'stopwatch' && this.elapsedMs() >= this.totalMs()) {
        this.finishFocus()
      } else {
        this.emit()
      }
    } else if (s.state === 'break' || s.state === 'long-break') {
      if (s.breakUntilMs && this.now() >= s.breakUntilMs) {
        this.finishBreak()
      } else {
        this.emit()
      }
    }
  }

  /* ---------- 内部流转 ---------- */

  private finishFocus(): void {
    const s = this.state
    const elapsed = Math.floor(this.elapsedMs() / 1000)
    const total = Math.floor(this.totalMs() / 1000)
    if (s.recordId) {
      this.store.updateRecord(s.recordId, {
        status: 'completed',
        endedAt: new Date(this.now()).toISOString(),
        actualSeconds: s.mode === 'stopwatch' ? elapsed : total
      })
    }
    if (s.taskId && s.mode === 'pomodoro') this.store.incTaskActualPomodoros(s.taskId)

    const settings = this.getSettings()
    const nextIndex = s.cycleIndex + 1
    s.cycleIndex = nextIndex

    let next: 'break' | 'long-break' | 'idle' = 'idle'
    if (s.mode === 'pomodoro') {
      const isLong = nextIndex % settings.cyclesBeforeLongBreak === 0
      this.beginBreak(isLong)
      next = isLong ? 'long-break' : 'break'
    } else {
      this.toIdle()
    }
    const rec: PomodoroRecord = {
      id: s.recordId ?? 0,
      taskId: s.taskId,
      subjectId: null,
      mode: s.mode,
      discipline: s.discipline,
      guardMode: s.guardMode,
      dayKey: localDayKey(),
      startedAt: new Date(s.startedAtMs).toISOString(),
      endedAt: new Date(this.now()).toISOString(),
      plannedMinutes: s.plannedMinutes,
      actualSeconds: s.mode === 'stopwatch' ? elapsed : total,
      status: 'completed',
      pauseCount: s.pauseCount,
      abandonReason: null,
      taskSwitched: s.taskSwitched,
      isManual: false
    }
    this.cb.onCompleted(rec, next)
    this.emit()
  }

  private beginBreak(long: boolean): void {
    const s = this.state
    const minutes = long ? this.getSettings().longBreakMinutes : this.getSettings().shortBreakMinutes
    s.state = long ? 'long-break' : 'break'
    this.breakKind = long ? 'long-break' : 'break'
    s.breakUntilMs = this.now() + minutes * 60_000
    s.recordId = null // 专注记录已完结，休息不占记录
    this.persist()
  }

  private finishBreak(): void {
    const settings = this.getSettings()
    const wasAuto = settings.autoStartNext
    const s = this.state
    const mode = s.mode
    const taskId = s.taskId
    this.toIdle()
    this.cb.onBreakFinished()
    if (wasAuto) {
      this.start({ mode, taskId })
    }
    this.emit()
  }

  private toIdle(): void {
    const s = this.state
    const rec = s.recordId
    if (rec) {
      // 异常路径兜底：仍 running 的记录关闭掉
      this.store.updateRecord(rec, { status: 'abandoned', endedAt: new Date(this.now()).toISOString() })
    }
    s.state = 'idle'
    s.recordId = null
    s.breakUntilMs = null
    s.pausedAtMs = null
    s.accumulatedMs = 0
    s.startedAtMs = 0
    this.persist()
  }

  private persist(): void {
    const s = this.state
    if (s.state === 'idle') {
      this.store.saveActiveState(null)
      return
    }
    this.store.saveActiveState({
      state: s.state,
      mode: s.mode,
      discipline: s.discipline,
      guardMode: s.guardMode,
      taskId: s.taskId,
      startedAtMs: s.startedAtMs,
      accumulatedMs: s.accumulatedMs,
      pausedAtMs: s.pausedAtMs,
      plannedMinutes: s.plannedMinutes,
      cycleIndex: s.cycleIndex,
      recordId: s.recordId,
      pauseCount: s.pauseCount,
      taskSwitched: s.taskSwitched,
      breakUntilMs: s.breakUntilMs
    })
  }

  private emit(): void {
    this.cb.onSnapshot(this.snapshot())
  }

  /* ---------- 崩溃恢复 ---------- */

  restore(): boolean {
    const saved = this.store.loadActiveState()
    if (!saved) return false
    try {
      const s = this.state
      s.mode = saved.mode as TimerMode
      s.discipline = saved.discipline as Discipline
      s.guardMode = saved.guardMode as GuardMode
      s.taskId = (saved.taskId as number | null) ?? null
      s.startedAtMs = Number(saved.startedAtMs ?? 0)
      s.accumulatedMs = Number(saved.accumulatedMs ?? 0)
      s.pausedAtMs = (saved.pausedAtMs as number | null) ?? null
      s.plannedMinutes = Number(saved.plannedMinutes ?? 25)
      s.cycleIndex = Number(saved.cycleIndex ?? 0)
      s.pauseCount = Number(saved.pauseCount ?? 0)
      s.taskSwitched = !!saved.taskSwitched
      s.breakUntilMs = (saved.breakUntilMs as number | null) ?? null
      s.recordId = (saved.recordId as number | null) ?? null
      const st = saved.state as PomodoroSnapshot['state']
      if (st === 'break' || st === 'long-break') {
        // 休息期重启：剩余不足 1 分钟直接结束
        if (s.breakUntilMs && this.now() >= s.breakUntilMs - 60_000) {
          this.toIdle()
          return false
        }
        s.state = st
        this.persist()
        this.emit()
        return true
      }
      if (st === 'focusing' || st === 'paused') {
        // 先恢复 state（elapsedMs 依赖它），再判断超时
        s.state = st === 'paused' && s.pausedAtMs ? 'paused' : 'focusing'
        if (s.mode !== 'stopwatch' && this.elapsedMs() >= this.totalMs()) {
          if (s.recordId) {
            this.store.updateRecord(s.recordId, {
              status: 'completed',
              endedAt: new Date(this.now()).toISOString(),
              actualSeconds: Math.floor(this.totalMs() / 1000)
            })
          }
          if (s.taskId && s.mode === 'pomodoro') this.store.incTaskActualPomodoros(s.taskId)
          s.recordId = null // 已妥善标记完成，防止 toIdle 兜底覆盖为 abandoned
          this.toIdle()
          return false
        }
        if (s.state === 'focusing') {
          // 已计时长结转入 accumulated，从当下重新走表（保持 elapsed 连续）
          s.accumulatedMs = this.elapsedMs()
          s.startedAtMs = this.now()
        }
        this.persist()
        this.emit()
        return true
      }
      return false
    } catch {
      return false
    }
  }
}
