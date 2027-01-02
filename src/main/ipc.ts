/**
 * 小熊番茄 —— IPC 通道注册（invoke 模式，contextBridge 白名单）
 */
import { ipcMain, dialog, app, shell } from 'electron'
import { readFileSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import { join } from 'node:path'
import type { DB } from './db'
import { all, get, run } from './db'
import { distractionsRepo, notesRepo, pomodorosRepo, settingsRepo, statsRepo, subjectsRepo, tasksRepo, webVisitsRepo } from './db/repos'
import type { PomodoroEngine } from './services/pomodoro.service'
import type { MonitorService } from './services/monitor.service'
import type { WindowManager } from './windows'
import { NOTES_MAX_CHARS, localDayKey, localStamp, normalizeSubjectName } from '../shared/types'
import type { AppSettings, StartPayload } from '../shared/types'
import { dailyTrend, subjectDistribution, summarizeDay } from '../shared/stats'
import { log } from './logger'
import { buildDiagnosticsReport, type DbCounts } from './services/diagnostics.service'
import { checkForUpdate, type UpdateCheckResult } from './services/update.service'
import type { CompanionService } from './services/companion.service'
import { hashPassword, verifyPassword } from './services/password.service'
import { emptyExamReport, type ExamReport } from '../shared/exam'
import { latestFinishedBetween } from './db/repos'
import { listByPomodoro } from './db/repos'
import { aggregateDays, buildStat, computeStreak, evaluateAchievements } from '../shared/badges'
import { distractionsToCsv, multiSectionCsv, pomodorosToCsv, tasksToCsv } from '../shared/export-csv'
import { BACKUP_SCHEMA, backupFileName, validateBackup } from '../shared/backup'
import { weekEndKey, weekStartKey, weeklySubjectProgress } from '../shared/stats'
import { defaultSettings } from '../shared/types'
import { clampInt, positiveIntOrNull } from '../shared/ipc-guard'

export interface IpcContext {
  db: DB
  engine: PomodoroEngine
  monitor: MonitorService
  windows: WindowManager
  getSettings: () => AppSettings
  saveSettings: (patch: Partial<AppSettings>) => AppSettings
  onSettingsChanged: (s: AppSettings) => void
  /** 检查更新（index.ts 提供；manual=true 跳过 opt-in 判断） */
  checkUpdate: (manual: boolean) => Promise<UpdateCheckResult>
  /** 就寝锁（主进程装配后注入） */
  sleepGuard: { snooze: (minutes: number, dayKey: string) => void; dismissToday: (dayKey: string) => void }
  /** 浏览器伴生（网站统计桥接） */
  companion: CompanionService
}

export type { StartPayload }

export function registerIpc(ctx: IpcContext): void {
  const { db, engine, monitor, windows } = ctx

  /** 任务科目白名单：开始/换绑任务时重算，任务结束（放弃/跳过休息）时清空 */
  const applyTaskExtras = (taskId: number | null): void => {
    let extras: string[] = []
    if (taskId) {
      const task = tasksRepo.byId(db, taskId)
      const subj = task?.subjectId ? subjectsRepo.list(db).find((s) => s.id === task.subjectId) : undefined
      if (subj) extras = ctx.getSettings().subjectWhitelistMap[subj.name] ?? []
    }
    monitor.setSubjectExtras(taskId, extras)
  }

  /* ---------- 设置 ---------- */
  ipcMain.handle('pc:settings:get', () => ctx.getSettings())

  ipcMain.handle('pc:settings:patch', (_e, patch: Partial<AppSettings>) => {
    // 自启注册/浮窗显隐/穿透等副作用统一在 onSettingsChanged 生效（备份导入路径共用同一套）
    const next = ctx.saveSettings(patch)
    ctx.onSettingsChanged(next)
    return next
  })

  // 悬浮窗动态穿透：renderer 鼠标移入/移出时切换（只影响运行时，不改设置）
  ipcMain.handle('pc:float:set-click-through', (_e, on: unknown) => {
    windows.setFloatClickThrough(Boolean(on))
  })

  /* ---------- 自律密码 ---------- */
  ipcMain.handle('pc:settings:set-password', (_e, pw: unknown) => {
    const hash = hashPassword(typeof pw === 'string' ? pw : '')
    return ctx.saveSettings({ disciplinePasswordHash: hash })
  })
  ipcMain.handle('pc:settings:verify-password', (_e, pw: unknown) =>
    verifyPassword(typeof pw === 'string' ? pw : '', ctx.getSettings().disciplinePasswordHash ?? '')
  )

  /* ---------- 模拟考考纪 ---------- */
  ipcMain.handle('pc:sleep:snooze', (_e, minutes: unknown) => {
    const m = Math.max(1, Math.min(60, typeof minutes === 'number' ? Math.round(minutes) : 10))
    ctx.sleepGuard.snooze(m, localDayKey())
  })
  ipcMain.handle('pc:sleep:dismiss', () => {
    ctx.sleepGuard.dismissToday(localDayKey())
  })

  ipcMain.handle('pc:exam:report', (_e, p: unknown): ExamReport => {
    const o = (p ?? {}) as { fromIso?: unknown; toIso?: unknown }
    if (typeof o.fromIso !== 'string' || typeof o.toIso !== 'string') return emptyExamReport()
    const rec = latestFinishedBetween(db, o.fromIso, o.toIso)
    if (!rec) return emptyExamReport()
    const rows = listByPomodoro(db, rec.id)
    const real = rows.filter((x) => !x.is_false_positive)
    return {
      found: true,
      plannedMinutes: rec.planned_minutes,
      actualSeconds: rec.actual_seconds,
      status: rec.status,
      abandonReason: rec.abandon_reason,
      distractionCount: real.length,
      distractionSeconds: real.reduce((acc, x) => acc + x.duration_sec, 0)
    }
  })

  /* ---------- 科目 ---------- */
  ipcMain.handle('pc:subjects:list', () => subjectsRepo.list(db))
  ipcMain.handle('pc:subjects:create', (_e, p: { name: string; color: string }) => {
    const name = normalizeSubjectName(p?.name)
    if (!name) return null // 空名/纯空白：拒绝写入，否则科目标签会是空壳
    const color = typeof p?.color === 'string' && p.color ? p.color : '#E85D4C'
    return subjectsRepo.create(db, name, color, subjectsRepo.list(db).length)
  })
  ipcMain.handle('pc:subjects:rename', (_e, p: { id: number; name: string; color?: string }) => {
    const id = Math.trunc(Number(p?.id))
    if (!Number.isFinite(id)) return null
    const name = normalizeSubjectName(p?.name)
    if (!name) return null
    const color = typeof p?.color === 'string' && p.color ? p.color : undefined
    subjectsRepo.rename(db, id, name, color)
    return subjectsRepo.list(db).find((s) => s.id === id) ?? null
  })
  ipcMain.handle('pc:subjects:remove', (_e, id: number) => subjectsRepo.remove(db, id))

  /* ---------- 任务 ---------- */
  ipcMain.handle('pc:tasks:list', () => tasksRepo.listAll(db))
  ipcMain.handle('pc:tasks:today', () => tasksRepo.listToday(db))
  ipcMain.handle('pc:tasks:create', (_e, t: { title: string } & Record<string, unknown>) => {
    try {
      const task = tasksRepo.create(db, t as never)
      windows.broadcast('tasks-changed')
      return task
    } catch (err) {
      log.error('创建任务失败', err)
      return null
    }
  })
  ipcMain.handle('pc:tasks:update', (_e, p: { id: number; patch: Record<string, unknown> }) => {
    tasksRepo.update(db, p.id, p.patch as never)
    windows.broadcast('tasks-changed')
    return tasksRepo.byId(db, p.id)
  })
  ipcMain.handle('pc:tasks:complete', (_e, id: number) => {
    const t = tasksRepo.complete(db, id)
    windows.broadcast('tasks-changed')
    return t
  })
  ipcMain.handle('pc:tasks:reopen', (_e, id: number) => {
    tasksRepo.reopen(db, id)
    windows.broadcast('tasks-changed')
  })
  ipcMain.handle('pc:tasks:remove', (_e, id: number) => {
    tasksRepo.remove(db, id)
    windows.broadcast('tasks-changed')
  })
  ipcMain.handle('pc:tasks:postpone-today', () => {
    tasksRepo.postponeToday(db)
    windows.broadcast('tasks-changed')
  })
  ipcMain.handle('pc:tasks:add-to-today', (_e, id: number) => {
    tasksRepo.addToToday(db, id)
    windows.broadcast('tasks-changed')
  })

  /* ---------- 番茄计时 ---------- */
  ipcMain.handle('pc:pomodoro:snapshot', () => engine.snapshot())

  ipcMain.handle('pc:pomodoro:start', (_e, p: StartPayload) => {
    const settings = ctx.getSettings()
    let guardMode = p.guardMode ?? settings.guardMode
    // 任务级拦截策略：follow 跟随全局，否则强制；科目白名单统一走 applyTaskExtras
    if (p.taskId) {
      const task = tasksRepo.byId(db, p.taskId)
      if (task) {
        if (task.intercept === 'gentle') guardMode = 'gentle'
        else if (task.intercept === 'strict') guardMode = 'strict'
      }
    }
    applyTaskExtras(p.taskId ?? null)
    engine.start({
      mode: p.mode,
      taskId: p.taskId ?? null,
      plannedMinutes: p.plannedMinutes,
      discipline: p.discipline,
      guardMode
    })
    windows.clearTaskbarProgress()
    return engine.snapshot()
  })

  ipcMain.handle('pc:pomodoro:pause', () => {
    const ok = engine.pause()
    if (!ok) windows.broadcast('bear', { kind: 'remind', message: '严格模式下不能暂停哦，我们坚持一下！' })
    return ok
  })
  ipcMain.handle('pc:pomodoro:resume', () => engine.resume())
  ipcMain.handle('pc:pomodoro:abandon', (_e, p: { reason?: string }) => {
    engine.abandon(p?.reason ?? '')
    monitor.setSubjectExtras(null, [])
    return engine.snapshot()
  })
  ipcMain.handle('pc:pomodoro:skip-break', () => {
    engine.skipBreak()
    // 回到 idle 即无任务：清掉科目白名单，防止托盘快速开始时沿用旧名单
    monitor.setSubjectExtras(null, [])
    return engine.snapshot()
  })
  ipcMain.handle('pc:pomodoro:switch-task', (_e, taskId: number) => {
    const ok = engine.switchTask(taskId)
    // 换绑后重算科目白名单，避免沿用上一个任务的放行名单
    if (ok) applyTaskExtras(taskId)
    return ok
  })

  /* ---------- 速记 ---------- */
  ipcMain.handle('pc:notes:add', (_e, raw: unknown) => {
    // 渲染层已限制长度，这里兜底：IPC 直调超长文本会让 DB/广播背大包
    const content = (typeof raw === 'string' ? raw : '').slice(0, NOTES_MAX_CHARS)
    if (!content.trim()) return 0
    const id = notesRepo.add(db, engine.currentRecordId, content)
    windows.broadcast('note-added', { content })
    return id
  })
  ipcMain.handle('pc:notes:by-pomodoro', (_e, raw: unknown) => {
    // 非法 id 直接返回空列表：宁可少一次查询，也不让渲染层的 Promise.all 整体崩
    const id = positiveIntOrNull(raw)
    return id === null ? [] : notesRepo.listByPomodoro(db, id)
  })
  ipcMain.handle('pc:notes:recent', (_e, raw: unknown) => {
    // limit 同样当不可信输入夹住：1..200，非法值退回默认 50，避免一次把整库速记拉给渲染层
    return notesRepo.listRecent(db, clampInt(raw, 1, 200, 50))
  })
  ipcMain.handle('pc:notes:remove', (_e, id: unknown) => {
    // 渲染层传上来的 id 一律当不可信输入：非正整数直接拒绝，避免全表 DELETE 之类的误伤
    const n = positiveIntOrNull(id)
    if (n === null) return false
    return notesRepo.remove(db, n)
  })

  /* ---------- 快速捕捉 ---------- */
  ipcMain.handle('pc:quickadd:submit', (_e, p: { mode: 'task' | 'note'; text: string }) => {
    const text = (typeof p?.text === 'string' ? p.text : '').trim().slice(0, NOTES_MAX_CHARS)
    if (!text) return { ok: false }
    if (p.mode === 'note') {
      notesRepo.add(db, engine.currentRecordId, text)
      windows.broadcast('note-added', { content: text })
    } else {
      tasksRepo.create(db, { title: text, isToday: true, todayDate: undefined })
      windows.broadcast('tasks-changed')
    }
    return { ok: true }
  })

  /* ---------- 分心与误报 ---------- */
  // 本地日期：UTC 截断在凌晨会把昨天的走神当今天（自查 bug）
  ipcMain.handle('pc:distractions:today', () => distractionsRepo.listByDay(db, localDayKey()))
  ipcMain.handle('pc:distractions:by-pomodoro', (_e, raw: unknown) => {
    const id = positiveIntOrNull(raw)
    return id === null ? [] : distractionsRepo.listByPomodoro(db, id)
  })
  ipcMain.handle('pc:distractions:mark-fp', (_e, p: { id: number; flag: boolean }) => {
    distractionsRepo.markFalsePositive(db, p.id, p.flag)
  })

  ipcMain.handle('pc:monitor:foreground', () => monitor.getForegroundNow())
  ipcMain.handle('pc:monitor:foreign-foreground', () => monitor.getLastForeignForeground())

  /* ---------- 名单管理 ---------- */
  ipcMain.handle('pc:list:edit', (_e, p: { list: 'blacklist' | 'whitelist' | 'neutral'; add?: string; remove?: string }) => {
    const LISTS = ['blacklist', 'whitelist', 'neutral'] as const
    type ListName = (typeof LISTS)[number]
    if (!p || typeof p.list !== 'string' || !LISTS.includes(p.list as ListName)) {
      return ctx.getSettings() // 名单名非法：直接原样返回，绝不让垃圾键写进设置
    }
    const list = p.list as ListName
    const norm = (v: unknown): string => (typeof v === 'string' ? v.trim().toLowerCase() : '')
    // 全名单归一化：旧库混合大小写条目去重自愈，上限 500 防御异常载荷
    const cur = [...new Set(ctx.getSettings()[list].map(norm).filter(Boolean))].slice(0, 500)
    const add = norm(p.add)
    if (add && !cur.includes(add)) cur.push(add)
    const rm = norm(p.remove)
    if (rm) {
      const i = cur.indexOf(rm)
      if (i >= 0) cur.splice(i, 1)
    }
    const next = ctx.saveSettings({ [p.list]: cur } as Partial<AppSettings>)
    ctx.onSettingsChanged(next)
    return next
  })

  /* ---------- 统计 ---------- */
  ipcMain.handle('pc:stats:today', () => {
    const dayKey = localDayKey(new Date())
    const pomos = pomodorosRepo.listByDay(db, dayKey)
    const dists = distractionsRepo.listByDay(db, dayKey)
    const todayTasks = tasksRepo.listToday(db)
    return {
      summary: summarizeDay(pomos, dists, todayTasks),
      intercepted: distractionsRepo.interceptedToday(db, dayKey),
      records: pomos
    }
  })

  ipcMain.handle('pc:stats:subject', () => {
    const pomos = pomodorosRepo.listRange(db, '0000-01-01', '9999-12-31')
    return { distribution: subjectDistribution(pomos), subjects: subjectsRepo.list(db) }
  })

  ipcMain.handle('pc:stats:trend', (_e, rawDays: unknown = 7) => {
    // days 非法（0/负数/NaN）会让 keys 为空 → keys[0]=undefined 直接进 SQL，这里夹到 1..365
    const days = clampInt(rawDays, 1, 365, 7)
    const keys: string[] = []
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date()
      d.setDate(d.getDate() - i)
      keys.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`)
    }
    const pomos = pomodorosRepo.listRange(db, keys[0], keys[keys.length - 1])
    return { trend: dailyTrend(pomos, days, keys) }
  })

  /** 今天的网站访问（伴生扩展，一期只统计不拦截） */
  ipcMain.handle('pc:stats:web', () => ({ records: webVisitsRepo.byDay(db, localDayKey()) }))

  /** 高效时段热力 + 走神来源 Top5（全部历史,本地时区分桶） */
  ipcMain.handle('pc:stats:heatmap', () => statsRepo.heatmap(db))
  ipcMain.handle('pc:stats:personal', () => pomodorosRepo.records(db))

  /** 打卡日历 + 成就墙：全历史聚合（学生数据量小，聚合后很紧凑） */
  ipcMain.handle('pc:stats:calendar', () => {
    const all = pomodorosRepo.listRange(db, '0000-01-01', '9999-12-31')
    const agg = aggregateDays(all)
    const days = [...agg.values()].map((d) => ({ ...d }))
    const checked = new Set([...agg.values()].filter((d) => d.count > 0).map((d) => d.dayKey))
    const streak = computeStreak(checked, localDayKey())
    const stat = buildStat(all, streak)
    return { days, streak, stat, achievements: evaluateAchievements(stat) }
  })

  /** 科目周目标进度：本周一至今各科完成数 vs 目标 */
  ipcMain.handle('pc:stats:week', () => {
    const s = ctx.getSettings()
    const goals = s.subjectWeeklyGoals ?? {}
    // 只取本周闭区间：下界周一、上界周日（此前上界写 9999，未来日期记录也会被算进本周）
    const week = pomodorosRepo.listRange(db, weekStartKey(), weekEndKey())
    return weeklySubjectProgress(week, subjectsRepo.list(db), goals)
  })

  /** 数据导出 CSV（含 BOM，Excel 直接打开不乱码） */
  ipcMain.handle('pc:export:csv', async () => {
    const r = await dialog.showSaveDialog(windows.mainWindow(), {
      title: '导出学习数据（CSV）',
      defaultPath: `pomocub-导出-${localDayKey()}.csv`,
      filters: [{ name: 'CSV 文件', extensions: ['csv'] }]
    })
    if (r.canceled || !r.filePath) return { ok: false }
    const csv = multiSectionCsv([
      // 带上科目/任务清单：番茄表要输出名称列，否则导出结果只有一堆看不懂的 ID
      { title: '番茄记录', csv: pomodorosToCsv(pomodorosRepo.listRange(db, '0000-01-01', '9999-12-31'), subjectsRepo.list(db), tasksRepo.listAll(db)) },
      { title: '任务清单', csv: tasksToCsv(tasksRepo.listAll(db), subjectsRepo.list(db)) },
      // 分心表同样带科目名：番茄ID 顺查科目，才能直接回答「哪科最容易走神」
      { title: '分心记录', csv: distractionsToCsv(distractionsRepo.listAll(db), subjectsRepo.list(db), pomodorosRepo.listRange(db, '0000-01-01', '9999-12-31')) }
    ])
    try {
      writeFileSync(r.filePath, '\uFEFF' + csv, 'utf8')
      log.info('csv exported', r.filePath)
      return { ok: true, path: r.filePath }
    } catch (err) {
      log.error('csv export failed', err)
      return { ok: false, error: String(err) }
    }
  })

  /* ---------- 补记 ---------- */
  ipcMain.handle('pc:manual:add', (_e, p: { taskId: number | null; subjectId: number | null; minutes: number; startedAt: string }) => {
    const id = pomodorosRepo.addManual(db, p.taskId, p.subjectId, p.minutes, new Date(p.startedAt))
    return id
  })

  /* ---------- 备份与恢复（结构化 JSON，可跨版本、可恢复） ---------- */
  const dumpTable = (t: string): unknown[] => all(db, `SELECT * FROM ${t}`)

  ipcMain.handle('pc:backup:export', async () => {
    const r = await dialog.showSaveDialog(windows.mainWindow(), {
      title: '导出备份（JSON）',
      defaultPath: `${backupFileName(localDayKey())}.json`,
      filters: [{ name: 'JSON 备份文件', extensions: ['json'] }]
    })
    if (r.canceled || !r.filePath) return { ok: false }
    try {
      const subjects = dumpTable('subjects')
      const tasks = dumpTable('tasks')
      const pomodoros = dumpTable('pomodoros')
      const distractions = dumpTable('distractions')
      const quickNotes = dumpTable('quick_notes')
      const reviews: unknown[] = [] // 艾宾浩斯已移除：恒空，保持 schema 2 备份结构（旧版可导入）
      const payload = {
        app: 'pomocub',
        schema: BACKUP_SCHEMA, // 与 validateBackup 校验共用一个常量，升版不再两头改
        exportedAt: new Date().toISOString(),
        counts: {
          subjects: subjects.length,
          tasks: tasks.length,
          pomodoros: pomodoros.length,
          distractions: distractions.length,
          quickNotes: quickNotes.length,
          reviews: reviews.length
        },
        settings: ctx.getSettings(),
        subjects,
        tasks,
        pomodoros,
        distractions,
        quickNotes,
        reviews
      }
      writeFileSync(r.filePath, JSON.stringify(payload, null, 2), 'utf8')
      log.info('backup exported', r.filePath)
      return { ok: true, path: r.filePath, counts: payload.counts }
    } catch (err) {
      log.error('backup export failed', err)
      return { ok: false, error: String(err) }
    }
  })

  // 恢复时的整行插入（保留原 id，引用关系不乱）
  const insertRows = (table: string, rows: unknown[], cols: string[]): void => {
    const ph = cols.map(() => '?').join(',')
    for (const row of rows as Record<string, unknown>[]) {
      run(db, `INSERT INTO ${table} (${cols.join(',')}) VALUES (${ph})`, ...cols.map((c) => row[c] ?? null))
    }
  }

  ipcMain.handle('pc:backup:import', async () => {
    if (engine.currentState !== 'idle') {
      return { ok: false, error: '专注或休息中不能导入，结束当前番茄再试' }
    }
    const r = await dialog.showOpenDialog(windows.mainWindow(), {
      title: '选择备份文件（JSON）',
      filters: [{ name: 'JSON 备份文件', extensions: ['json'] }],
      properties: ['openFile']
    })
    if (r.canceled || !r.filePaths[0]) return { ok: false }
    let payload: ReturnType<typeof validateBackup>
    try {
      payload = validateBackup(JSON.parse(readFileSync(r.filePaths[0], 'utf8')))
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : '备份文件读取失败' }
    }
    try {
      db.exec('BEGIN IMMEDIATE')
      // web_visits 不进备份（一期只留当天，也不入 payload），恢复后清空保持「回到备份时刻」语义
      for (const t of ['pomodoros', 'distractions', 'quick_notes', 'tasks', 'subjects', 'web_visits']) {
        db.exec(`DELETE FROM ${t}`)
      }
      db.exec('DELETE FROM active_state') // 运行时状态不随备份走
      insertRows('subjects', payload.subjects, ['id', 'name', 'color', 'sort'])
      insertRows('tasks', payload.tasks, [
        'id', 'subject_id', 'title', 'note', 'priority', 'due_date',
        'estimate_pomodoros', 'estimate_minutes', 'actual_pomodoros', 'status', 'intercept',
        'repeat_rule', 'is_today', 'today_date', 'sort', 'created_at', 'completed_at'
      ])
      insertRows('pomodoros', payload.pomodoros, [
        'id', 'task_id', 'subject_id', 'mode', 'discipline', 'guard_mode',
        'day_key', 'started_at', 'ended_at', 'planned_minutes', 'actual_seconds',
        'status', 'pause_count', 'abandon_reason', 'task_switched', 'is_manual'
      ])
      insertRows('distractions', payload.distractions, [
        'id', 'pomodoro_id', 'process_name', 'window_title', 'day_key',
        'started_at', 'ended_at', 'duration_sec', 'kind', 'is_false_positive'
      ])
      insertRows('quick_notes', payload.quickNotes, ['id', 'pomodoro_id', 'content', 'created_at'])
      // 艾宾浩斯已移除：旧备份里的 reviews 段直接丢弃（复习表已不存在，不再恢复复习计划）
      if (payload.settings && typeof payload.settings === 'object' && !Array.isArray(payload.settings)) {
        // 老版本备份缺新字段时用默认值兜底（settingsRepo.load 也是这个合并策略）
        const merged = { ...defaultSettings(), ...(payload.settings as Partial<AppSettings>) }
        // 废弃键清洗（艾宾浩斯已移除）：旧备份带来的僵尸键不写回库
        delete (merged as Record<string, unknown>).ebbinghausEnabled
        settingsRepo.save(db, merged)
      }
      db.exec('COMMIT')
      log.info('backup imported', r.filePaths[0])
      ctx.onSettingsChanged(settingsRepo.load(db)) // 全链路重新生效（托盘/悬浮窗/提醒）
      return {
        ok: true,
        counts: {
          subjects: payload.subjects.length,
          tasks: payload.tasks.length,
          pomodoros: payload.pomodoros.length,
          distractions: payload.distractions.length,
          quickNotes: payload.quickNotes.length,
          reviews: 0
        }
      }
    } catch (err) {
      db.exec('ROLLBACK')
      log.error('backup import failed', err)
      return { ok: false, error: '导入失败：' + String(err) }
    }
  })

  /* ---------- 浏览器伴生 ---------- */
  ipcMain.handle('pc:companion:status', () => ctx.companion.statusAsync())
  ipcMain.handle('pc:companion:register', () => ctx.companion.register())
  ipcMain.handle('pc:companion:unregister', () => ctx.companion.unregister())
  ipcMain.handle('pc:companion:open-folder', () => shell.openPath(ctx.companion.extensionDir))

  /* ---------- 诊断日志（隐私承诺：只含版本/开关/条数/日志文本，绝无内容数据） ---------- */
  ipcMain.handle('pc:diagnostics:export', async () => {
    const cnt = (t: string): number => get<{ c: number }>(db, 'SELECT COUNT(*) AS c FROM ' + t)?.c ?? 0
    const counts: DbCounts = {
      tasks: cnt('tasks'),
      subjects: cnt('subjects'),
      pomodoros: cnt('pomodoros'),
      distractions: cnt('distractions'),
      notes: cnt('quick_notes'), // 库中只有 quick_notes 表（速记写入处），'notes' 表不存在会让诊断导出整条链路抛错
      webVisits: cnt('web_visits')
    }
    let tail: string[] = []
    try {
      const raw = readFileSync(join(app.getPath('userData'), 'logs', 'main.log'), 'utf8')
      tail = raw.split(/\r?\n/).slice(-200)
    } catch {
      tail = ['（日志文件尚不存在）']
    }
    const report = buildDiagnosticsReport({
      now: new Date().toISOString(),
      appVersion: app.getVersion(),
      electronVersion: process.versions.electron ?? '?',
      nodeVersion: process.versions.node,
      platform: process.platform,
      arch: process.arch,
      osRelease: os.release(),
      settings: ctx.getSettings(),
      counts,
      logTailLines: tail
    })
    const stamp = localStamp() // 文件名用本地时间：原先 toISOString() 在东八区会早 8 小时
    const r = await dialog.showSaveDialog(windows.mainWindow(), {
      title: '导出诊断日志',
      defaultPath: 'pomocub-诊断-' + stamp + '.txt',
      filters: [{ name: '文本文件', extensions: ['txt'] }]
    })
    if (r.canceled || !r.filePath) return { ok: false }
    writeFileSync(r.filePath, report, 'utf8')
    log.info('诊断日志已导出：' + r.filePath)
    return { ok: true, path: r.filePath }
  })

  /* ---------- 检查更新（opt-in，绝不自动下载安装） ---------- */
  ipcMain.handle('pc:update:check', () => ctx.checkUpdate(true))
  ipcMain.handle('pc:update:open-url', (_e, p: { url: string }) => {
    const u = typeof p?.url === 'string' ? p.url : ''
    // 前缀必须封口：PomoCubXxx 相似名仓库不能借道放行（前缀后只允许串尾或 / ? #）
    const base = 'https://github.com/NameGodGH/PomoCub'
    const rest = u.startsWith(base) ? u.slice(base.length) : null
    if (rest === null || !(rest === '' || '/?#'.includes(rest[0]))) return false
    void shell.openExternal(u)
    return true
  })
  /* ---------- 悬浮窗 ---------- */
  ipcMain.handle('pc:float:position', (_e, pos: { x: number; y: number }) => {
    // 非法载荷直接丢弃：NaN/字符串坐标会把悬浮窗恢复位置弄坏（恢复侧另有屏幕钳制兜底）
    if (pos && Number.isFinite(pos.x) && Number.isFinite(pos.y)) {
      ctx.saveSettings({ floatPosition: { x: Math.round(pos.x), y: Math.round(pos.y) } })
    }
  })

  /* ---------- 遮挡层 ---------- */
  ipcMain.handle('pc:shield:back', () => {
    windows.hideShield()
  })

  /* ---------- 窗口 ---------- */
  ipcMain.handle('pc:window:show-main', () => windows.showMain())
  ipcMain.handle('pc:app:version', () => app.getVersion())

  log.info('IPC 注册完成')
}

export { get }
