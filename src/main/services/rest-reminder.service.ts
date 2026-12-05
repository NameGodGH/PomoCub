/**
 * 小熊蕃茄 —— 休息提醒服务（主进程）
 *
 * 每 60 秒 tick 一次：按 RestReminderConfig 检查护眼/喝水/站立是否到期，
 * 到期则向渲染层广播 rest-remind（小熊气泡提醒）。休息段（break）不提醒。
 * 纯调度，无存储：lastFireAt 存内存，重启后视为全部到期（下次 tick 立即提醒一次，
 * 配置里各项有最小间隔下限，不会轰炸）。
 */
import type { RestKind, RestReminderConfig, RestRemindPayload } from '../../shared/rest-reminder'
import { dueReminders, reminderLabel, reminderMessage } from '../../shared/rest-reminder'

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

  constructor(private readonly deps: RestReminderDeps) {}

  /** 诊断/测试：调度器是否在运行 */
  get isRunning(): boolean {
    return this.timer !== null
  }

  start(): void {
    if (this.timer) return
    this.timer = setInterval(() => this.tick(), 60_000)
    // 60 秒后首个 tick 由 setInterval 自带；立即 tick 一次会让启动时立刻弹提醒，改为等下一分钟
    this.timer.unref?.()
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
  }

  /** 设置变更时调用：总开关开→启动，关→停止 */
  apply(cfg: RestReminderConfig): void {
    if (cfg.enabled) this.start()
    else this.stop()
  }

  /** 一次调度：返回本次触发的种类（测试钩子）。nowMs 可注入 */
  tick(nowMs = Date.now()): RestKind[] {
    const cfg = this.deps.getConfig()
    if (!cfg.enabled || this.deps.isResting()) return []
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
