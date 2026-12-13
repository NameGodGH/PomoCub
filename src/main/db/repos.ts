/**
 * 小熊番茄 —— 数据仓库（SQL 封装：科目 / 任务 / 番茄 / 分心 / 速记 / 设置 / 活动状态）
 */
import type { DB } from './index'
import { run, all, get } from './index'
import {
  localDayKey,
  defaultSettings,
  BROWSER_PROCESSES,
  BUILTIN_BLACKLIST,
  BUILTIN_WHITELIST,
  NEUTRAL_PROCESSES,
  SUBJECT_WHITELIST_MAP,
  nextGaokaoDate,
  type ReviewRecord
} from '../../shared/types'
import { firstReview, nextReview } from '../../shared/ebbinghaus'
import type {
  AppSettings,
  Discipline,
  DistractionKind,
  DistractionRecord,
  GuardMode,
  HeatmapStats,
  HourStat,
  DistractionSource,
  PomodoroRecord,
  QuickNoteRecord,
  RepeatRule,
  Subject,
  Task,
  TaskIntercept,
  TimerMode,
  WebVisitRecord,
} from '../../shared/types'

const now = () => new Date().toISOString()

/* ===================== 科目 ===================== */

export const subjectsRepo = {
  list(db: DB): Subject[] {
    return all<Subject & Record<string, unknown>>(db, 'SELECT id, name, color, sort FROM subjects ORDER BY sort, id')
  },
  create(db: DB, name: string, color: string, sort: number): Subject {
    const r = run(db, 'INSERT INTO subjects (name, color, sort) VALUES (?, ?, ?)', name, color, sort)
    return { id: r.lastInsertRowid, name, color, sort }
  },
  rename(db: DB, id: number, name: string, color?: string): void {
    if (color !== undefined) run(db, 'UPDATE subjects SET name = ?, color = ? WHERE id = ?', name, color, id)
    else run(db, 'UPDATE subjects SET name = ? WHERE id = ?', name, id)
  },
  remove(db: DB, id: number): void {
    run(db, 'UPDATE tasks SET subject_id = NULL WHERE subject_id = ?', id)
    run(db, 'DELETE FROM subjects WHERE id = ?', id)
  }
}

/* ===================== 任务 ===================== */

interface TaskRow {
  id: number
  subject_id: number | null
  title: string
  note: string
  priority: string
  due_date: string | null
  estimate_pomodoros: number
  estimate_minutes: number | null
  actual_pomodoros: number
  status: string
  intercept: string
  repeat_rule: string
  is_today: number
  today_date: string | null
  sort: number
  created_at: string
  completed_at: string | null
}

function rowToTask(r: TaskRow): Task {
  return {
    id: r.id,
    subjectId: r.subject_id,
    title: r.title,
    note: r.note,
    priority: (r.priority as Task['priority']) ?? 'mid',
    dueDate: r.due_date,
    estimatePomodoros: r.estimate_pomodoros,
    estimateMinutes: r.estimate_minutes ?? null,
    actualPomodoros: r.actual_pomodoros,
    status: r.status as Task['status'],
    intercept: (r.intercept as TaskIntercept) ?? 'follow',
    repeatRule: (r.repeat_rule as RepeatRule) ?? 'none',
    isToday: !!r.is_today,
    todayDate: r.today_date,
    sort: r.sort,
    createdAt: r.created_at,
    completedAt: r.completed_at
  }
}

export const tasksRepo = {
  listAll(db: DB): Task[] {
    return all<TaskRow>(db, 'SELECT * FROM tasks ORDER BY status, sort DESC, id DESC').map(rowToTask)
  },

  /** 今日待办：未完成含顺延（过期未完成自动仍属于今天）；已完成只显示今天完成的，
   *  否则每日重复任务的历史完成实例会在今日列表/任务统计里无限堆积 */
  listToday(db: DB, day = localDayKey()): Task[] {
    return all<TaskRow>(
      db,
      `SELECT * FROM tasks WHERE is_today = 1
       AND ((status = 'active' AND (today_date IS NULL OR today_date <= ?))
         OR (status = 'done' AND (today_date IS NULL OR today_date = ?)))
       ORDER BY status, priority = 'high' DESC, sort DESC, id DESC`,
      day, day
    ).map(rowToTask)
  },

  byId(db: DB, id: number): Task | undefined {
    const r = get<TaskRow>(db, 'SELECT * FROM tasks WHERE id = ?', id)
    return r ? rowToTask(r) : undefined
  },

  create(
    db: DB,
    input: Partial<Task> & { title: string }
  ): Task {
    const r = run(
      db,
      `INSERT INTO tasks
        (subject_id, title, note, priority, due_date, estimate_pomodoros, estimate_minutes, actual_pomodoros,
         status, intercept, repeat_rule, is_today, today_date, sort, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, 'active', ?, ?, ?, ?, ?, ?)`,
      input.subjectId ?? null,
      input.title,
      input.note ?? '',
      input.priority ?? 'mid',
      input.dueDate ?? null,
      input.estimatePomodoros ?? 1,
      input.estimateMinutes ?? null,
      input.intercept ?? 'follow',
      input.repeatRule ?? 'none',
      input.isToday === false ? 0 : 1,
      input.isToday === false ? null : (input.todayDate ?? localDayKey()),
      input.sort ?? Date.now() % 1_000_000,
      now()
    )
    return this.byId(db, r.lastInsertRowid)!
  },

  update(db: DB, id: number, patch: Partial<Task>): void {
    const t = this.byId(db, id)
    if (!t) return
    const merged = { ...t, ...patch }
    run(
      db,
      `UPDATE tasks SET subject_id=?, title=?, note=?, priority=?, due_date=?, estimate_pomodoros=?,
       estimate_minutes=?, actual_pomodoros=?, status=?, intercept=?, repeat_rule=?, is_today=?, today_date=?, sort=?,
       completed_at=? WHERE id=?`,
      merged.subjectId,
      merged.title,
      merged.note,
      merged.priority,
      merged.dueDate,
      merged.estimatePomodoros,
      merged.estimateMinutes ?? null,
      merged.actualPomodoros,
      merged.status,
      merged.intercept,
      merged.repeatRule,
      merged.isToday ? 1 : 0,
      merged.todayDate,
      merged.sort,
      merged.status === 'done' ? (t.completedAt ?? now()) : null,
      id
    )
  },

  /** 完成任务；重复任务自动生成下一次并留在今日 */
  complete(db: DB, id: number): Task | undefined {
    const t = this.byId(db, id)
    if (!t) return undefined
    if (t.status === 'done') return t // 幂等:重复完成不生成新实例、不改变状态
    if (t.repeatRule === 'none') {
      this.update(db, id, { status: 'done' })
      return this.byId(db, id)
    }
    // 重复任务：当前实例完成，生成新实例
    this.update(db, id, { status: 'done' })
    const next = this.create(db, {
      ...t,
      id: undefined as unknown as number,
      status: 'active',
      actualPomodoros: 0,
      completedAt: null,
      isToday: true,
      todayDate: nextRepeatDate(t.repeatRule)
    })
    return next
  },

  reopen(db: DB, id: number): void {
    run(db, "UPDATE tasks SET status='active', completed_at=NULL WHERE id=?", id)
  },

  remove(db: DB, id: number): void {
    run(db, 'DELETE FROM tasks WHERE id = ?', id)
  },

  /** 今日未完成一键顺延到明天 */
  postponeToday(db: DB, tomorrow = localDayKey(addDays(new Date(), 1))): void {
    run(
      db,
      `UPDATE tasks SET today_date = ? WHERE is_today = 1 AND status = 'active'
       AND (today_date IS NULL OR today_date <= ?)`,
      tomorrow,
      localDayKey()
    )
  },

  addToToday(db: DB, id: number): void {
    run(db, 'UPDATE tasks SET is_today = 1, today_date = ? WHERE id = ?', localDayKey(), id)
  }
}

function addDays(d: Date, n: number): Date {
  const c = new Date(d)
  c.setDate(c.getDate() + n)
  return c
}

function nextRepeatDate(rule: RepeatRule): string {
  const d = new Date()
  if (rule === 'daily') return localDayKey(addDays(d, 1))
  if (rule === 'weekly') return localDayKey(addDays(d, 7))
  if (rule === 'weekday') {
    let n = d.getDay()
    let add = 1
    while (true) {
      const cand = addDays(d, add)
      const day = cand.getDay()
      if (day >= 1 && day <= 5) return localDayKey(cand)
      add++
      if (add > 7 + n) return localDayKey(addDays(d, 1))
    }
  }
  return localDayKey(addDays(d, 1))
}

/* ===================== 番茄记录 ===================== */

interface PomoRow {
  id: number
  task_id: number | null
  subject_id: number | null
  mode: string
  discipline: string
  guard_mode: string
  day_key: string
  started_at: string
  ended_at: string | null
  planned_minutes: number
  actual_seconds: number
  status: string
  pause_count: number
  abandon_reason: string | null
  task_switched: number
  is_manual: number
}

function rowToPomo(r: PomoRow): PomodoroRecord {
  return {
    id: r.id,
    taskId: r.task_id,
    subjectId: r.subject_id,
    mode: r.mode as TimerMode,
    discipline: r.discipline as Discipline,
    guardMode: r.guard_mode as GuardMode,
    dayKey: r.day_key,
    startedAt: r.started_at,
    endedAt: r.ended_at,
    plannedMinutes: r.planned_minutes,
    actualSeconds: r.actual_seconds,
    status: r.status as PomodoroRecord['status'],
    pauseCount: r.pause_count,
    abandonReason: r.abandon_reason,
    taskSwitched: !!r.task_switched,
    isManual: !!r.is_manual
  }
}

/** 取时间区间内最近一条已结束的番茄（模拟考考纪用） */
export function latestFinishedBetween(db: DB, fromIso: string, toIso: string) {
  return get<PomoRow>(
    db,
    "SELECT * FROM pomodoros WHERE started_at >= ? AND started_at <= ? AND status != 'running' ORDER BY id DESC LIMIT 1",
    fromIso,
    toIso
  )
}

export const pomodorosRepo = {
  insert(db: DB, p: Omit<PomodoroRecord, 'id'>): number {
    const r = run(
      db,
      `INSERT INTO pomodoros
        (task_id, subject_id, mode, discipline, guard_mode, day_key, started_at, ended_at,
         planned_minutes, actual_seconds, status, pause_count, abandon_reason, task_switched, is_manual)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      p.taskId,
      p.subjectId,
      p.mode,
      p.discipline,
      p.guardMode,
      p.dayKey,
      p.startedAt,
      p.endedAt,
      p.plannedMinutes,
      p.actualSeconds,
      p.status,
      p.pauseCount,
      p.abandonReason,
      p.taskSwitched,
      p.isManual
    )
    return r.lastInsertRowid
  },

  update(db: DB, id: number, patch: Partial<PomodoroRecord>): void {
    const cur = get<PomoRow>(db, 'SELECT * FROM pomodoros WHERE id = ?', id)
    if (!cur) return
    const m = { ...rowToPomo(cur), ...patch }
    run(
      db,
      `UPDATE pomodoros SET task_id=?, subject_id=?, mode=?, discipline=?, guard_mode=?,
       ended_at=?, actual_seconds=?, status=?, pause_count=?, abandon_reason=?, task_switched=?, is_manual=?
       WHERE id=?`,
      m.taskId, m.subjectId, m.mode, m.discipline, m.guardMode,
      m.endedAt, m.actualSeconds, m.status, m.pauseCount, m.abandonReason, m.taskSwitched, m.isManual,
      id
    )
  },

  byId(db: DB, id: number): PomodoroRecord | undefined {
    const r = get<PomoRow>(db, 'SELECT * FROM pomodoros WHERE id = ?', id)
    return r ? rowToPomo(r) : undefined
  },

  /** 进行中的记录（崩溃恢复用） */
  findRunning(db: DB): PomodoroRecord | undefined {
    const r = get<PomoRow>(db, "SELECT * FROM pomodoros WHERE status = 'running' ORDER BY id DESC LIMIT 1")
    return r ? rowToPomo(r) : undefined
  },

  listByDay(db: DB, dayKey: string): PomodoroRecord[] {
    return all<PomoRow>(db, 'SELECT * FROM pomodoros WHERE day_key = ? ORDER BY started_at', dayKey).map(rowToPomo)
  },

  listRange(db: DB, fromDay: string, toDay: string): PomodoroRecord[] {
    return all<PomoRow>(
      db,
      'SELECT * FROM pomodoros WHERE day_key BETWEEN ? AND ? ORDER BY day_key, started_at',
      fromDay,
      toDay
    ).map(rowToPomo)
  },

  listRecent(db: DB, limit = 50): PomodoroRecord[] {
    return all<PomoRow>(db, 'SELECT * FROM pomodoros ORDER BY id DESC LIMIT ?', limit).map(rowToPomo)
  },

  /** 个人纪录 */
  records(db: DB): { longestFocusSec: number; maxPomodorosInDay: number; bestSubject?: string } {
    const longest = get<{ s: number }>(db, "SELECT MAX(actual_seconds) s FROM pomodoros WHERE status='completed'")
    const maxDay = get<{ c: number }>(
      db,
      "SELECT COUNT(*) c FROM pomodoros WHERE status='completed' GROUP BY day_key ORDER BY c DESC LIMIT 1"
    )
    return {
      longestFocusSec: Number(longest?.s ?? 0),
      maxPomodorosInDay: Number(maxDay?.c ?? 0)
    }
  },

  /** 补记 */
  addManual(db: DB, taskId: number | null, subjectId: number | null, minutes: number, startedAt: Date): number {
    return this.insert(db, {
      taskId,
      subjectId,
      mode: 'pomodoro',
      discipline: 'lenient',
      guardMode: 'gentle',
      dayKey: localDayKey(startedAt),
      startedAt: startedAt.toISOString(),
      endedAt: new Date(startedAt.getTime() + minutes * 60000).toISOString(),
      plannedMinutes: minutes,
      actualSeconds: minutes * 60,
      status: 'completed',
      pauseCount: 0,
      abandonReason: null,
      taskSwitched: false,
      isManual: true
    })
  }
}

/* ===================== 分心记录 ===================== */

interface DistRow {
  id: number
  pomodoro_id: number | null
  process_name: string
  window_title: string
  day_key: string
  started_at: string
  ended_at: string | null
  duration_sec: number
  kind: string
  is_false_positive: number
}

function rowToDist(r: DistRow): DistractionRecord {
  return {
    id: r.id,
    pomodoroId: r.pomodoro_id,
    processName: r.process_name,
    windowTitle: r.window_title,
    dayKey: r.day_key,
    startedAt: r.started_at,
    endedAt: r.ended_at,
    durationSec: r.duration_sec,
    kind: r.kind as DistractionKind,
    isFalsePositive: !!r.is_false_positive
  }
}

/** 取某次番茄期间的全部走神段（含误报，报告层自行剔除） */
export function listByPomodoro(db: DB, pomodoroId: number) {
  return all<DistRow>(db, 'SELECT * FROM distractions WHERE pomodoro_id = ? ORDER BY id', pomodoroId)
}

export const distractionsRepo = {
  insert(db: DB, d: Omit<DistractionRecord, 'id'>): number {
    const r = run(
      db,
      `INSERT INTO distractions
        (pomodoro_id, process_name, window_title, day_key, started_at, ended_at, duration_sec, kind, is_false_positive)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      d.pomodoroId, d.processName, d.windowTitle, d.dayKey, d.startedAt, d.endedAt,
      d.durationSec, d.kind, d.isFalsePositive
    )
    return r.lastInsertRowid
  },

  close(db: DB, id: number, endedAt: string, durationSec: number): void {
    run(db, 'UPDATE distractions SET ended_at = ?, duration_sec = ? WHERE id = ?', endedAt, durationSec, id)
  },

  markFalsePositive(db: DB, id: number, flag: boolean): void {
    run(db, 'UPDATE distractions SET is_false_positive = ? WHERE id = ?', flag ? 1 : 0, id)
  },

  listByPomodoro(db: DB, pomodoroId: number): DistractionRecord[] {
    return all<DistRow>(db, 'SELECT * FROM distractions WHERE pomodoro_id = ? ORDER BY started_at', pomodoroId).map(rowToDist)
  },

  listByDay(db: DB, dayKey: string): DistractionRecord[] {
    return all<DistRow>(db, 'SELECT * FROM distractions WHERE day_key = ? ORDER BY started_at', dayKey).map(rowToDist)
  },

  listAll(db: DB): DistractionRecord[] {
    return all<DistRow>(db, 'SELECT * FROM distractions ORDER BY day_key, started_at').map(rowToDist)
  },

  /** 今日拦截成就：非误报的强行分心次数 */
  interceptedToday(db: DB, dayKey = localDayKey()): number {
    const r = get<{ c: number }>(
      db,
      "SELECT COUNT(*) c FROM distractions WHERE day_key = ? AND kind = 'forced' AND is_false_positive = 0",
      dayKey
    )
    return Number(r?.c ?? 0)
  },

  /** 累计误报次数（按进程）：白名单自动建议 P1 用 */
  falsePositiveByProcess(db: DB): Array<{ processName: string; count: number }> {
    return all<{ process_name: string; count: number }>(
      db,
      'SELECT process_name, COUNT(*) count FROM distractions WHERE is_false_positive = 1 GROUP BY process_name ORDER BY count DESC'
    ).map((r) => ({ processName: r.process_name, count: Number(r.count) }))
  }
}

/* ===================== 时段统计（热力图 / 走神来源） ===================== */

export const statsRepo = {
  /** 24 小时专注热力 + 走神来源 Top5。全部历史、本地时区分桶、走神剔除误报。 */
  heatmap(db: DB): HeatmapStats {
    const byHour: HourStat[] = Array.from({ length: 24 }, (_, hour) => ({
      hour,
      done: 0,
      total: 0,
      distractCount: 0,
      distractSec: 0
    }))
    let totalDone = 0
    for (const p of pomodorosRepo.listRange(db, '0000-01-01', '9999-12-31')) {
      if (p.status === 'running') continue
      const h = new Date(p.startedAt).getHours()
      if (!Number.isFinite(h) || h < 0 || h > 23) continue
      byHour[h].total++
      if (p.status === 'completed') {
        byHour[h].done++
        totalDone++
      }
    }
    const procAgg = new Map<string, DistractionSource>()
    let totalDistractSec = 0
    for (const d of distractionsRepo.listAll(db)) {
      if (d.isFalsePositive) continue
      const h = new Date(d.startedAt).getHours()
      if (!Number.isFinite(h) || h < 0 || h > 23) continue
      byHour[h].distractCount++
      byHour[h].distractSec += d.durationSec
      totalDistractSec += d.durationSec
      const cur = procAgg.get(d.processName) ?? { process: d.processName, count: 0, sec: 0 }
      cur.count++
      cur.sec += d.durationSec
      procAgg.set(d.processName, cur)
    }
    const topSources = [...procAgg.values()].sort((a, b) => b.count - a.count || b.sec - a.sec).slice(0, 5)
    let bestHour: number | null = null
    for (const s of byHour) {
      if (s.done > 0 && (bestHour === null || s.done > byHour[bestHour].done)) bestHour = s.hour
    }
    return { byHour, topSources, bestHour, totalDone, totalDistractSec }
  }
}

/* ===================== 速记 ===================== */

export const notesRepo = {
  add(db: DB, pomodoroId: number | null, content: string): number {
    const r = run(db, 'INSERT INTO quick_notes (pomodoro_id, content, created_at) VALUES (?, ?, ?)', pomodoroId, content, now())
    return r.lastInsertRowid
  },
  listByPomodoro(db: DB, pomodoroId: number): QuickNoteRecord[] {
    return all<QuickNoteRecord>(db, 'SELECT id, pomodoro_id, content, created_at FROM quick_notes WHERE pomodoro_id = ? ORDER BY id', pomodoroId)
  }
}

/* ===================== 网站访问（伴生扩展一期） ===================== */

export const webVisitsRepo = {
  /** 批量入库（已过 sanitizeVisitRow 校验），返回插入条数 */
  insertBatch(db: DB, rows: Array<{ domain: string; startedAt: string; durationSec: number; dayKey: string }>): number {
    // 事务 + OR IGNORE：要么整批入库要么全不入（扩展只在收到 ok 后清 buffer，
    // 半批+重发=重复行）；UNIQUE 索引把崩溃重发的重复行直接吞掉，返回真实入库数
    let n = 0
    try {
      run(db, 'BEGIN')
      for (const r of rows) {
        const res = run(db,
          'INSERT OR IGNORE INTO web_visits (domain, started_at, duration_sec, day_key) VALUES (?, ?, ?, ?)',
          r.domain, r.startedAt, r.durationSec, r.dayKey
        )
        n += res.changes
      }
      // 滚动清理：统计卡与日报都只用当天数据，只留最近 8 天（当天+7 天余量），防止表无限膨胀
      const cutoff = localDayKey(new Date(Date.now() - 8 * 24 * 60 * 60 * 1000))
      run(db, 'DELETE FROM web_visits WHERE day_key < ?', cutoff)
      run(db, 'COMMIT')
    } catch (e) {
      try { run(db, 'ROLLBACK') } catch { /* 事务已不在，忽略 */ }
      throw e
    }
    return n
  },

  /** 某天全部访问记录（日报/统计） */
  byDay(db: DB, dayKey: string): WebVisitRecord[] {
    return all<WebVisitRecord>(db,
      'SELECT id, domain, started_at AS startedAt, duration_sec AS durationSec, day_key AS dayKey FROM web_visits WHERE day_key = ? ORDER BY id',
      dayKey
    )
  },

  /** 全库条数（诊断仅计数用） */
  countAll(db: DB): number {
    return get<{ c: number }>(db, 'SELECT COUNT(*) AS c FROM web_visits')?.c ?? 0
  }
}
/* ===================== 艾宾浩斯复习 ===================== */

export const reviewsRepo = {
  /** 任务完成后调用：建第 1 阶段复习项，返回新条目 */
  enqueueForTask(db: DB, task: { id?: number | null; subjectId?: number | null; title: string }, dayKey: string): ReviewRecord {
    const p = firstReview(dayKey)
    const res = run(db,
      'INSERT INTO review_items (task_id, subject_id, title, stage, created_day_key, due_day_key, status) VALUES (?, ?, ?, ?, ?, ?, ?)',
      task.id ?? null, task.subjectId ?? null, task.title, p.stage, dayKey, p.dueDayKey, 'pending'
    )
    return this.byId(db, res.lastInsertRowid as number) as ReviewRecord
  },

  byId(db: DB, id: number): ReviewRecord | undefined {
    return get<ReviewRecord>(db,
      'SELECT id, task_id AS taskId, subject_id AS subjectId, title, stage, created_day_key AS createdDayKey, due_day_key AS dueDayKey, status FROM review_items WHERE id = ?',
      id
    )
  },

  /** 某天到期的全部复习项（含过期补露），按到期日升序 */
  dueOn(db: DB, dayKey: string): ReviewRecord[] {
    return all<ReviewRecord>(db,
      'SELECT id, task_id AS taskId, subject_id AS subjectId, title, stage, created_day_key AS createdDayKey, due_day_key AS dueDayKey, status FROM review_items WHERE status = \'pending\' AND due_day_key <= ? ORDER BY due_day_key, id',
      dayKey
    )
  },

  /** 明日预告（仅当天到期的，不含过期） */
  scheduledOn(db: DB, dayKey: string): ReviewRecord[] {
    return all<ReviewRecord>(db,
      'SELECT id, task_id AS taskId, subject_id AS subjectId, title, stage, created_day_key AS createdDayKey, due_day_key AS dueDayKey, status FROM review_items WHERE status = \'pending\' AND due_day_key = ? ORDER BY id',
      dayKey
    )
  },

  /** 完成一次复习：推进到下一阶段或毕业，返回更新后的条目 */
  complete(db: DB, id: number, todayKey: string): ReviewRecord | undefined {
    const cur = this.byId(db, id)
    if (!cur || cur.status !== 'pending') return undefined
    const nxt = nextReview(cur.stage, todayKey)
    if (!nxt) {
      run(db, "UPDATE review_items SET status = 'graduated' WHERE id = ?", id)
    } else {
      run(db, 'UPDATE review_items SET stage = ?, due_day_key = ? WHERE id = ?', nxt.stage, nxt.dueDayKey, id)
    }
    return this.byId(db, id)
  },

  /** 直接毕业（艾宾浩斯开关关闭时：完成复习不再排下一轮） */
  graduate(db: DB, id: number): ReviewRecord | undefined {
    const cur = this.byId(db, id)
    if (!cur || cur.status !== 'pending') return undefined
    run(db, "UPDATE review_items SET status = 'graduated' WHERE id = ?", id)
    return this.byId(db, id)
  },

  /** 全库条数（诊断仅计数用） */
  countAll(db: DB): number {
    return get<{ c: number }>(db, 'SELECT COUNT(*) AS c FROM review_items')?.c ?? 0
  }
}

/* ===================== 设置 ===================== */

export const settingsRepo = {
  load(db: DB): AppSettings {
    const rows = all<{ key: string; value: string }>(db, "SELECT key, value FROM settings WHERE key = 'app'")
    const base = defaultSettings()
    if (rows.length === 0) {
      // 首次：初始化名单默认值
      run(db, "INSERT INTO settings (key, value) VALUES ('app', ?)", JSON.stringify(base))
      return base
    }
    try {
      const saved = JSON.parse(rows[0].value) as Partial<AppSettings>
      return { ...base, ...saved }
    } catch {
      return base
    }
  },
  save(db: DB, settings: AppSettings): void {
    run(db, "INSERT INTO settings (key, value) VALUES ('app', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", JSON.stringify(settings))
  }
}

/* ===================== 活动状态（计时状态机持久化） ===================== */

export const stateRepo = {
  saveActive(db: DB, payload: Record<string, unknown> | null): void {
    const value = payload ? JSON.stringify(payload) : ''
    run(db, "INSERT INTO active_state (key, value) VALUES ('pomodoro', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", value)
  },
  loadActive(db: DB): Record<string, unknown> | null {
    const r = get<{ value: string }>(db, "SELECT value FROM active_state WHERE key = 'pomodoro'")
    if (!r || !r.value) return null
    try {
      return JSON.parse(r.value)
    } catch {
      return null
    }
  }
}
