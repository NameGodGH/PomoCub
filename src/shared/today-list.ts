/**
 * 小熊番茄 —— 「今日待办」口径（纯函数，渲染层与主进程共用一份规则）
 *
 * 为什么要抽出来：主进程 `tasksRepo.listToday` 用 SQL 定口径，任务页的「今日」筛选
 * 曾经只判 `isToday` 这个持久标志，于是两个页面看到的东西不一样：
 *  - 顺延到明天/下周的任务（today_date > 今天）仍被列在「今日」里；
 *  - 每日重复任务的历史完成实例（today_date 是以前某天）也会在「今日」里越堆越多。
 * 这里复刻 SQL 的口径，让两边永远一致。
 */

/** 判定所需的最小字段（Task 结构足够，测试里可以只造这两个字段） */
export interface TodayListTask {
  status: string
  todayDate: string | null
  /** 是否被用户放进「今日待办」（SQL 里的 `is_today = 1` 前置条件） */
  isToday: boolean
}

/**
 * 任务是否属于 dayKey 这一天的「今日待办」。
 * - 未完成（active）：无日期或日期不晚于今天 —— 过期未完成的自动顺延进来，未来日期的不算
 * - 已完成（done）：只算今天完成的（无日期的历史数据算进来，与 SQL 的 `today_date IS NULL` 分支一致）
 */
export function inTodayList(t: TodayListTask, dayKey: string): boolean {
  if (!t.isToday) return false
  if (t.status !== 'active' && t.status !== 'done') return false
  const d = t.todayDate
  if (d === null || d === undefined || d === '') return true
  if (t.status === 'active') return d <= dayKey
  return d === dayKey
}
