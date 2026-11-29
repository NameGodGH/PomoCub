import type { SleepGuardConfig } from './types'
export type { SleepGuardConfig }

/**
 * 就寝锁（定时锁机的温和实现）
 * 到点后全屏轻遮挡提醒「该睡觉了」，可以贪睡几次，也可以直接说晚安。
 * 小熊是学伴不是监工：不锁系统，只搭一个提醒的台子。
 */


/** 「HH:mm」→ 当天分钟数；非法输入返回 null */
export function parseHHmm(s: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s.trim())
  if (!m) return null
  const h = Number(m[1])
  const mi = Number(m[2])
  if (h > 23 || mi > 59) return null
  return h * 60 + mi
}

/**
 * 判断 nowMin 是否落在 [startMin, endMin) 区间内。
 * start <= end：同日内区间（如 13:00~15:00）
 * start >  end：跨午夜区间（如 22:30~06:30）→ now >= start || now < end
 */
export function inSleepWindow(nowMin: number, startMin: number, endMin: number): boolean {
  if (startMin === endMin) return false
  if (startMin < endMin) return nowMin >= startMin && nowMin < endMin
  return nowMin >= startMin || nowMin < endMin
}

/** 每晚最多贪睡次数，超过后「再学一会儿」按钮消失 */
export const SNOOZE_LIMIT = 3
/** 默认每次贪睡分钟数 */
export const SNOOZE_MINUTES = 10

/** 当前分钟数（本地时间 0..1439） */
export function nowMinutes(d = new Date()): number {
  return d.getHours() * 60 + d.getMinutes()
}
