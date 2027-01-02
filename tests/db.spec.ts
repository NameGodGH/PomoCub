/**
 * 数据库与仓储层单元测试（临时目录真实 SQLite，非内存桩）
 * 覆盖：科目/任务/番茄记录/分心记录/设置/活动状态 六个仓储。
 */
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Database as SqliteDatabase } from 'node-sqlite3-wasm'
import { openDatabase, closeDatabase, run, get } from '../src/main/db'
import type { DB } from '../src/main/db'
import { subjectsRepo, tasksRepo, pomodorosRepo, distractionsRepo, settingsRepo, stateRepo, webVisitsRepo, statsRepo, notesRepo } from '../src/main/db/repos'
import { defaultSettings, localDayKey } from '../src/shared/types'
import type { PomodoroRecord, DistractionRecord } from '../src/shared/types'

function addDaysForTest(n: number): string {
  const d = new Date()
  d.setDate(d.getDate() + n)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return y + '-' + m + '-' + dd
}

let dir = ''
let db: DB

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'pomocub-test-'))
  db = openDatabase(dir)
})

afterEach(() => {
  closeDatabase()
  rmSync(dir, { recursive: true, force: true })
})

/* ---------- 测试数据工厂 ---------- */
function pomoRecord(patch: Partial<Omit<PomodoroRecord, 'id'>> = {}): Omit<PomodoroRecord, 'id'> {
  return {
    taskId: null,
    subjectId: null,
    mode: 'pomodoro',
    discipline: 'strict',
    guardMode: 'gentle',
    dayKey: '2026-11-29',
    startedAt: '2026-11-29T10:00:00.000Z',
    endedAt: null,
    plannedMinutes: 25,
    actualSeconds: 0,
    status: 'running',
    pauseCount: 0,
    abandonReason: null,
    taskSwitched: false,
    isManual: false,
    ...patch
  }
}

function distRecord(patch: Partial<Omit<DistractionRecord, 'id'>> = {}): Omit<DistractionRecord, 'id'> {
  return {
    pomodoroId: null,
    processName: 'game.exe',
    windowTitle: '游戏窗口',
    dayKey: '2026-11-29',
    startedAt: '2026-11-29T10:01:00.000Z',
    endedAt: null,
    durationSec: 0,
    kind: 'wander',
    isFalsePositive: false,
    ...patch
  }
}

describe('subjectsRepo', () => {
  it('创建 + 按 sort 排序列出', () => {
    subjectsRepo.create(db, '数学', '#ff0000', 2)
    subjectsRepo.create(db, '语文', '#00ff00', 1)
    const list = subjectsRepo.list(db)
    expect(list.map((s) => s.name)).toEqual(['语文', '数学'])
    expect(list[0]).toMatchObject({ color: '#00ff00', sort: 1 })
  })

  it('rename 可只改名或连同颜色', () => {
    const s = subjectsRepo.create(db, '数学', '#ff0000', 0)
    subjectsRepo.rename(db, s.id, '高等数学')
    expect(subjectsRepo.list(db)[0]).toMatchObject({ name: '高等数学', color: '#ff0000' })
    subjectsRepo.rename(db, s.id, '高数', '#0000ff')
    expect(subjectsRepo.list(db)[0]).toMatchObject({ name: '高数', color: '#0000ff' })
  })

  it('remove 科目时其下任务的 subjectId 置空（不级联删任务）', () => {
    const s = subjectsRepo.create(db, '数学', '#ff0000', 0)
    tasksRepo.create(db, { title: '刷题', subjectId: s.id })
    subjectsRepo.remove(db, s.id)

    expect(subjectsRepo.list(db)).toHaveLength(0)
    const t = tasksRepo.listAll(db)[0]
    expect(t.title).toBe('刷题')
    expect(t.subjectId).toBeNull()
  })
})

describe('tasksRepo', () => {
  it('create 默认值齐全 + byId 读取', () => {
    const t = tasksRepo.create(db, { title: '背单词' })
    const got = tasksRepo.byId(db, t.id)
    expect(got).toBeDefined()
    expect(got).toMatchObject({
      title: '背单词',
      note: '',
      priority: 'mid',
      estimatePomodoros: 1,
      actualPomodoros: 0,
      status: 'active',
      isToday: true
    })
  })

  it('update 局部补丁生效', () => {
    const t = tasksRepo.create(db, { title: '背单词' })
    tasksRepo.update(db, t.id, { title: '背 50 个单词', priority: 'high', estimatePomodoros: 3 })
    expect(tasksRepo.byId(db, t.id)).toMatchObject({
      title: '背 50 个单词',
      priority: 'high',
      estimatePomodoros: 3
    })
  })

  it('repeat 任务 complete 幂等:已完成再完成不重复生成新实例', () => {
    const t = tasksRepo.create(db, { title: '每日背单词', repeatRule: 'daily' })
    const first = tasksRepo.complete(db, t.id)
    expect(first).toBeDefined()
    expect(first!.id).not.toBe(t.id)
    expect(first).toMatchObject({ status: 'active', todayDate: addDaysForTest(1) })

    const again = tasksRepo.complete(db, t.id) // 已 done:幂等返回原任务
    expect(again?.id).toBe(t.id)
    expect(again).toMatchObject({ status: 'done' })

    // 全库只有 2 条:原任务 + 1 个新实例(不是 3 条)
    expect(tasksRepo.listAll(db).length).toBe(2)
  })

  it('普通任务 complete 幂等:重复完成仍是一条 done', () => {
    const t = tasksRepo.create(db, { title: '错题本' })
    tasksRepo.complete(db, t.id)
    const again = tasksRepo.complete(db, t.id)
    expect(again).toMatchObject({ status: 'done' })
    expect(tasksRepo.listAll(db).length).toBe(1)
  })

  it('complete / reopen 状态流转', () => {
    const t = tasksRepo.create(db, { title: '错题本' })
    tasksRepo.complete(db, t.id)
    expect(tasksRepo.byId(db, t.id)).toMatchObject({ status: 'done' })
    expect(tasksRepo.byId(db, t.id)?.completedAt).toBeTruthy()

    tasksRepo.reopen(db, t.id)
    expect(tasksRepo.byId(db, t.id)).toMatchObject({ status: 'active', completedAt: null })
  })

  it('addToToday / listToday / postponeToday 今日视图流转', () => {
    const a = tasksRepo.create(db, { title: '今日任务' })
    const b = tasksRepo.create(db, { title: '普通任务', isToday: false })
    tasksRepo.addToToday(db, a.id)

    const today = tasksRepo.listToday(db)
    expect(today.map((t) => t.title)).toEqual(['今日任务'])

    tasksRepo.complete(db, a.id)
    tasksRepo.postponeToday(db, '2026-11-30') // a 已完成不应被搬走
    expect(tasksRepo.byId(db, a.id)?.status).toBe('done')
    // b 不在今日列表，postpone 不影响
    expect(tasksRepo.byId(db, b.id)?.isToday).toBe(false)
  })

  it('remove 删除任务', () => {
    const t = tasksRepo.create(db, { title: '临时' })
    tasksRepo.remove(db, t.id)
    expect(tasksRepo.byId(db, t.id)).toBeUndefined()
  })
})

describe('pomodorosRepo', () => {
  it('insert + findRunning + update 结算', () => {
    const id = pomodorosRepo.insert(db, pomoRecord())
    expect(pomodorosRepo.findRunning(db)?.id).toBe(id)

    pomodorosRepo.update(db, id, { status: 'completed', endedAt: '2026-11-29T10:25:00.000Z', actualSeconds: 1500 })
    expect(pomodorosRepo.findRunning(db)).toBeUndefined()
    expect(pomodorosRepo.byId(db, id)).toMatchObject({ status: 'completed', actualSeconds: 1500 })
  })

  it('listByDay 与 listRange 按日取数', () => {
    pomodorosRepo.insert(db, pomoRecord({ dayKey: '2026-11-28', status: 'completed' }))
    pomodorosRepo.insert(db, pomoRecord({ dayKey: '2026-11-29', status: 'completed' }))
    pomodorosRepo.insert(db, pomoRecord({ dayKey: '2026-11-30', status: 'completed' }))

    expect(pomodorosRepo.listByDay(db, '2026-11-29')).toHaveLength(1)
    expect(pomodorosRepo.listRange(db, '2026-11-28', '2026-11-29')).toHaveLength(2)
  })

  it('addManual 兜底 clamp：非法分钟数与无效日期不会造出脏数据', () => {
    const id = pomodorosRepo.addManual(db, null, null, -5, new Date('2026-11-29T08:00:00.000Z'))
    const rec = pomodorosRepo.byId(db, id)
    expect(rec?.plannedMinutes).toBe(1)
    expect(rec?.actualSeconds).toBe(60)
    const id2 = pomodorosRepo.addManual(db, null, null, Number.NaN, new Date('not-a-date'))
    const rec2 = pomodorosRepo.byId(db, id2)
    expect(rec2?.plannedMinutes).toBe(25)
    expect(Number.isNaN(new Date(rec2!.startedAt).getTime())).toBe(false)
    expect(Number.isNaN(new Date(rec2!.endedAt!).getTime())).toBe(false)
  })

  it('records 聚合：totalPomodoros 只数 completed 的 pomodoro 模式（Bear 页累计口径）', () => {
    pomodorosRepo.insert(db, pomoRecord({ status: 'completed', endedAt: '2026-11-29T10:25:00.000Z', actualSeconds: 1500 }))
    pomodorosRepo.insert(db, pomoRecord({ mode: 'stopwatch', status: 'completed', endedAt: '2026-11-29T11:05:00.000Z', actualSeconds: 300 }))
    pomodorosRepo.insert(db, pomoRecord({ status: 'abandoned', abandonReason: 'manual' }))
    pomodorosRepo.insert(db, pomoRecord()) // running 不计
    expect(pomodorosRepo.records(db)).toMatchObject({ totalPomodoros: 1 })
  })

  it('addManual 写入手动补录（completed + 时长换算）', () => {
    const subject = subjectsRepo.create(db, '数学', '#ff0000', 0)
    const id = pomodorosRepo.addManual(db, null, subject.id, 30, new Date('2026-11-29T08:00:00.000Z'))
    const r = pomodorosRepo.byId(db, id)
    expect(r?.status).toBe('completed')
    expect(r?.actualSeconds).toBe(30 * 60)
    expect(r?.subjectId).toBe(subject.id)
  })
})

describe('distractionsRepo', () => {
  it('insert + close 结算时长', () => {
    const id = distractionsRepo.insert(db, distRecord())
    expect(distractionsRepo.listByDay(db, '2026-11-29')[0]?.endedAt).toBeNull()

    distractionsRepo.close(db, id, '2026-11-29T10:03:00.000Z', 120)
    expect(distractionsRepo.listByDay(db, '2026-11-29')[0]).toMatchObject({
      endedAt: '2026-11-29T10:03:00.000Z',
      durationSec: 120
    })
  })

  it('interceptedToday 只统计非误报的 forced', () => {
    distractionsRepo.insert(db, distRecord({ kind: 'forced' }))
    distractionsRepo.insert(db, distRecord({ kind: 'forced', isFalsePositive: true }))
    distractionsRepo.insert(db, distRecord({ kind: 'wander' }))
    distractionsRepo.insert(db, distRecord({ kind: 'forced', dayKey: '2026-11-28' }))

    expect(distractionsRepo.interceptedToday(db, '2026-11-29')).toBe(1)
  })

  it('markFalsePositive + falsePositiveByProcess 按进程聚合', () => {
    const a = distractionsRepo.insert(db, distRecord({ processName: 'game.exe' }))
    distractionsRepo.insert(db, distRecord({ processName: 'game.exe' }))
    distractionsRepo.markFalsePositive(db, a, true)

    expect(distractionsRepo.falsePositiveByProcess(db)).toEqual([{ processName: 'game.exe', count: 1 }])
  })
})

describe('settingsRepo', () => {
  it('首次 load 返回默认值并落库', () => {
    const s = settingsRepo.load(db)
    expect(s).toEqual(defaultSettings())
    // 第二次 load 走已存分支，仍一致
    expect(settingsRepo.load(db)).toEqual(s)
  })

  it('计时四字段钳制：清空串/NaN/越界在 save+load 两侧都归一（回归：引擎可 0/NaN 时长）', () => {
    settingsRepo.save(db, {
      ...defaultSettings(),
      focusMinutes: '' as unknown as number, // v-model.number 清空的真实落库形态
      shortBreakMinutes: 0,
      longBreakMinutes: 999,
      cyclesBeforeLongBreak: Number.NaN
    })
    const s = settingsRepo.load(db)
    expect(s.focusMinutes).toBe(25)
    expect(s.shortBreakMinutes).toBe(1)
    expect(s.longBreakMinutes).toBe(60)
    expect(s.cyclesBeforeLongBreak).toBe(4)
    // 落库 JSON 本身已钳制（备份导出不会再带脏值）
    const raw = JSON.parse(get<{ value: string }>(db, "SELECT value FROM settings WHERE key = 'app'")!.value) as { focusMinutes: number; shortBreakMinutes: number }
    expect(raw.focusMinutes).toBe(25)
    expect(raw.shortBreakMinutes).toBe(1)
  })

  it('save 后 load 合并回读（新字段兜底默认值）', () => {
    settingsRepo.save(db, { ...defaultSettings(), focusMinutes: 33, blacklist: ['game.exe'] })
    const s = settingsRepo.load(db)
    expect(s.focusMinutes).toBe(33)
    expect(s.blacklist).toEqual(['game.exe'])
    expect(s.whitelist).toEqual(defaultSettings().whitelist) // 未改字段保持默认
  })
})

describe('stateRepo（崩溃恢复）', () => {
  it('saveActive / loadActive 往返', () => {
    expect(stateRepo.loadActive(db)).toBeNull()
    stateRepo.saveActive(db, { status: 'focusing', endsAt: 1234567890 })
    expect(stateRepo.loadActive(db)).toEqual({ status: 'focusing', endsAt: 1234567890 })
  })

  it('saveActive(null) 清空活动状态', () => {
    stateRepo.saveActive(db, { status: 'focusing' })
    stateRepo.saveActive(db, null)
    expect(stateRepo.loadActive(db)).toBeNull()
  })
})

describe('webVisitsRepo', () => {
  it('批量插入 / 按天查询 / 计数回环（相对日期，避开 8 天滚动清理窗口）', () => {
    // 硬编码日期会随时间流逝掉进 insertBatch 的 8 天滚动清理而被删，必须用相对当天/昨天的动态 dayKey
    const today = localDayKey()
    const yesterday = localDayKey(new Date(Date.now() - 24 * 60 * 60 * 1000))
    const n = webVisitsRepo.insertBatch(db, [
      { domain: 'bilibili.com', startedAt: today + 'T02:00:00.000Z', durationSec: 600, dayKey: today },
      { domain: 'zhihu.com', startedAt: today + 'T03:00:00.000Z', durationSec: 300, dayKey: today },
      { domain: 'bilibili.com', startedAt: yesterday + 'T09:00:00.000Z', durationSec: 120, dayKey: yesterday }
    ])
    expect(n).toBe(3)
    const day = webVisitsRepo.byDay(db, today)
    expect(day.length).toBe(2)
    expect(day[0]).toMatchObject({ domain: 'bilibili.com', durationSec: 600, dayKey: today })
    expect(webVisitsRepo.countAll(db)).toBe(3)
  })

  it('insertBatch 幂等：重复行（崩溃重发）被 UNIQUE 索引吞掉，返回真实入库数', () => {
    const now = new Date().toISOString()
    const key = localDayKey()
    const batch = [
      { domain: 'a.com', startedAt: now, durationSec: 10, dayKey: key },
      { domain: 'b.com', startedAt: now, durationSec: 20, dayKey: key }
    ]
    expect(webVisitsRepo.insertBatch(db, batch)).toBe(2)
    // 同一批重发：全被 UNIQUE 吞掉
    expect(webVisitsRepo.insertBatch(db, batch)).toBe(0)
    // 部分重复：只有新行入库
    expect(webVisitsRepo.insertBatch(db, [
      { domain: 'b.com', startedAt: now, durationSec: 20, dayKey: key },
      { domain: 'c.com', startedAt: now, durationSec: 30, dayKey: key }
    ])).toBe(1)
    expect(webVisitsRepo.byDay(db, key).length).toBe(3)
  })
  it('insertBatch 滚动清理：写入时清除 8 天前的历史残留数据', () => {
    const oldDate = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000)
    const oldKey = localDayKey(oldDate)
    // 裸 SQL 塞入模拟清理功能上线前的历史残留（insertBatch 自带清理，塞不进旧数据）
    run(db, 'INSERT INTO web_visits (domain, started_at, duration_sec, day_key) VALUES (?, ?, ?, ?)',
      'old.com', oldDate.toISOString(), 5, oldKey)
    expect(webVisitsRepo.byDay(db, oldKey).length).toBe(1)
    // 插入今天的数据触发滚动清理
    webVisitsRepo.insertBatch(db, [
      { domain: 'new.com', startedAt: new Date().toISOString(), durationSec: 6, dayKey: localDayKey() }
    ])
    expect(webVisitsRepo.byDay(db, oldKey).length).toBe(0)
    expect(webVisitsRepo.byDay(db, localDayKey()).length).toBe(1)
  })
})

describe('tasksRepo.listToday 今日堆积回归', () => {
  it('昨日完成的不进今日列表，顺延的未完成仍在', () => {
    const yesterday = addDaysForTest(-1)
    const a = tasksRepo.create(db, { title: '每日单词', repeatRule: 'daily', isToday: true, todayDate: yesterday })
    tasksRepo.complete(db, a.id) // 昨天份完成（并生成明天份）
    const t = tasksRepo.create(db, { title: '昨天没做完的卷子', isToday: true, todayDate: yesterday })
    const todayList = tasksRepo.listToday(db, addDaysForTest(0))
    expect(todayList.find((x) => x.id === a.id)).toBeUndefined() // 历史 done 不堆积
    expect(todayList.find((x) => x.id === t.id)).toBeDefined() // 顺延 active 仍在
  })

  it('今天完成的任务在今日列表显示', () => {
    const b = tasksRepo.create(db, { title: '今天做的题', isToday: true })
    tasksRepo.complete(db, b.id)
    const todayList = tasksRepo.listToday(db, addDaysForTest(0))
    expect(todayList.find((x) => x.id === b.id && x.status === 'done')).toBeDefined()
  })
})

describe('tasksRepo.estimateMinutes 计划用时', () => {
  it('create/update 持久化分钟；不传时为 null', () => {
    const a = tasksRepo.create(db, { title: '英语阅读', estimateMinutes: 45, estimatePomodoros: 2 })
    expect(tasksRepo.byId(db, a.id)?.estimateMinutes).toBe(45)
    tasksRepo.update(db, a.id, { estimateMinutes: 60 })
    expect(tasksRepo.byId(db, a.id)?.estimateMinutes).toBe(60)
    const b = tasksRepo.create(db, { title: '旧数据风格' })
    expect(tasksRepo.byId(db, b.id)?.estimateMinutes).toBeNull()
  })

  it('老库升级自动补 estimate_minutes 列（增量迁移）', () => {
    closeDatabase()
    rmSync(dir, { recursive: true, force: true })
    const legacyDir = mkdtempSync(join(tmpdir(), 'pomocub-legacy-'))
    dir = legacyDir
    mkdirSync(join(legacyDir, 'data'), { recursive: true })
    const legacy = new SqliteDatabase(join(legacyDir, 'data', 'pomocub.db'))
    legacy.exec(
      'CREATE TABLE tasks (id INTEGER PRIMARY KEY AUTOINCREMENT, subject_id INTEGER, title TEXT NOT NULL,' +
        " note TEXT NOT NULL DEFAULT '', priority TEXT NOT NULL DEFAULT 'mid', due_date TEXT," +
        ' estimate_pomodoros INTEGER NOT NULL DEFAULT 1, actual_pomodoros INTEGER NOT NULL DEFAULT 0,' +
        " status TEXT NOT NULL DEFAULT 'active', intercept TEXT NOT NULL DEFAULT 'follow'," +
        " repeat_rule TEXT NOT NULL DEFAULT 'none', is_today INTEGER NOT NULL DEFAULT 0, today_date TEXT," +
        ' sort INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, completed_at TEXT)'
    )
    legacy.run("INSERT INTO tasks (title, estimate_pomodoros, created_at) VALUES ('迁移前任务', 3, '2026-12-01T08:00:00+08:00')")
    legacy.close()
    const migrated = openDatabase(legacyDir)
    const t = tasksRepo.listAll(migrated)[0]
    expect(t.title).toBe('迁移前任务')
    expect(t.estimatePomodoros).toBe(3)
    expect(t.estimateMinutes).toBeNull() // 旧数据回退语义
  })
})

describe('statsRepo.heatmap', () => {
  /** 构造本地时区某小时整的 ISO 时刻（分桶按本地小时，任意时区下结果稳定） */
  function localIso(hour: number, minute = 0): string {
    return new Date(2026, 11, 13, hour, minute, 0).toISOString()
  }

  it('24 小时分桶:completed 计入 done,abandoned 只计 total,running 忽略', () => {
    pomodorosRepo.insert(db, pomoRecord({ startedAt: localIso(14), status: 'completed', endedAt: localIso(14, 25), actualSeconds: 1500 }))
    pomodorosRepo.insert(db, pomoRecord({ startedAt: localIso(14, 30), status: 'abandoned' }))
    pomodorosRepo.insert(db, pomoRecord({ startedAt: localIso(22), status: 'completed', endedAt: localIso(22, 25), actualSeconds: 1500 }))
    pomodorosRepo.insert(db, pomoRecord({ startedAt: localIso(22, 30), status: 'completed', endedAt: localIso(22, 55), actualSeconds: 1500 }))
    pomodorosRepo.insert(db, pomoRecord({ startedAt: localIso(23) })) // running 不计

    const s = statsRepo.heatmap(db)
    expect(s.byHour[14]).toMatchObject({ done: 1, total: 2 })
    expect(s.byHour[22]).toMatchObject({ done: 2, total: 2 })
    expect(s.totalDone).toBe(3)
    expect(s.bestHour).toBe(22)
    expect(s.byHour[23].total).toBe(0)
  })

  it('走神来源 Top5:剔除误报,按次数再按时长排序,计入对应小时', () => {
    distractionsRepo.insert(db, distRecord({ processName: 'game.exe', startedAt: localIso(14, 5), durationSec: 60 }))
    distractionsRepo.insert(db, distRecord({ processName: 'game.exe', startedAt: localIso(15, 5), durationSec: 60 }))
    distractionsRepo.insert(db, distRecord({ processName: 'game.exe', startedAt: localIso(14, 6), durationSec: 999, isFalsePositive: true }))
    distractionsRepo.insert(db, distRecord({ processName: 'weixin.exe', startedAt: localIso(20, 5), durationSec: 30 }))
    distractionsRepo.insert(db, distRecord({ processName: 'weixin.exe', startedAt: localIso(20, 9), durationSec: 30 }))

    const s = statsRepo.heatmap(db)
    expect(s.topSources).toEqual([
      { process: 'game.exe', count: 2, sec: 120 },
      { process: 'weixin.exe', count: 2, sec: 60 }
    ])
    expect(s.byHour[14].distractCount).toBe(1)
    expect(s.byHour[14].distractSec).toBe(60)
    expect(s.byHour[15].distractCount).toBe(1)
    expect(s.byHour[20].distractCount).toBe(2)
    expect(s.totalDistractSec).toBe(180)
  })

  it('空库:全零与 bestHour=null', () => {
    const s = statsRepo.heatmap(db)
    expect(s.byHour).toHaveLength(24)
    expect(s.byHour.every((h) => h.done === 0 && h.total === 0)).toBe(true)
    expect(s.bestHour).toBeNull()
    expect(s.topSources).toEqual([])
  })
})


describe('速记仓储 notesRepo', () => {
  it('add 返回自增 id，listByPomodoro 按 id 升序返回该条番茄的速记', () => {
    const a = notesRepo.add(db, 1, '第一想法')
    const b = notesRepo.add(db, 1, '第二想法')
    notesRepo.add(db, 2, '别的番茄的速记')
    expect(b).toBeGreaterThan(a)
    const list = notesRepo.listByPomodoro(db, 1)
    expect(list.map((n) => n.content)).toEqual(['第一想法', '第二想法'])
    expect(list[0].pomodoroId).toBe(1)
    expect(list[0].createdAt).toBeTruthy()
  })

  it('pomodoroId 传 null 也能落库（没有进行中番茄时记的速记）', () => {
    const id = notesRepo.add(db, null, '游离速记')
    expect(id).toBeGreaterThan(0)
    const row = get<{ pomodoro_id: number | null; content: string }>(
      db,
      'SELECT pomodoro_id, content FROM quick_notes WHERE id = ?',
      id
    )
    expect(row).toEqual({ pomodoro_id: null, content: '游离速记' })
  })

  it('remove 删掉已有速记返回 true，回读列表里不再出现', () => {
    const id = notesRepo.add(db, 3, '待删除')
    notesRepo.add(db, 3, '要保留')
    expect(notesRepo.remove(db, id)).toBe(true)
    expect(notesRepo.listByPomodoro(db, 3).map((n) => n.content)).toEqual(['要保留'])
  })

  it('remove 不存在的 id 返回 false 且不抛错、不影响其他速记', () => {
    const keep = notesRepo.add(db, 4, '别动我')
    expect(notesRepo.remove(db, 999999)).toBe(false)
    expect(notesRepo.remove(db, keep + 1)).toBe(false)
    expect(notesRepo.listByPomodoro(db, 4)).toHaveLength(1)
  })

  it('listRecent 按时间倒序返回，limit 生效', () => {
    const day = '2026-12-30'
    const pomoId = pomodorosRepo.insert(db, pomoRecord({ dayKey: day, subjectId: 9 }))
    const a = notesRepo.add(db, pomoId, '回看甲')
    const b = notesRepo.add(db, pomoId, '回看乙')
    const c = notesRepo.add(db, pomoId, '回看丙')
    const list = notesRepo.listRecent(db, 2)
    expect(list.map((n) => n.id)).toEqual([c, b])
    expect(list.map((n) => n.content)).toEqual(['回看丙', '回看乙'])
    expect(notesRepo.listRecent(db, 50).some((n) => n.id === a)).toBe(true)
  })

  it('listRecent 通过 LEFT JOIN 带出番茄的 dayKey 与 subjectId', () => {
    const pomoId = pomodorosRepo.insert(db, pomoRecord({ dayKey: '2026-12-28', subjectId: 7 }))
    const id = notesRepo.add(db, pomoId, '带日期科目')
    const row = notesRepo.listRecent(db, 50).find((n) => n.id === id)
    expect(row).toMatchObject({ content: '带日期科目', pomodoroId: pomoId, dayKey: '2026-12-28', subjectId: 7 })
  })

  it('listRecent 不丢没挂番茄的速记（pomodoroId/dayKey/subjectId 全为 null）', () => {
    const id = notesRepo.add(db, null, '游离回看')
    const row = notesRepo.listRecent(db, 50).find((n) => n.id === id)
    expect(row).toBeDefined()
    expect(row!.pomodoroId).toBeNull()
    expect(row!.dayKey).toBeNull()
    expect(row!.subjectId).toBeNull()
  })

  it('remove 只删指定那条，同番茄的其他速记与别的番茄的速记都保留', () => {
    const x = notesRepo.add(db, 5, 'x')
    const y = notesRepo.add(db, 5, 'y')
    notesRepo.add(db, 6, 'z')
    expect(notesRepo.remove(db, x)).toBe(true)
    expect(notesRepo.listByPomodoro(db, 5).map((n) => n.content)).toEqual(['y'])
    expect(notesRepo.listByPomodoro(db, 6).map((n) => n.content)).toEqual(['z'])
    expect(notesRepo.remove(db, y)).toBe(true)
    expect(notesRepo.listByPomodoro(db, 5)).toEqual([])
  })
})
