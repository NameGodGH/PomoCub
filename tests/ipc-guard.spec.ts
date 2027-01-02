/**
 * IPC 入参兜底测试（src/shared/ipc-guard.ts）
 *
 * 这些值全部来自渲染层，属于不可信输入：非法 id 一旦进 SQL 绑定，轻则查询报错，
 * 重则让渲染层 Promise.all 整体 reject（统计页整块空白）。
 */
import { describe, expect, it } from 'vitest'
import { clampInt, positiveIntOrNull } from '../src/shared/ipc-guard'

describe('positiveIntOrNull', () => {
  it('接受正整数与数字字符串', () => {
    expect(positiveIntOrNull(7)).toBe(7)
    expect(positiveIntOrNull('42')).toBe(42)
    expect(positiveIntOrNull(' 12 ')).toBe(12)
    expect(positiveIntOrNull('1e3')).toBe(1000)
  })

  it('小数截断后仍为正才接受', () => {
    expect(positiveIntOrNull(3.9)).toBe(3)
    expect(positiveIntOrNull('2.7')).toBe(2)
    expect(positiveIntOrNull(0.4)).toBeNull()
  })

  it('0 与负数一律拒绝（避免误伤全表）', () => {
    expect(positiveIntOrNull(0)).toBeNull()
    expect(positiveIntOrNull(-3)).toBeNull()
    expect(positiveIntOrNull('-1')).toBeNull()
  })

  it('非数字与空值一律拒绝', () => {
    expect(positiveIntOrNull(null)).toBeNull()
    expect(positiveIntOrNull(undefined)).toBeNull()
    expect(positiveIntOrNull('')).toBeNull()
    expect(positiveIntOrNull('   ')).toBeNull()
    expect(positiveIntOrNull('abc')).toBeNull()
    expect(positiveIntOrNull(Number.NaN)).toBeNull()
    expect(positiveIntOrNull(Number.POSITIVE_INFINITY)).toBeNull()
    expect(positiveIntOrNull({})).toBeNull()
    expect(positiveIntOrNull([])).toBeNull()
    expect(positiveIntOrNull(true)).toBeNull()
  })
})

describe('clampInt', () => {
  it('区间内原样返回，小数截断', () => {
    expect(clampInt(7, 1, 365, 7)).toBe(7)
    expect(clampInt('30', 1, 365, 7)).toBe(30)
    expect(clampInt(2.9, 1, 365, 7)).toBe(2)
  })

  it('越界夹到边界', () => {
    expect(clampInt(0, 1, 365, 7)).toBe(1)
    expect(clampInt(-5, 1, 365, 7)).toBe(1)
    expect(clampInt(9999, 1, 365, 7)).toBe(365)
    expect(clampInt(0, 1, 200, 50)).toBe(1)
  })

  it('非法值退回 fallback', () => {
    expect(clampInt(undefined, 1, 365, 7)).toBe(7)
    expect(clampInt(null, 1, 200, 50)).toBe(50)
    expect(clampInt('abc', 1, 365, 7)).toBe(7)
    expect(clampInt(Number.NaN, 1, 365, 7)).toBe(7)
    expect(clampInt({}, 1, 365, 7)).toBe(7)
  })
})
