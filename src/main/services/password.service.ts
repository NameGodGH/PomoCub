/**
 * password.service.ts —— 自律密码（学生给自己上的小锁，防的是三分钟冲动）
 * 本机单用户场景：SHA-256 落库，不存明文；验证用恒定时间比较。
 */
import { createHash, timingSafeEqual } from 'node:crypto'

/** 明文 → sha256 hex（空串/非串返回空串，表示未设置） */
export function hashPassword(pw: string): string {
  if (typeof pw !== 'string' || pw.length === 0) return ''
  return createHash('sha256').update(pw, 'utf8').digest('hex')
}

/** 校验：输入哈希后与库中哈希恒定时间比较；库中无哈希一律 false */
export function verifyPassword(pw: string, storedHash: string): boolean {
  if (typeof pw !== 'string' || typeof storedHash !== 'string' || storedHash.length === 0) return false
  const a = Buffer.from(hashPassword(pw), 'hex')
  const b = Buffer.from(storedHash, 'hex')
  return a.length === b.length && timingSafeEqual(a, b)
}
