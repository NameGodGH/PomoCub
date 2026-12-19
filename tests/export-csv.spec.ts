/**
 * CSV 导出格式化测试
 */
import { describe, expect, it } from 'vitest'
import { csvEscape, toCsv, pomodorosToCsv, tasksToCsv, multiSectionCsv } from '../src/shared/export-csv'
import type { PomodoroRecord, Task } from '../src/shared/types'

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
