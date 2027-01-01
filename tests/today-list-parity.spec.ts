/**
 * 「今日待办」口径一致性测试：主进程 SQL（tasksRepo.listToday）与渲染层纯函数（inTodayList）
 * 必须对同一批任务给出同一结果 —— 两份实现一旦漂移，就会重现「今日页与任务页『今日』对不上」的老问题。
 */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { closeDatabase, openDatabase, run } from '../src/main/db'
import type { DB } from '../src/main/db'
import { tasksRepo } from '../src/main/db/repos'
import { inTodayList } from '../src/shared/today-list'

const TODAY = '2026-12-30'
const YESTERDAY = '2026-12-29'
const TOMORROW = '2026-12-31'

interface SeedCase {
  name: string
  isToday: boolean
  status: 'active' | 'done'
  todayDate: string | null
}

let dir = ''
let db: DB

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'pomocub-parity-'))
  db = openDatabase(dir)
})

afterEach(() => {
  closeDatabase()
  rmSync(dir, { recursive: true, force: true })
})

/** 直接改库造数据：仓储会对 is_today / today_date 做联动（isToday=false 时清空日期），
 *  但真实库里存在 `is_today=0` 且带日期的行，需要原样复现才能证明两边口径一致 */
function seed(c: SeedCase): void {
  const t = tasksRepo.create(db, { title: c.name, isToday: c.isToday })
  run(
    db,
    'UPDATE tasks SET status=?, is_today=?, today_date=?, completed_at=? WHERE id=?',
    c.status,
    c.isToday ? 1 : 0,
    c.todayDate,
    c.status === 'done' ? '2026-12-30T02:00:00.000Z' : null,
    t.id
  )
}

const DAYS: Array<string | null> = [null, YESTERDAY, TODAY, TOMORROW]

function seedAll(): SeedCase[] {
  const cases: SeedCase[] = []
  for (const isToday of [true, false]) {
    for (const status of ['active', 'done'] as const) {
      for (const todayDate of DAYS) {
        const c: SeedCase = {
          name: (isToday ? '今日' : '非今日') + '-' + status + '-' + (todayDate ?? 'null'),
          isToday,
          status,
          todayDate
        }
        cases.push(c)
        seed(c)
      }
    }
  }
  return cases
}

describe('今日待办口径：SQL listToday ⇔ shared inTodayList', () => {
  it('16 种（是否今日 × 状态 × 日期）组合下两边结果完全相同', () => {
    seedAll()

    const sql = tasksRepo.listToday(db, TODAY).map((t) => t.title).sort()
    const shared = tasksRepo
      .listAll(db)
      .filter((t) => inTodayList(t, TODAY))
      .map((t) => t.title)
      .sort()

    expect(shared).toEqual(sql)
    // 没放进「今日待办」的一律不进（旧纯函数漏判 is_today 的回归防线）
    expect(sql.filter((title) => title.startsWith('非今日'))).toEqual([])
  })

  it('未完成：过期自动顺延、未来日期不算；已完成：只看当天', () => {
    seedAll()
    const sql = tasksRepo.listToday(db, TODAY).map((t) => t.title)

    expect(sql).toContain('今日-active-null')
    expect(sql).toContain('今日-active-' + YESTERDAY)
    expect(sql).toContain('今日-active-' + TODAY)
    expect(sql).not.toContain('今日-active-' + TOMORROW)
    expect(sql).toContain('今日-done-' + TODAY)
    expect(sql).not.toContain('今日-done-' + YESTERDAY)
  })

  it('换到第二天后，顺延任务与新一天的任务一起进入今日（两边同步）', () => {
    seedAll()

    const sql = tasksRepo.listToday(db, TOMORROW).map((t) => t.title).sort()
    const shared = tasksRepo
      .listAll(db)
      .filter((t) => inTodayList(t, TOMORROW))
      .map((t) => t.title)
      .sort()

    expect(shared).toEqual(sql)
    expect(sql).toContain('今日-active-' + TODAY)
    expect(sql).toContain('今日-active-' + TOMORROW)
    // 昨天的完成实例不再算今日
    expect(sql).not.toContain('今日-done-' + TODAY)
  })
})
