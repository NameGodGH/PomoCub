import { inSleepWindow, parseHHmm, SNOOZE_LIMIT } from '../../shared/sleep'

export interface SleepGuardDeps {
  getSettings: () => { sleepGuard: { enabled: boolean; start: string; end: string } }
  showSleepShield: () => void
  hideShield: () => void
  /** 可注入时钟（毫秒）；默认 Date.now */
  now?: () => number
  /** 可注入日志（避免测试链路拉进 electron） */
  log?: { info: (msg: string) => void }
}

/**
 * 就寝锁：区间内弹全屏轻遮挡，可贪睡（有上限）或说晚安（当天不再打扰）。
 * 每分钟 tick 一次，由外部驱动。
 */
export class SleepGuardService {
  private fns: SleepGuardDeps
  private shown = false
  private snoozeUntilMs = 0
  private snoozeCount = 0
  private dismissedDayKey = ''

  constructor(deps: SleepGuardDeps) {
    this.fns = deps
  }

  private now(): number {
    return (this.fns.now ?? Date.now)()
  }

  /** 当前是否正在展示就寝遮挡 */
  get isShowing(): boolean {
    return this.shown
  }

  /** 已贪睡次数（遮挡层渲染按钮用） */
  get usedSnoozes(): number {
    return this.snoozeCount
  }

  /** 外部每分钟调用 */
  tick(nowMin: number, dayKey: string): void {
    const cfg = this.fns.getSettings().sleepGuard
    const s = parseHHmm(cfg.start)
    const e = parseHHmm(cfg.end)
    const valid = s !== null && e !== null
    const active = cfg.enabled && valid && inSleepWindow(nowMin, s as number, e as number)

    if (dayKey !== this.dismissedDayKey && this.dismissedDayKey !== '') {
      // 跨天：重置贪睡与「今天说过了」
      this.dismissedDayKey = ''
      this.snoozeCount = 0
    }

    if (!active) {
      if (this.shown) {
        this.shown = false
        this.fns.hideShield()
      }
      return
    }
    if (this.dismissedDayKey === dayKey) return
    if (this.now() < this.snoozeUntilMs) return
    if (this.shown) return

    this.shown = true
    this.fns.showSleepShield()
    this.fns.log?.info('[sleep-guard] 熄灯提醒展示')
  }

  /** 「再学一会儿」：隐藏并限时贪睡 */
  snooze(minutes: number, dayKey: string): void {
    if (!this.shown) return
    this.shown = false
    this.snoozeCount += 1
    if (this.snoozeCount >= SNOOZE_LIMIT) {
      // 次数用完：视为当天放弃抵抗，不再打扰（小熊不闹人）
      this.dismissedDayKey = dayKey
    }
    this.snoozeUntilMs = this.now() + minutes * 60_000
    this.fns.hideShield()
    this.fns.log?.info(`[sleep-guard] 贪睡 ${minutes} 分钟（第 ${this.snoozeCount} 次）`)
  }

  /** 「睡了」：今天不再打扰 */
  dismissToday(dayKey: string): void {
    this.shown = false
    this.dismissedDayKey = dayKey
    this.snoozeUntilMs = 0
    this.fns.hideShield()
    this.fns.log?.info('[sleep-guard] 晚安，今天不再打扰')
  }
}
