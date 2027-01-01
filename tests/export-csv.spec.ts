/**
 * CSV 导出格式化测试
 */
import { describe, expect, it } from 'vitest'
import { csvEscape, toCsv, pomodorosToCsv, tasksToCsv, multiSectionCsv, distractionsToCsv } from '../src/shared/export-csv'
import type { DistractionRecord, PomodoroRecord, Subject, Task } from '../src/shared/types'
import { localDateTime } from '../src/shared/types'

describe('csvEscape', () => {
  it('普通值原样输出', () => {
    expect(csvEscape('abc')).toBe('abc')
    expect(csvEscape(25)).toBe('25')
    expect(csvEscape(null)).toBe('')
    expect(csvEscape(undefined)).toBe('')
  })
  it('含逗号加引号', () => {
    expect(csvEscape('a,b')).toBe('"a,b"')
  })
  it('内部引号翻倍', () => {
    expect(csvEscape('他说"加油"')).toBe('"他说""加油"""')
  })
  it('含换行加引号', () => {
    expect(csvEscape('l1\nl2')).toBe('"l1\nl2"')
  })
  it('公式注入防护：= + - @ 开头文本前置单引号，纯数字不转', () => {
    expect(csvEscape('=1+1')).toBe("'=1+1")
    expect(csvEscape('+2-3')).toBe("'+2-3")
    expect(csvEscape('@SUM(A1)')).toBe("'@SUM(A1)")
    expect(csvEscape('-挂机刷视频')).toBe("'-挂机刷视频")
    expect(csvEscape('-5')).toBe('-5')
    expect(csvEscape('25')).toBe('25')
  })
})

describe('toCsv', () => {
  it('表头+行，CRLF 行尾', () => {
    expect(toCsv(['a', 'b'], [[1, 2], [3, 4]])).toBe('a,b\r\n1,2\r\n3,4\r\n')
  })
})

describe('pomodorosToCsv', () => {
  it('包含表头与转义后的放弃原因', () => {
    const rec: PomodoroRecord = {
      id: 1, taskId: null, subjectId: null, mode: 'pomodoro', discipline: 'lenient',
      guardMode: 'gentle', dayKey: '2026-12-05', startedAt: 't1', endedAt: 't2',
      plannedMinutes: 25, actualSeconds: 1500, status: 'abandoned',
      pauseCount: 1, abandonReason: '被喊,去吃饭', taskSwitched: false, isManual: false
    }
    const csv = pomodorosToCsv([rec])
    expect(csv.startsWith('日期,开始时间')).toBe(true)
    expect(csv).toContain('"被喊,去吃饭"')
  })
})

describe('tasksToCsv', () => {
  it('科目名映射与状态中文', () => {
    const t: Task = {
      id: 1, subjectId: 7, title: '数学卷子', note: '', priority: 'high', dueDate: null,
      estimatePomodoros: 2, estimateMinutes: null, actualPomodoros: 1, status: 'done', intercept: 'follow',
      repeatRule: 'none', isToday: true, todayDate: '2026-12-05', sort: 0,
      createdAt: 'c', completedAt: 'd'
    }
    const csv = tasksToCsv([t], [{ id: 7, name: '数学', color: '#fff', sort: 0 }])
    expect(csv).toContain('数学卷子')
    expect(csv).toContain('数学')
    expect(csv).toContain('已完成')
  })
})


describe('时间列本地化（v0.3.2）', () => {
  it('番茄起止时间按本地时区输出，不再是 UTC ISO 原文', () => {
    const iso = '2026-12-27T00:30:05.000Z'
    const rec: PomodoroRecord = {
      id: 1, taskId: null, subjectId: null, mode: 'pomodoro', discipline: 'lenient',
      guardMode: 'gentle', dayKey: '2026-12-27', startedAt: iso, endedAt: iso,
      plannedMinutes: 25, actualSeconds: 1500, status: 'completed',
      pauseCount: 0, abandonReason: '', taskSwitched: false, isManual: false
    }
    const csv = pomodorosToCsv([rec])
    expect(csv).not.toContain('T00:30:05')
    expect(csv).toContain(localDateTime(iso))
  })

  it('任务的创建/完成时间同样本地化', () => {
    const iso = '2026-12-27T01:02:03.000Z'
    const t: Task = {
      id: 1, subjectId: null, title: '背单词', note: '', priority: 'mid', dueDate: null,
      estimatePomodoros: 1, estimateMinutes: null, actualPomodoros: 1, status: 'done', intercept: 'follow',
      repeatRule: 'none', isToday: false, todayDate: null, sort: 0,
      createdAt: iso, completedAt: iso
    }
    const csv = tasksToCsv([t], [])
    expect(csv).not.toContain('T01:02:03')
    expect(csv).toContain(localDateTime(iso))
  })
})


describe('番茄记录的名称列（v0.3.2）', () => {
  const rec: PomodoroRecord = {
    id: 1, taskId: 3, subjectId: 7, mode: 'pomodoro', discipline: 'lenient',
    guardMode: 'gentle', dayKey: '2026-12-27', startedAt: '2026-12-27T00:00:00.000Z', endedAt: null,
    plannedMinutes: 25, actualSeconds: 1500, status: 'completed',
    pauseCount: 0, abandonReason: '', taskSwitched: false, isManual: false
  }
  const subjects: Subject[] = [{ id: 7, name: '数学', color: '#fff', sort: 0 }]
  const tasks: Task[] = [{
    id: 3, subjectId: 7, title: '圆锥曲线专项', note: '', priority: 'high', dueDate: null,
    estimatePomodoros: 2, estimateMinutes: null, actualPomodoros: 1, status: 'active', intercept: 'follow',
    repeatRule: 'none', isToday: true, todayDate: '2026-12-27', sort: 0,
    createdAt: '2026-12-27T00:00:00.000Z', completedAt: null
  }]

  it('表头含「任务/科目」名称列，且 ID 列保留在名称之后', () => {
    const header = pomodorosToCsv([rec], subjects, tasks).split('\r\n')[0]
    expect(header).toBe('日期,开始时间,结束时间,任务,科目,任务ID,科目ID,模式,自律,拦截档位,计划分钟,实际秒,状态,暂停次数,放弃原因,补记')
  })

  it('名称按 ID 映射，行内顺序与表头一致', () => {
    const row = pomodorosToCsv([rec], subjects, tasks).split('\r\n')[1].split(',')
    expect(row[3]).toBe('圆锥曲线专项')
    expect(row[4]).toBe('数学')
    expect(row[5]).toBe('3')
    expect(row[6]).toBe('7')
  })

  it('ID 在清单里找不到时名称留空，不抛错', () => {
    const row = pomodorosToCsv([rec], [], []).split('\r\n')[1].split(',')
    expect(row[3]).toBe('')
    expect(row[4]).toBe('')
    expect(row[5]).toBe('3')
  })

  it('未关联任务/科目的番茄（补记）名称为空', () => {
    const row = pomodorosToCsv([{ ...rec, taskId: null, subjectId: null }], subjects, tasks).split('\r\n')[1].split(',')
    expect(row[3]).toBe('')
    expect(row[4]).toBe('')
    expect(row[5]).toBe('')
    expect(row[6]).toBe('')
  })
})

describe('distractionsToCsv（分心记录）', () => {
  const base = (over: Partial<DistractionRecord>): DistractionRecord => ({
    id: 1, pomodoroId: null, processName: 'WeChat.exe', windowTitle: '微信',
    dayKey: '2026-12-28', startedAt: '2026-12-28T02:00:00.000Z', endedAt: null,
    durationSec: 42, kind: 'wander', isFalsePositive: false, ...over
  })
  const subs: Subject[] = [
    { id: 7, name: '数学', color: '#E85D4C', sort: 0 },
    { id: 8, name: '物理', color: '#4C8DE8', sort: 1 }
  ]
  const poms = [
    { id: 100, subjectId: 7 },
    { id: 101, subjectId: null }
  ]

  it('表头含「科目」，且排在「番茄ID」之前', () => {
    const head = distractionsToCsv([]).split('\r\n')[0]
    const cells = head.split(',')
    expect(cells).toContain('科目')
    expect(cells.indexOf('科目')).toBe(cells.indexOf('番茄ID') - 1)
  })

  it('按 番茄ID → 番茄 → 科目 带出科目名', () => {
    const csv = distractionsToCsv([base({ pomodoroId: 100 })], subs, poms)
    const row = csv.split('\r\n')[1].split(',')
    expect(row).toContain('数学')
    expect(row[row.length - 1]).toBe('100')
  })

  it('番茄无科目 / 番茄ID 为空时，科目列留空但其余列照常', () => {
    const csv = distractionsToCsv([base({ id: 1, pomodoroId: 101 }), base({ id: 2, pomodoroId: null })], subs, poms)
    const rows = csv.split('\r\n').slice(1, 3)
    expect(rows[0].split(',')[7]).toBe('')
    expect(rows[1].split(',')[7]).toBe('')
    expect(rows[0]).toContain('WeChat.exe')
    expect(rows[1].split(',')[8]).toBe('')
  })

  it('不传科目/番茄清单时不抛错，科目留空（老调用点兼容）', () => {
    const csv = distractionsToCsv([base({ pomodoroId: 100 })])
    const row = csv.split('\r\n')[1].split(',')
    expect(row[7]).toBe('')
    expect(row).toContain('100')
  })
})

describe('枚举列本地化（v0.3.2）', () => {
  const pomo = (over: Partial<PomodoroRecord>): PomodoroRecord => ({
    id: 1, taskId: null, subjectId: null, mode: 'pomodoro', discipline: 'lenient',
    guardMode: 'gentle', dayKey: '2026-12-28', startedAt: '2026-12-28T02:00:00.000Z', endedAt: null,
    plannedMinutes: 25, actualSeconds: 1500, status: 'completed',
    pauseCount: 0, abandonReason: '', taskSwitched: false, isManual: false, ...over
  })

  it('番茄表的模式/自律/拦截/状态四列都出中文', () => {
    const csv = pomodorosToCsv([pomo({ mode: 'stopwatch', discipline: 'strict', guardMode: 'strict', status: 'abandoned' })])
    expect(csv).toContain('正计时')
    expect(csv).toContain('严格')
    expect(csv).toContain('强拦截')
    expect(csv).toContain('已放弃')
    for (const raw of ['stopwatch', 'strict', 'abandoned']) expect(csv).not.toContain(raw)
  })

  it('分心表的类型列出中文', () => {
    const csv = distractionsToCsv([{
      id: 1, pomodoroId: null, processName: 'WeChat.exe', windowTitle: '微信',
      dayKey: '2026-12-28', startedAt: '2026-12-28T02:00:00.000Z', endedAt: null,
      durationSec: 42, kind: 'forced', isFalsePositive: false
    }])
    expect(csv).toContain('强行分心')
    expect(csv).not.toContain('forced')
  })

  it('任务表优先级列出中文', () => {
    const csv = tasksToCsv([{
      id: 1, subjectId: null, title: '背单词', note: '', priority: 'low', dueDate: null,
      estimatePomodoros: 1, estimateMinutes: null, actualPomodoros: 0, status: 'active', intercept: 'follow',
      repeatRule: 'none', isToday: false, todayDate: null, sort: 0,
      createdAt: '2026-12-28T02:00:00.000Z', completedAt: null
    }], [])
    expect(csv).toContain('低')
    expect(csv).not.toContain('low')
  })

  it('未知枚举值原样输出，不弄成空白', () => {
    const csv = pomodorosToCsv([pomo({ mode: 'futureMode' as never })])
    expect(csv).toContain('futureMode')
  })
})

describe('multiSectionCsv', () => {
  it('段标题 + 空行分隔', () => {
    const out = multiSectionCsv([
      { title: '番茄记录', csv: 'a\r\n1\r\n' },
      { title: '任务', csv: 'b\r\n2\r\n' }
    ])
    expect(out).toContain('# 番茄记录')
    expect(out).toContain('# 任务')
  })
})
