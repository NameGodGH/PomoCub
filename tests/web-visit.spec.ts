import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
  COMPANION_HOST_NAME,
  COMPANION_PORTS,
  MAX_SEGMENT_SECONDS,
  normalizeDomain,
  sanitizeVisitRow,
  topWebDomains,
  webReportSection
} from '../src/shared/web-visit'
import {
  COMPANION_BACKGROUND_JS,
  COMPANION_EXTENSION_ID,
  COMPANION_HOST_JS,
  COMPANION_KEY_B64,
  companionExtensionManifest,
  companionHostCmd,
  companionNativeHostManifest
} from '../src/main/services/companion-files'
import type { WebVisitRecord } from '../src/shared/types'
import { defaultSettings } from '../src/shared/types'

describe('normalizeDomain', () => {
  it('http(s) 网页取域名，去 www 保子域', () => {
    expect(normalizeDomain('https://www.zhihu.com/question/123')).toBe('zhihu.com')
    expect(normalizeDomain('http://music.163.com/#/playlist')).toBe('music.163.com')
    expect(normalizeDomain('HTTPS://Bilibili.COM/video/BV1xx')).toBe('bilibili.com')
  })
  it('非网页/本地/直连 IP 一律不计', () => {
    expect(normalizeDomain('chrome://extensions/')).toBeNull()
    expect(normalizeDomain('edge://settings')).toBeNull()
    expect(normalizeDomain('file:///D:/a.html')).toBeNull()
    expect(normalizeDomain('http://localhost:3000/x')).toBeNull()
    expect(normalizeDomain('https://192.168.1.2/admin')).toBeNull()
    expect(normalizeDomain('not a url')).toBeNull()
  })
})

describe('sanitizeVisitRow', () => {
  const now = new Date('2026-12-06T10:00:00')
  const expectedDay = `2026-12-06`
  const at = (offsetMin: number): string => new Date(now.getTime() + offsetMin * 60_000).toISOString()

  it('合法段：重算本地 dayKey，截断到整数秒', () => {
    const r = sanitizeVisitRow({ domain: 'zhihu.com', startedAt: at(-5), durationSec: 60.9 }, now)
    expect(r).not.toBeNull()
    expect(r?.domain).toBe('zhihu.com')
    expect(r?.durationSec).toBe(61)
    expect(r?.dayKey).toBe(expectedDay)
  })
  it('脏数据一律拒收', () => {
    expect(sanitizeVisitRow({ domain: 'bad_domain', startedAt: at(-5), durationSec: 10 }, now)).toBeNull()
    expect(sanitizeVisitRow({ domain: 'zhihu.com', startedAt: at(-5), durationSec: 0 }, now)).toBeNull()
    expect(sanitizeVisitRow({ domain: 'zhihu.com', startedAt: at(-5), durationSec: MAX_SEGMENT_SECONDS + 1 }, now)).toBeNull()
    expect(sanitizeVisitRow({ domain: 'zhihu.com', startedAt: at(60), durationSec: 10 }, now)).toBeNull() // 未来 1h
    expect(sanitizeVisitRow({ domain: 'zhihu.com', startedAt: at(-49 * 60), durationSec: 10 }, now)).toBeNull() // 49h 前
    expect(sanitizeVisitRow({ domain: 'zhihu.com', startedAt: 'nope', durationSec: 10 }, now)).toBeNull()
    expect(sanitizeVisitRow(null as unknown as { domain: string }, now)).toBeNull()
  })
})

describe('topWebDomains / webReportSection', () => {
  const visits: WebVisitRecord[] = [
    { id: 1, domain: 'bilibili.com', startedAt: 't1', durationSec: 1200, dayKey: '2026-12-06' },
    { id: 2, domain: 'zhihu.com', startedAt: 't2', durationSec: 300, dayKey: '2026-12-06' },
    { id: 3, domain: 'bilibili.com', startedAt: 't3', durationSec: 600, dayKey: '2026-12-06' }
  ]
  it('按秒聚合、降序', () => {
    const top = topWebDomains(visits, 8)
    expect(top[0]).toMatchObject({ domain: 'bilibili.com', seconds: 1800, visits: 2 })
    expect(top[1]).toMatchObject({ domain: 'zhihu.com', seconds: 300 })
  })
  it('日报段：top3 + 总时长；无数据返回 null', () => {
    const sec = webReportSection(visits)
    expect(sec).not.toBeNull()
    expect(sec?.top.length).toBe(2)
    expect(sec?.totalText.length).toBeGreaterThan(0)
    expect(webReportSection([])).toBeNull()
  })
})

describe('companion-files（扩展/主机文件源）', () => {
  it('扩展 ID = sha256(SPKI DER) 前 16 字节按 nibble 映射 a-p', () => {
    const der = Buffer.from(COMPANION_KEY_B64, 'base64')
    const digest = createHash('sha256').update(der).digest()
    const id = Array.from(digest.slice(0, 16))
      .flatMap((b) => [b >> 4, b & 0xf])
      .map((n) => String.fromCharCode(97 + n))
      .join('')
    expect(COMPANION_EXTENSION_ID).toMatch(/^[a-p]{32}$/)
    expect(id).toBe(COMPANION_EXTENSION_ID)
  })
  it('扩展 manifest：MV3 + nativeMessaging + 固定 key', () => {
    const m = JSON.parse(companionExtensionManifest()) as Record<string, unknown>
    expect(m.manifest_version).toBe(3)
    expect(m.key).toBe(COMPANION_KEY_B64)
    expect(m.background).toMatchObject({ service_worker: 'background.js' })
    expect(m.permissions).toContain('nativeMessaging')
  })
  it('主机 manifest：allowed_origins 锁定固定扩展 ID，path 指向 host.cmd', () => {
    const m = JSON.parse(companionNativeHostManifest('C:\\bridge\\host.cmd')) as Record<string, unknown>
    expect(m.name).toBe(COMPANION_HOST_NAME)
    expect(m.type).toBe('stdio')
    expect(m.path).toBe('C:\\bridge\\host.cmd')
    expect(m.allowed_origins).toEqual(['chrome-extension://' + COMPANION_EXTENSION_ID + '/'])
  })
  it('host.cmd chcp 65001 切 UTF-8 后引号直调 exe（node 模式跑自带 Electron 运行时）', () => {
    const cmd = companionHostCmd('D:\\app\\小熊蕃茄.exe', 'D:\\bridge\\host.js')
    // 首行 @echo off 纯 ASCII（GBK 兼容），chcp 之后后续行按 UTF-8 解析
    expect(cmd.startsWith('@echo off\r\nchcp 65001 >nul\r\n')).toBe(true)
    expect(cmd).toContain('ELECTRON_RUN_AS_NODE=1')
    // 中文 exe 路径带引号直写直调；CRLF 行尾；不经 PowerShell 中转
    expect(cmd).toContain('"D:\\app\\小熊蕃茄.exe" "D:\\bridge\\host.js"')
    expect(cmd.endsWith('\r\n')).toBe(true)
    expect(cmd).not.toContain('-EncodedCommand')
  })
  it('background.js / host.js 关键行为在位', () => {
    expect(COMPANION_BACKGROUND_JS).toContain('sendNativeMessage')
    expect(COMPANION_BACKGROUND_JS).toContain(COMPANION_HOST_NAME)
    expect(COMPANION_BACKGROUND_JS).toContain('inIncognitoContext')
    expect(COMPANION_HOST_JS).toContain('bridge.json')
    expect(COMPANION_HOST_JS).toContain('x-pomocub-token')
  })
})

describe('COMPANION_PORTS', () => {
  it('10 个候选端口且都在私有端口段', () => {
    expect(COMPANION_PORTS.length).toBe(10)
    for (const p of COMPANION_PORTS) expect(p).toBeGreaterThan(1024)
  })
})

describe('webStatsEnabled 开关', () => {
  it('默认开启；设置合并后可关闭', () => {
    expect(defaultSettings().webStatsEnabled).toBe(true)
    expect({ ...defaultSettings(), webStatsEnabled: false }.webStatsEnabled).toBe(false)
  })
})
