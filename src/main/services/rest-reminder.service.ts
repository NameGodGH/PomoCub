/**
 * 小熊番茄 —— 休息提醒服务（主进程）
 *
 * 每 60 秒 tick 一次：按 RestReminderConfig 检查护眼/喝水/站立是否到期，
 * 到期则向渲染层广播 rest-remind（小熊气泡提醒）。休息段（break）不提醒。
 * 纯调度，无存储：lastFireAt 存内存。启动/启用时把全部启用种类的计时起点设为当下，
 * 首个提醒等满一个完整间隔才出现（避免启用瞬间或重启后三类提醒同时弹出）。
 */
import type { RestKind, RestReminderConfig, RestRemindPayload } from '../../shared/rest-reminder'
import { dueReminders, intervalOf, reminderLabel, reminderMessage, REST_KINDS } from '../../shared/rest-reminder'

export interface RestReminderDeps {
  getConfig: () => RestReminderConfig
  /** 当前是否处于休息段（休息中不再提醒休息） */
  isResting: () => boolean
  /** 向所有窗口广播 */
  broadcast: (payload: RestRemindPayload) => void
}

export class RestReminderService {
  private lastFireAt: Partial<Record<RestKind, number>> = {}
  private timer: ReturnType<typeof setInterval> | null = null
  /** 上次 tick 时间：检测休眠/挂起导致的大跳（跳过补偿轰炸） */
  private lastTickAt: number | null = null

  constructor(private readonly deps: RestReminderDeps) {}

  /** 诊断/测试：调度器是否在运行 */
  get isRunning(): boolean {
    return this.timer !== null
  }

  start(): void {
    if (this.timer) return
    this.timer = setInterval(() => this.tick(), 60_000)
    this.timer.unref?.()
    // 计时起点=此刻：刚启用/刚启动程序时不立刻轰炸三类提醒，首条提醒等满一个完整间隔
    const cfg = this.deps.getConfig()
    const now = Date.now()
    this.lastTickAt = now
    for (const kind of REST_KINDS) {
      if (intervalOf(cfg, kind) !== null) this.lastFireAt[kind] = now
    }
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
    this.lastTickAt = null
  }

  /** 设置变更时调用：总开关开→启动，关→停止 */
  apply(cfg: RestReminderConfig): void {
    if (cfg.enabled) this.start()
    else this.stop()
  }

  /** 休眠恢复判定阈值：距上次 tick 超过 10 分钟视为睡了一觉 */
  static readonly SLEEP_JUMP_MS = 10 * 60_000

  /** 一次调度：返回本次触发的种类（测试钩子）。nowMs 可注入 */
  tick(nowMs = Date.now()): RestKind[] {
    const cfg = this.deps.getConfig()
    if (!cfg.enabled || this.deps.isResting()) {
      if (cfg.enabled) this.lastTickAt = nowMs
      return []
    }
    // 休眠/挂起恢复：时间大跳不做补偿轰炸，全部按刚醒来重置计时
    if (this.lastTickAt !== null && nowMs - this.lastTickAt > RestReminderService.SLEEP_JUMP_MS) {
      for (const kind of REST_KINDS) {
        if (intervalOf(cfg, kind) !== null) this.lastFireAt[kind] = nowMs
      }
      this.lastTickAt = nowMs
      return []
    }
    this.lastTickAt = nowMs
    const due = dueReminders(cfg, this.lastFireAt, nowMs)
    for (const kind of due) {
      this.lastFireAt[kind] = nowMs
      this.deps.broadcast({ kind, label: reminderLabel(kind), message: reminderMessage(kind) })
    }
    return due
  }

  /** 测试/诊断：当前触发时间表 */
  lastFire(): Partial<Record<RestKind, number>> {
    return { ...this.lastFireAt }
  }
}
