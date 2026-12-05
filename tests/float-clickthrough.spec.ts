import { describe, expect, it } from 'vitest'
import { resolveClickThroughMode } from '../src/shared/float-clickthrough'

describe('resolveClickThroughMode', () => {
  it('鼠标移入 → 恢复可点', () => {
    expect(resolveClickThroughMode('pointer-move')).toBe('interactive')
  })
  it('鼠标移出 → 重新穿透', () => {
    expect(resolveClickThroughMode('pointer-leave')).toBe('passthrough')
  })
  it('功能开启 → 默认穿透（不挡课件）', () => {
    expect(resolveClickThroughMode('feature-on')).toBe('passthrough')
  })
  it('功能关闭 → 恢复可点', () => {
    expect(resolveClickThroughMode('feature-off')).toBe('interactive')
  })
})
