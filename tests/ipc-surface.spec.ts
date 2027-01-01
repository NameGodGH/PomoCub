/**
 * IPC 通道三层一致性（静态检查）
 *
 * 历史坑：新增/删除 channel 时容易只改一处 —— 主进程注册了但 preload 白名单没加（运行时
 * "channel not allowed"），或白名单留着但主进程已删（调用必失败，且没人发现）。这组断言把
 * 三份源码放在一起对账，避免再靠人肉 grep。
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = process.cwd()
const read = (p: string): string => readFileSync(join(root, p), 'utf8')

const ipcSrc = read('src/main/ipc.ts')
const preloadSrc = read('src/preload/index.ts')
const apiSrc = read('src/renderer/src/api.ts')

/** 主进程 ipcMain.handle 注册的通道 */
function handledChannels(src: string): string[] {
  return [...src.matchAll(/ipcMain\.handle\(\s*'([^']+)'/g)].map((m) => m[1])
}

/** preload 的 INVOKE_ALLOWED 白名单 */
function allowedChannels(src: string): string[] {
  const block = src.match(/const INVOKE_ALLOWED = new Set(?:<string>)?\(\[([\s\S]*?)\]\)/)
  if (!block) throw new Error('preload 里找不到 INVOKE_ALLOWED 定义')
  return [...block[1].matchAll(/'([^']+)'/g)].map((m) => m[1])
}

/** 渲染层 api.ts 实际调用（invoke 的通道写死在这里） */
function calledChannels(src: string): string[] {
  return [...src.matchAll(/invoke<[^>]*>\(\s*'(pc:[^']+)'/g)].map((m) => m[1])
}

const handled = handledChannels(ipcSrc)
const allowed = allowedChannels(preloadSrc)
const called = calledChannels(apiSrc)

describe('IPC 通道三层一致性', () => {
  it('通道名本身不重复（重复注册会让先注册的被后者覆盖）', () => {
    expect(new Set(handled).size).toBe(handled.length)
    expect(new Set(allowed).size).toBe(allowed.length)
  })

  it('每个 ipcMain.handle 都在 preload 白名单里（否则渲染层调用必被拒）', () => {
    const missing = handled.filter((c) => !allowed.includes(c))
    expect(missing).toEqual([])
  })

  it('白名单里没有已不存在的通道（死通道：留着只会让调用静默失败）', () => {
    const dead = allowed.filter((c) => !handled.includes(c))
    expect(dead).toEqual([])
  })

  it('渲染层调用的通道都由主进程注册（拼错通道名能第一时间发现）', () => {
    const unknown = called.filter((c) => !handled.includes(c))
    expect(unknown).toEqual([])
  })

  it('解析出足够多的通道（防止正则被重构后静默匹配到 0 条，测试假绿）', () => {
    expect(handled.length).toBeGreaterThan(40)
    expect(allowed.length).toBe(handled.length)
    expect(called.length).toBeGreaterThan(30)
  })
})
