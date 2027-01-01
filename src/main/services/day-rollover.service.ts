/**
 * 小熊番茄 —— 跨天滚动服务（主进程）
 *
 * 应用常被整夜挂着（学生写作业/挂机），本地日期一变，「今日」相关的所有数据都要换天：
 * 今日待办、今日概览、统计页「今天」高亮、托盘与悬浮窗的「今日番茄数」。
 * 主进程每秒 check 一次（挂在既有的 1s tick 上，不额外起定时器）：
 * dayKey 变化 → 回调一次，由装配层广播 day-changed 并重推快照。
 * 时钟可注入，便于测试；日期用 shared/types 的 localDayKey（本地时区，不用 UTC）。
 */
import { localDayKey } from '../../shared/types'

export interface DayRolloverDeps {
  /** 当前时间（默认 new Date()） */
  now?: () => Date
  /** 跨天回调：新的一天（YYYY-MM-DD） */
  onChange: (dayKey: string) => void
  /** 基准日（默认取 now 的本地日）：用于测试或从持久状态恢复 */
  initialDayKey?: string
}

export class DayRolloverService {
  private dayKey: string
  private readonly now: () => Date

  constructor(private readonly deps: DayRolloverDeps) {
    this.now = deps.now ?? (() => new Date())
    this.dayKey = deps.initialDayKey ?? localDayKey(this.now())
  }

  /** 当前观察到的本地日 */
  get currentDayKey(): string {
    return this.dayKey
  }

  /**
   * 一次检查：本地日变了就更新基准并回调，返回新 dayKey；没变返回 null。
   * 时钟回拨（dayKey 变小）同样算跨天——宁可多刷新一次，也不要停在错的「今天」。
   */
  check(): string | null {
    const k = localDayKey(this.now())
    if (k === this.dayKey) return null
    this.dayKey = k
    this.deps.onChange(k)
    return k
  }
}
