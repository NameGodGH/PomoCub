import { describe, expect, it } from 'vitest'
import { hashPassword, verifyPassword } from '../src/main/services/password.service'

describe('hashPassword', () => {
  it('相同输入得到相同哈希', () => {
    expect(hashPassword('bear123')).toBe(hashPassword('bear123'))
  })
  it('不同输入哈希不同', () => {
    expect(hashPassword('bear123')).not.toBe(hashPassword('bear124'))
  })
  it('输出 64 位 hex', () => {
    expect(hashPassword('x')).toMatch(/^[0-9a-f]{64}$/)
  })
  it('空输入返回空串（表示未设置）', () => {
    expect(hashPassword('')).toBe('')
  })
})

describe('verifyPassword', () => {
  const h = hashPassword('gaokao2027')
  it('正确密码通过', () => {
    expect(verifyPassword('gaokao2027', h)).toBe(true)
  })
  it('错误密码拒绝', () => {
    expect(verifyPassword('gaokao2026', h)).toBe(false)
    expect(verifyPassword('', h)).toBe(false)
  })
  it('库中无哈希一律拒绝', () => {
    expect(verifyPassword('anything', '')).toBe(false)
  })
  it('非串输入安全拒绝', () => {
    expect(verifyPassword(undefined as unknown as string, h)).toBe(false)
  })
})
