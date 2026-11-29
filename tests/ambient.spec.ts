import { describe, expect, it } from 'vitest'
import {
  AMBIENT_TYPES,
  clampVolume,
  loadAmbientPrefs,
  saveAmbientPrefs,
  DEFAULT_AMBIENT_PREFS,
} from '../src/renderer/src/services/ambient-core'

function memStorage(): { get: Map<string, string>; getItem(k: string): string | null; setItem(k: string, v: string): void } {
  const get = new Map<string, string>()
  return { get, getItem: (k) => get.get(k) ?? null, setItem: (k, v) => void get.set(k, v) }
}

describe('clampVolume', () => {
  it('钳制到 0..1', () => {
    expect(clampVolume(-0.5)).toBe(0)
    expect(clampVolume(1.7)).toBe(1)
    expect(clampVolume(0.5)).toBe(0.5)
  })
  it('保留两位精度', () => {
    expect(clampVolume(0.3333)).toBe(0.33)
  })
  it('非数字回退 0.5', () => {
    expect(clampVolume(Number.NaN)).toBe(0.5)
    expect(clampVolume(Infinity)).toBe(0.5)
  })
})

describe('ambient prefs', () => {
  it('无存储时回默认值', () => {
    const st = memStorage()
    expect(loadAmbientPrefs(st)).toEqual(DEFAULT_AMBIENT_PREFS)
  })
  it('存取往返', () => {
    const st = memStorage()
    saveAmbientPrefs(st, { type: 'pink', volume: 0.8 })
    expect(loadAmbientPrefs(st)).toEqual({ type: 'pink', volume: 0.8 })
  })
  it('未知音色回退默认', () => {
    const st = memStorage()
    st.setItem('pomocub.ambient', JSON.stringify({ type: 'laser', volume: 0.4 }))
    expect(loadAmbientPrefs(st).type).toBe(DEFAULT_AMBIENT_PREFS.type)
  })
  it('损坏 JSON 回默认值且不抛异常', () => {
    const st = memStorage()
    st.setItem('pomocub.ambient', '{oops')
    expect(loadAmbientPrefs(st)).toEqual(DEFAULT_AMBIENT_PREFS)
  })
  it('音量越界存入时钳制', () => {
    const st = memStorage()
    saveAmbientPrefs(st, { type: 'rain', volume: 42 })
    expect(loadAmbientPrefs(st).volume).toBe(1)
  })
  it('音色表包含四种且标签齐全', () => {
    expect(AMBIENT_TYPES).toEqual(['rain', 'white', 'pink', 'brown'])
  })
})
