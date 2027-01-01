/**
 * 科目名规范化测试（create / rename 共用同一套校验）
 */
import { describe, expect, it } from 'vitest'
import { SUBJECT_NAME_MAX, normalizeSubjectName } from '../src/shared/types'

describe('normalizeSubjectName', () => {
  it('去掉首尾空格', () => {
    expect(normalizeSubjectName('  数学  ')).toBe('数学')
  })

  it('折叠中间连续空白为单个空格', () => {
    expect(normalizeSubjectName('物理\t\n  选修')).toBe('物理 选修')
  })

  it('空串与纯空白返回 null', () => {
    expect(normalizeSubjectName('')).toBeNull()
    expect(normalizeSubjectName('   \t\n ')).toBeNull()
  })

  it('非字符串返回 null（IPC 入参不可信）', () => {
    expect(normalizeSubjectName(null)).toBeNull()
    expect(normalizeSubjectName(undefined)).toBeNull()
    expect(normalizeSubjectName(123)).toBeNull()
    expect(normalizeSubjectName({})).toBeNull()
  })

  it('超长名字截断到上限', () => {
    const long = '数'.repeat(SUBJECT_NAME_MAX + 16)
    expect(normalizeSubjectName(long)).toHaveLength(SUBJECT_NAME_MAX)
  })

  it('中文标点与中英混排原样保留', () => {
    expect(normalizeSubjectName('英语·听力')).toBe('英语·听力')
    expect(normalizeSubjectName('Math 选修2')).toBe('Math 选修2')
  })
})
