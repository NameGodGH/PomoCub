/**
 * 小熊蕃茄 —— 休息提醒（久坐防护）纯逻辑
 *
 * 三类提醒：护眼（20-20-20 法则）、喝水、站立。
 * 调度器每分钟调用 dueReminders()，返回此刻该触发的提醒种类。
 * 番茄休息期（break/long-break）由调用方跳过——本身就在休息，不再打扰。
 */

export type RestKind = 'eye' | 'water' | 'stand'

/** 全部提醒种类的固定顺序（eye → water → stand） */
export const REST_KINDS: RestKind[] = ['eye', 'water', 'stand']

/** 主进程 → 渲染层的提醒广播载荷 */
export interface RestRemindPayload {
  kind: RestKind
  label: string
  message: string
}

export interface RestReminderConfig {
  enabled: boolean
  eyeEnabled: boolean
  /** 护眼提醒间隔（分钟），20-20-20 默认 20 */
  eyeIntervalMin: number
  waterEnabled: boolean
  waterIntervalMin: number
  standEnabled: boolean
  standIntervalMin: number
}

export const DEFAULT_REST_REMINDER: RestReminderConfig = {
  enabled: false,
  eyeEnabled: true,
  eyeIntervalMin: 20,
  waterEnabled: true,
  waterIntervalMin: 45,
  standEnabled: false,
  standIntervalMin: 60
}

/** 每类提醒的间隔（分钟）；未启用的种类返回 null */
export function intervalOf(cfg: RestReminderConfig, kind: RestKind): number | null {
  if (!cfg.enabled) return null
  if (kind === 'eye' && cfg.eyeEnabled) return Math.max(5, cfg.eyeIntervalMin)
  if (kind === 'water' && cfg.waterEnabled) return Math.max(10, cfg.waterIntervalMin)
  if (kind === 'stand' && cfg.standEnabled) return Math.max(15, cfg.standIntervalMin)
  return null
}

/**
 * 计算此刻到期的提醒。
 * @param lastFireAtMs 每类上次触发时间戳（毫秒），从未触发过用 undefined
 * @returns 到期种类列表（按 eye → water → stand 顺序）
 */
export function dueReminders(
  cfg: RestReminderConfig,
  lastFireAtMs: Partial<Record<RestKind, number>>,
  nowMs: number
): RestKind[] {
  const due: RestKind[] = []
  for (const kind of REST_KINDS) {
    const intervalMin = intervalOf(cfg, kind)
    if (intervalMin === null) continue
    const last = lastFireAtMs[kind]
    if (last === undefined || nowMs - last >= intervalMin * 60_000) due.push(kind)
  }
  return due
}

/** 提醒文案（小熊口吻，护眼附 20-20-20 解释） */
export function reminderMessage(kind: RestKind): string {
  switch (kind) {
    case 'eye':
      return '学了挺久啦，看看窗外 6 米外的东西 20 秒，让眼睛歇一歇 👀'
    case 'water':
      return '喝口水再战！大脑缺水会变笨哦 💧'
    case 'stand':
      return '站起来伸个懒腰，活动一下，腰和脑子都会感谢你 🧍'
  }
}

/** 提醒的短标签（UI 用） */
export function reminderLabel(kind: RestKind): string {
  switch (kind) {
    case 'eye':
      return '护眼'
    case 'water':
      return '喝水'
    case 'stand':
      return '站立'
  }
}
