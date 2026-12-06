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
    // exe 路径会被读成乱码导致桥接全断（productName「小熊蕃茄」必然出现在安装路径）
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
})
