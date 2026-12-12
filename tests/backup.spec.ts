/**
 * 备份格式与校验单元测试
 */
import { describe, expect, it } from 'vitest'
import { backupFileName, BACKUP_SCHEMA, validateBackup } from '../src/shared/backup'

const good = {
  app: 'pomocub',
  schema: 1,
  exportedAt: '2026-12-05T10:00:00.000Z',
  counts: { subjects: 1 },
  settings: { focusMinutes: 30 },
  subjects: [{ id: 1, name: '数学', color: '#e85d4c', sort: 0 }],
  tasks: [],
  pomodoros: [],
  distractions: [],
  quickNotes: []
}

describe('validateBackup', () => {
  it('合法备份原样通过（类型收窄）', () => {
    const p = validateBackup(good)
    expect(p.app).toBe('pomocub')
    expect(p.subjects).toHaveLength(1)
    expect(p.settings).toEqual({ focusMinutes: 30 })
    expect(p.quickNotes).toEqual([])
  })

  it('不是 JSON 对象 → 中文报错', () => {
    expect(() => validateBackup('hello')).toThrow('JSON')
    expect(() => validateBackup([1, 2])).toThrow('JSON')
    expect(() => validateBackup(null)).toThrow('JSON')
  })

  it('缺 app 标识 / 不是本应用的备份', () => {
    expect(() => validateBackup({ ...good, app: 'other' })).toThrow('app')
    const { app, ...rest } = good
    expect(() => validateBackup(rest)).toThrow('app')
  })

  it('schema 过新拒绝', () => {
    expect(() => validateBackup({ ...good, schema: BACKUP_SCHEMA + 1 })).toThrow('升级')
  })

  it('缺数据段拒绝', () => {
    const { tasks, ...rest } = good
    expect(() => validateBackup(rest)).toThrow('tasks')
  })

  it('缺设置段拒绝', () => {
    const { settings, ...rest } = good
    expect(() => validateBackup(rest)).toThrow('设置')
  })

  it('schema 2 备份必须带 reviews 段，带则原样通过', () => {
    const withReviews = { ...good, schema: BACKUP_SCHEMA, reviews: [{ id: 1, title: '背单词', stage: 1 }] }
    const p = validateBackup(withReviews)
    expect(p.reviews).toHaveLength(1)
    expect(() => validateBackup({ ...withReviews, reviews: 'x' })).toThrow('reviews')
    const { reviews, ...noReviews } = withReviews
    expect(() => validateBackup(noReviews)).toThrow('reviews')
  })

  it('schema 1 旧备份无 reviews 兜底为空数组', () => {
    const p = validateBackup(good)
    expect(p.reviews).toEqual([])
  })

  it('counts 缺失容忍为空对象', () => {
    const { counts, ...rest } = good
    const p = validateBackup(rest)
    expect(p.counts).toEqual({})
  })
})

describe('backupFileName', () => {
  it('格式为 pomocub-备份-<day>', () => {
    expect(backupFileName('2026-12-05')).toBe('pomocub-备份-2026-12-05')
  })
})
