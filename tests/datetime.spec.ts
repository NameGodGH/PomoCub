/**
 * 本地时间格式化测试（导出文件名 / CSV 时间列）
 *
 * 断言不写死东八区结果：CI 可能跑在 UTC，期望值一律用同一套本地 getter 现算，
 * 这样测的是「格式与本地时区换算」，而不是「这台机器的时区」。
 */
import { describe, expect, it } from 'vitest'
import { localDateTime, localStamp } from '../src/shared/types'

const expectLocal = (d: Date): string => {
  const p = (n: number): string => String(n).padStart(2, '0')
  return (
    `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ` +
    `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
  )
}

describe('localDateTime', () => {
  it('UTC ISO 串按本地时区换算（不是照抄 UTC 数字）', () => {
    const iso = '2026-12-27T00:30:05.000Z'
    const d = new Date(iso)
    expect(localDateTime(iso)).toBe(expectLocal(d))
    expect(localDateTime(iso)).toHaveLength(19)
  })

  it('Date 对象直接可用', () => {
    const d = new Date('2026-03-09T12:00:00.000Z')
    expect(localDateTime(d)).toBe(expectLocal(d))
  })

  it('空值与空串（未结束的番茄/未完成的截止）返回空串', () => {
    expect(localDateTime(null)).toBe('')
    expect(localDateTime(undefined)).toBe('')
    expect(localDateTime('')).toBe('')
  })

  it('无法解析的字符串原样返回，不产生 Invalid Date', () => {
    expect(localDateTime('t1')).toBe('t1')
    expect(localDateTime('not-a-date')).toBe('not-a-date')
  })

  it('补零：一位数的月/日/时/分/秒都占两位', () => {
    const d = new Date(2026, 0, 5, 3, 4, 9)
    expect(localDateTime(d)).toBe('2026-01-05 03:04:09')
  })
})

describe('localStamp', () => {
  it('文件名用的 YYYYMMDD-HHmmss 形状', () => {
    const d = new Date(2026, 11, 27, 8, 5, 3)
    expect(localStamp(d)).toBe('20261227-080503')
  })


  it('传入非法日期时回退到当前时间，不抛错也不返回 NaN', () => {
    const out = localStamp(new Date('bogus'))
    expect(out).toMatch(/^\d{8}-\d{6}$/)
  })
})
