/**
 * 版本比较与检查更新单元测试（fetch 注入假实现，不联网）
 */
import { describe, expect, it } from 'vitest'
import { compareVersions, isNewerVersion, parseVersion } from '../src/shared/update'
import { checkForUpdate, fetchLatestRelease } from '../src/main/services/update.service'
import type { FetchFn } from '../src/main/services/update.service'

function fakeFetch(body: unknown, ok = true, status = 200): FetchFn {
  return async () => ({ ok, status, json: async () => body })
}

describe('parseVersion / compareVersions', () => {
  it('解析三段版本号', () => {
    expect(parseVersion('0.2.0')).toEqual([0, 2, 0])
    expect(parseVersion('v1.2.3')).toEqual([1, 2, 3])
    expect(parseVersion('0.2')).toEqual([0, 2, 0])
    expect(parseVersion('0.2.0-beta.1')).toEqual([0, 2, 0])
    expect(parseVersion('0.2.0+build.5')).toEqual([0, 2, 0])
  })

  it('比较：小于/等于/大于', () => {
    expect(compareVersions('0.1.4', '0.2.0')).toBe(-1)
    expect(compareVersions('0.2.0', '0.2.0')).toBe(0)
    expect(compareVersions('1.0.0', '0.9.9')).toBe(1)
    expect(compareVersions('v0.10.0', 'v0.9.0')).toBe(1)
  })

  it('isNewerVersion：同版本与旧版本都不提示', () => {
    expect(isNewerVersion('0.1.4', '0.1.4')).toBe(false)
    expect(isNewerVersion('0.1.3', '0.1.4')).toBe(false)
    expect(isNewerVersion('v0.2.0', '0.1.4')).toBe(true)
  })
})

describe('fetchLatestRelease / checkForUpdate', () => {
  it('解析 tag 与链接', async () => {
    const r = await fetchLatestRelease(fakeFetch({ tag_name: 'v0.2.0', html_url: 'https://github.com/NameGodGH/PomoCub/releases/tag/v0.2.0' }))
    expect(r.tag).toBe('v0.2.0')
    expect(r.url).toContain('releases/tag/v0.2.0')
  })

  it('发现新版本', async () => {
    const r = await checkForUpdate('0.1.4', fakeFetch({ tag_name: 'v0.2.0' }))
    expect(r.ok).toBe(true)
    expect(r.hasUpdate).toBe(true)
    expect(r.latest).toBe('v0.2.0')
  })

  it('已是最新版本', async () => {
    const r = await checkForUpdate('0.2.0', fakeFetch({ tag_name: 'v0.2.0' }))
    expect(r.hasUpdate).toBe(false)
  })

  it('HTTP 错误 → ok=false 且带原因', async () => {
    const r = await checkForUpdate('0.1.4', fakeFetch({}, false, 403))
    expect(r.ok).toBe(false)
    expect(r.error).toContain('403')
  })

  it('响应缺 tag_name → 报错不抛异常', async () => {
    const r = await checkForUpdate('0.1.4', fakeFetch({}))
    expect(r.ok).toBe(false)
    expect(r.error).toContain('tag_name')
  })
})
