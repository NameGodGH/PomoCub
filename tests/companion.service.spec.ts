/**
 * 伴生桥接服务集成测试（真实 HTTP 回环，非桩）
 * 锁住的关键回归：start() 必须先 listen 再写 bridge.json，
 * 顺序反了 bridge.json 里会写出 port:0，扩展的 host.js 永远连不上。
 */
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openDatabase, closeDatabase } from '../src/main/db'
import type { DB } from '../src/main/db'
import { CompanionService } from '../src/main/services/companion.service'
import { webVisitsRepo } from '../src/main/db/repos'
import { COMPANION_PORTS } from '../src/shared/web-visit'
import { localDayKey } from '../src/shared/types'

let dir = ''
let db: DB
let svc: CompanionService

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'pomocub-comp-'))
  db = openDatabase(dir)
  svc = new CompanionService({ db, userDataDir: () => join(dir, 'userdata') })
})

afterEach(async () => {
  await svc.stop()
  closeDatabase()
  rmSync(dir, { recursive: true, force: true })
})

interface BridgeJson {
  port: number
  token: string
  hostName: string
}

function readBridge(bridgeDir: string): BridgeJson {
  return JSON.parse(readFileSync(join(bridgeDir, 'bridge.json'), 'utf8')) as BridgeJson
}

async function postVisits(base: string, token: string, rows: unknown[]): Promise<Response> {
  return fetch(base + '/visits', {
    method: 'POST',
    headers: { 'x-pomocub-token': token, 'content-type': 'application/json' },
    body: JSON.stringify({ rows })
  })
}

describe('CompanionService 桥接', () => {
  it('start 后 bridge.json 的 port 有效且 HTTP 可用（回归：port:0）', async () => {
    await svc.start()
    const st = svc.status()
    expect(st.port).toBeGreaterThan(0)
    expect(COMPANION_PORTS).toContain(st.port)
    const bridge = readBridge(st.bridgeDir)
    expect(bridge.port).toBe(st.port)
    expect(bridge.token.length).toBeGreaterThanOrEqual(24)
    expect(bridge.hostName).toBe('com.pomocub.companion')
    // host.cmd 必须 chcp 65001 切 UTF-8：cmd.exe 按 GBK 解析 .cmd，UTF-8 中文
    // exe 路径会被读成乱码导致桥接全断（productName「小熊番茄」必然出现在安装路径）
    const hostCmd = readFileSync(join(st.bridgeDir, 'host.cmd'), 'utf8')
    expect(hostCmd).toMatch(/\r\n/)
    expect(hostCmd).toContain('chcp 65001 >nul')
    expect(hostCmd).toContain('ELECTRON_RUN_AS_NODE=1')
    // 不经 PowerShell 中转：孙进程 stdin/stdout 直通是 native messaging 的命脉
    expect(hostCmd).not.toContain('-EncodedCommand')
    // exe / host.js 路径带引号直调（execPath 后缀随平台，只断言引号包裹形态）
    expect(hostCmd).toMatch(/"[^"\r\n]+" "[^"\r\n]+\.js"/)
    const base = 'http://127.0.0.1:' + bridge.port
    // 无 token → 401（端口只绑本机，token 双保险）
    expect((await fetch(base + '/ping')).status).toBe(401)
    const pong = await fetch(base + '/ping', { headers: { 'x-pomocub-token': bridge.token } })
    expect(pong.status).toBe(200)
    const pongBody = (await pong.json()) as { ok: boolean }
    expect(pongBody.ok).toBe(true)
  })

  it('/rules 返回载荷形状且落盘 host.js 含 rules 转发分支（回归：unknown-kind 让拦截全死）', async () => {
    await svc.start()
    const st = svc.status()
    const base = 'http://127.0.0.1:' + st.port
    const token = readBridge(st.bridgeDir).token
    // 未启用拦截：enabled=false + rules=[]
    const r1 = await fetch(base + '/rules', { headers: { 'x-pomocub-token': token } })
    expect(r1.status).toBe(200)
    const b1 = (await r1.json()) as { enabled: unknown; rules: unknown }
    expect(typeof b1.enabled).toBe('boolean')
    expect(Array.isArray(b1.rules)).toBe(true)
    // host.js 必须认识 kind:'rules' 并转发 GET /rules——缺这个分支时扩展的
    // refreshRules 永远收到 unknown-kind，updateDynamicRules 从不执行（拦截自上线即死）
    const hostJs = readFileSync(join(st.bridgeDir, 'host.js'), 'utf8')
    expect(hostJs).toContain("msg.kind === 'rules'")
    expect(hostJs).toContain("call('GET', '/rules')")
    // 开关开 + 专注中 + 名单非空 → 下发带 id/urlFilter 的 DNR 规则
    svc.setBlockContext({ enabled: true, focusActive: true, domains: ['bilibili.com'] })
    const r2 = await fetch(base + '/rules', { headers: { 'x-pomocub-token': token } })
    const b2 = (await r2.json()) as { enabled: boolean; rules: { id: number; condition: { urlFilter: string } }[] }
    expect(b2.enabled).toBe(true)
    expect(b2.rules[0]).toMatchObject({ id: 1, condition: { urlFilter: '||bilibili.com' } })
  })

  it('重启后 token 复用（升级重装不失效已装扩展的桥）', async () => {
    await svc.start()
    const t1 = readBridge(svc.status().bridgeDir).token
    await svc.stop()
    await svc.start()
    const t2 = readBridge(svc.status().bridgeDir).token
    expect(t2).toBe(t1)
  })

  it('/visits：无 token 401、合法入库、脏行拒绝、关闭统计后 ack disabled', async () => {
    await svc.start()
    const st = svc.status()
    const base = 'http://127.0.0.1:' + st.port
    // 无 token → 401
    expect((await fetch(base + '/visits', { method: 'POST', body: '{}' })).status).toBe(401)
    // 1 条合法 + 2 条脏行（非法域名 / 48h 外）
    const now = new Date().toISOString()
    const r1 = await postVisits(base, readBridge(st.bridgeDir).token, [
      { domain: 'example.com', startedAt: now, durationSec: 30 },
      { domain: 'not a domain', startedAt: now, durationSec: 30 },
      { domain: 'bad.com', startedAt: '1999-01-01T00:00:00.000Z', durationSec: 30 }
    ])
    const j1 = (await r1.json()) as { ok: boolean; inserted: number; rejected: number }
    expect(j1.ok).toBe(true)
    expect(j1.inserted).toBe(1)
    expect(j1.rejected).toBe(2)
    // 真实入库：今天的 byDay 能读到
    const day = webVisitsRepo.byDay(db, localDayKey())
    expect(day.length).toBe(1)
    expect(day[0]).toMatchObject({ domain: 'example.com', durationSec: 30 })
    // 关闭统计：ack 成功让扩展清积压，但不入库
    svc.setEnabled(false)
    const r2 = await postVisits(base, readBridge(st.bridgeDir).token, [
      { domain: 'a.com', startedAt: now, durationSec: 10 }
    ])
    const j2 = (await r2.json()) as { ok: boolean; inserted: number; disabled: boolean }
    expect(j2).toEqual({ ok: true, inserted: 0, rejected: 0, disabled: true })
    expect(webVisitsRepo.byDay(db, localDayKey()).length).toBe(1) // 仍是之前那条
  })

  it('/rules：默认关（空载荷），setBlockContext 后按联动出规则', async () => {
    await svc.start()
    const st = svc.status()
    const base = 'http://127.0.0.1:' + st.port
    const h = { 'x-pomocub-token': readBridge(st.bridgeDir).token }
    const p1 = (await (await fetch(base + '/rules', { headers: h })).json()) as { enabled: boolean; rules: unknown[] }
    expect(p1.enabled).toBe(false)
    expect(p1.rules).toEqual([])
    svc.setBlockContext({ enabled: true, domains: ['www.bilibili.com', 'douyu.com'], focusActive: true })
    const p2 = (await (await fetch(base + '/rules', { headers: h })).json()) as { enabled: boolean; rules: Array<{ condition: { urlFilter: string } }> }
    expect(p2.enabled).toBe(true)
    expect(p2.rules.map((r) => r.condition.urlFilter)).toEqual(['||bilibili.com', '||douyu.com'])
    svc.setBlockContext({ enabled: true, domains: ['bilibili.com'], focusActive: false })
    const p3 = (await (await fetch(base + '/rules', { headers: h })).json()) as { enabled: boolean; rules: unknown[] }
    expect(p3.enabled).toBe(false)
    expect(p3.rules).toEqual([])
    // 无 token → 401
    expect((await fetch(base + '/rules')).status).toBe(401)
  })

  it('blocked.html 随扩展文件落盘（重定向提示页）', async () => {
    await svc.start()
    const st = svc.status()
    const html = readFileSync(join(st.extensionDir, 'blocked.html'), 'utf8')
    expect(html).toContain('小熊')
  })
})
