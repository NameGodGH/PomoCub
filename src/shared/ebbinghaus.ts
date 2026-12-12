/**
 * 小熊蕃茄 —— 艾宾浩斯复习排期(纯函数)
 *
 * 任务完成 → 自动按遗忘曲线(次日/2天/4天/7天/15天)排复习队列;
 * 每完成一次复习推进到下一阶段,走完 5 阶段即「毕业」。
 * 所有日期均为本地 YYYY-MM-DD dayKey,纯日期算术走 UTC 防时区跳变。
 */

/** 复习间隔(天):第 N 阶段完成后,间隔 REVIEW_STAGE_DAYS[N] 天进入第 N+1 阶段 */
export const REVIEW_STAGE_DAYS = [1, 2, 4, 7, 15] as const

/** 阶段总数(走完即毕业) */
export const MAX_REVIEW_STAGE = REVIEW_STAGE_DAYS.length

export interface ReviewPlan {
  /** 1..MAX_REVIEW_STAGE */
  stage: number
  dueDayKey: string
}

/** dayKey 加 n 天(UTC 构造,无 DST 干扰) */
export function addDays(dayKey: string, n: number): string {
  const parts = dayKey.split('-').map(Number)
  const y = parts[0]
  const m = parts[1]
  const d = parts[2]
  if (!y || !m || !d) return dayKey
  const t = new Date(Date.UTC(y, m - 1, d + n))
  return t.toISOString().slice(0, 10)
}

/** 任务在某天完成 → 第 1 阶段复习计划(次日开始) */
export function firstReview(completedDayKey: string): ReviewPlan {
  return { stage: 1, dueDayKey: addDays(completedDayKey, REVIEW_STAGE_DAYS[0]) }
}

/** 完成第 stage 阶段复习 → 下一阶段计划;stage 已到顶返回 null(毕业) */
export function nextReview(stage: number, fromDayKey: string): ReviewPlan | null {
  const s = Math.floor(stage)
  if (!(s >= 1 && s < MAX_REVIEW_STAGE)) return null
  return { stage: s + 1, dueDayKey: addDays(fromDayKey, REVIEW_STAGE_DAYS[s]) }
}

/** 是否到期(含过期未复习的补露) */
export function isDue(dueDayKey: string, todayKey: string): boolean {
  return dueDayKey <= todayKey
}
