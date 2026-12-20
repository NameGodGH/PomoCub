import { describe, it, expect } from 'vitest'
import { floatRestorePosition } from '../src/main/float-position'

const SIZE = { width: 252, height: 188 }
const FALLBACK = { x: 1000, y: 16 }
// 主屏 1920x1080 @ (0,0) + 副屏 1920x1080 @ (-1920,0)
const DISPLAYS = [
  { x: 0, y: 0, width: 1920, height: 1080 },
  { x: -1920, y: 0, width: 1920, height: 1080 }
]

describe('floatRestorePosition', () => {
  it('保存位置在主屏内：原样沿用', () => {
    const pos = floatRestorePosition({ x: 500, y: 300 }, DISPLAYS, SIZE, FALLBACK)
    expect(pos).toEqual({ x: 500, y: 300 })
  })

  it('保存位置在副屏内（负坐标）：原样沿用', () => {
    const pos = floatRestorePosition({ x: -1800, y: 200 }, DISPLAYS, SIZE, FALLBACK)
    expect(pos).toEqual({ x: -1800, y: 200 })
  })

  it('保存位置与屏幕部分相交（一个像素）：沿用', () => {
    const pos = floatRestorePosition({ x: 1900, y: 500 }, DISPLAYS, SIZE, FALLBACK)
    expect(pos).toEqual({ x: 1900, y: 500 })
  })

  it('保存位置完全落在屏外（右侧超出）：回默认角落', () => {
    const pos = floatRestorePosition({ x: 5000, y: 300 }, DISPLAYS, SIZE, FALLBACK)
    expect(pos).toEqual(FALLBACK)
  })

  it('保存位置完全落在屏外（负方向超出）：回默认角落', () => {
    const pos = floatRestorePosition({ x: -5000, y: 300 }, DISPLAYS, SIZE, FALLBACK)
    expect(pos).toEqual(FALLBACK)
  })

  it('保存位置纵向屏外：回默认角落', () => {
    const pos = floatRestorePosition({ x: 500, y: 5000 }, DISPLAYS, SIZE, FALLBACK)
    expect(pos).toEqual(FALLBACK)
  })

  it('没有保存位置：回默认角落', () => {
    const pos = floatRestorePosition(undefined, DISPLAYS, SIZE, FALLBACK)
    expect(pos).toEqual(FALLBACK)
  })

  it('显示器列表为空：回默认角落', () => {
    const pos = floatRestorePosition({ x: 500, y: 300 }, [], SIZE, FALLBACK)
    expect(pos).toEqual(FALLBACK)
  })
})
