/**
 * 小熊番茄 —— 浏览器伴生服务（统计浏览时长 + 专注期按名单拦截）
 *
 * 职责：
 * 1. 把内嵌的扩展文件（companion-files.ts）写盘到 userData 下两个目录
 * 2. 启动本机桥接 HTTP（仅 127.0.0.1 + token 校验），接收扩展上报的访问段
 * 3. 注册/注销 Chrome 与 Edge 的 Native Messaging 主机（HKCU，不需要管理员）
 * 4. 暴露 status 给设置页
 *
 * 立场：只统计域名时长，存本地 SQLite；不联网、无痕不计。拦截规则由专注状态联动经 /rules 下发。
 */
import { execFile } from 'node:child_process'
import { promises as fsp } from 'node:fs'
import * as fsSync from 'node:fs'
import * as http from 'node:http'
import * as net from 'node:net'
import * as path from 'node:path'
import * as crypto from 'node:crypto'
import { promisify } from 'node:util'
import type { DB } from '../db'
import { webVisitsRepo } from '../db/repos'
import { sanitizeVisitRow, type RawVisitRow, type CleanVisitRow, type CompanionStatus } from '../../shared/web-visit'
import { buildBlockPayload, type BlockRulePayload } from '../../shared/web-block'
import {
  COMPANION_PORTS,
  COMPANION_HOST_NAME,
  COMPANION_EXTENSION_VERSION,
  companionExtensionManifest,
  COMPANION_BACKGROUND_JS,
  COMPANION_HOST_JS,
  companionHostCmd,
  companionNativeHostManifest,
  COMPANION_EXTENSION_README,
  COMPANION_BLOCKED_HTML
} from './companion-files'

const execFileP = promisify(execFile)

const REG_CHROME = 'HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts\\' + COMPANION_HOST_NAME
const REG_EDGE = 'HKCU\\Software\\Microsoft\\Edge\\NativeMessagingHosts\\' + COMPANION_HOST_NAME

export interface CompanionDeps {
  db: DB
  /** electron app.getPath（测试传临时目录），返回 userData 根 */
  userDataDir: () => string
  log?: { info(msg: string): void; warn(msg: string): void; error(msg: string): void }
}

const CONNECTED_WINDOW_MS = 2 * 60 * 1000

export class CompanionService {
  private server: http.Server | null = null
  private port = 0
  private token = ''
  private lastSeenAt: Date | null = null
  /** 网站统计总开关：关闭时 /visits 直接 ack 丢弃（扩展侧视为已送达，清空积压） */
  private statsEnabled = true
  /** 网站拦截上下文：index.ts 在专注状态/设置变化时推入，/rules 按它出载荷 */
  private blockCtx: { enabled: boolean; domains: string[]; focusActive: boolean } = {
    enabled: false,
    domains: [],
    focusActive: false
  }
  private stopped = false

  constructor(private readonly deps: CompanionDeps) {}

  get bridgeDir(): string {
    return path.join(this.deps.userDataDir(), 'companion-bridge')
  }

  get extensionDir(): string {
    return path.join(this.deps.userDataDir(), 'companion-extension')
  }

  /** 启动桥接 HTTP + 落盘扩展/主机文件（不动注册表——注册必须用户在设置里显式点） */
  /** 设置页开关实时生效：true=照常入库；false=拒绝入库（ack 丢弃积压） */
  setEnabled(v: boolean): void {
    this.statsEnabled = v
    this.deps.log?.info('[companion] statsEnabled=' + String(v))
  }
  /** 更新拦截上下文（开关/名单/专注状态任意变化时由 index.ts 推入） */
  setBlockContext(ctx: { enabled: boolean; domains: string[]; focusActive: boolean }): void {
    this.blockCtx = ctx
  }


  async start(): Promise<void> {
    this.stopped = false
    // 先起 HTTP 再落盘：bridge.json 里的 port 字段取自 this.port，
    // 顺序反了会把 port:0 写进 bridge.json，扩展的 host.js 永远连不上。
    this.port = await this.listenOnFreePort()
    await this.materializeFiles()
    this.deps.log?.info('[companion] bridge listening on 127.0.0.1:' + this.port)
  }

  async stop(): Promise<void> {
    this.stopped = true
    const s = this.server
    this.server = null
    if (s) await new Promise<void>((resolve) => s.close(() => resolve()))
  }

  /* ---------- 文件落盘 ---------- */

  private async materializeFiles(): Promise<void> {
    const bridgeDir = this.bridgeDir
    const extDir = this.extensionDir
    await fsp.mkdir(bridgeDir, { recursive: true })
    await fsp.mkdir(extDir, { recursive: true })

    // token 复用：升级重装不变，避免已装扩展的桥失效
    const bridgeJsonPath = path.join(bridgeDir, 'bridge.json')
    try {
      const prev = JSON.parse(await fsp.readFile(bridgeJsonPath, 'utf8')) as { token?: unknown }
      if (typeof prev.token === 'string' && prev.token.length >= 24) this.token = prev.token
    } catch {
      /* 首次 */
    }
    if (!this.token) this.token = crypto.randomBytes(24).toString('base64url')

    const hostCmdPath = path.join(bridgeDir, 'host.cmd')
    await fsp.writeFile(bridgeJsonPath, JSON.stringify({ port: this.port, token: this.token, hostName: COMPANION_HOST_NAME }, null, 2), 'utf8')
    await fsp.writeFile(path.join(bridgeDir, 'host.js'), COMPANION_HOST_JS, 'utf8')
    await fsp.writeFile(hostCmdPath, companionHostCmd(process.execPath, path.join(bridgeDir, 'host.js')), 'utf8')
    await fsp.writeFile(path.join(bridgeDir, COMPANION_HOST_NAME + '.json'), companionNativeHostManifest(hostCmdPath), 'utf8')

    await fsp.writeFile(path.join(extDir, 'manifest.json'), companionExtensionManifest(), 'utf8')
    await fsp.writeFile(path.join(extDir, 'background.js'), COMPANION_BACKGROUND_JS, 'utf8')
    await fsp.writeFile(path.join(extDir, 'README.txt'), COMPANION_EXTENSION_README, 'utf8')
    await fsp.writeFile(path.join(extDir, 'blocked.html'), COMPANION_BLOCKED_HTML, 'utf8')
  }

  /* ---------- 桥接 HTTP ---------- */

  private pickFreePort(): Promise<number> {
    return new Promise((resolve, reject) => {
      const tryNext = (idx: number): void => {
        if (idx >= COMPANION_PORTS.length) {
          reject(new Error('companion: no free port in ' + COMPANION_PORTS[0] + '..' + COMPANION_PORTS[COMPANION_PORTS.length - 1]))
          return
        }
        const probe = net.createServer()
        const port = COMPANION_PORTS[idx]
        probe.once('error', () => {
          probe.close()
          tryNext(idx + 1)
        })
        probe.listen(port, '127.0.0.1', () => {
          probe.close(() => resolve(port))
        })
      }
      tryNext(0)
    })
  }

  private async listenOnFreePort(): Promise<number> {
    const port = await this.pickFreePort()
    const server = http.createServer((req, res) => {
      void this.handle(req, res)
    })
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(port, '127.0.0.1', () => resolve())
    })
    this.server = server
    return port
  }

  private async handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const reply = (code: number, body: unknown): void => {
      if (!res.headersSent) {
        res.writeHead(code, { 'content-type': 'application/json' })
      }
      res.end(JSON.stringify(body))
    }
    try {
      if (this.stopped || !this.server) {
        reply(503, { ok: false, error: 'stopped' })
        return
      }
      const url = (req.url ?? '/').split('?')[0]
      // ping 也要带 token（端口只绑本机，token 双保险）
      if (req.headers['x-pomocub-token'] !== this.token) {
        reply(401, { ok: false, error: 'bad-token' })
        return
      }
      if (req.method === 'GET' && url === '/ping') {
        this.lastSeenAt = new Date()
        reply(200, { ok: true, name: COMPANION_HOST_NAME, version: COMPANION_EXTENSION_VERSION })
        return
      }
      if (req.method === 'GET' && url === '/rules') {
        this.lastSeenAt = new Date()
        const payload: BlockRulePayload = buildBlockPayload(this.blockCtx)
        reply(200, payload)
        return
      }
      if (req.method === 'POST' && url === '/visits') {
        this.lastSeenAt = new Date()
        const chunks: Buffer[] = []
        let size = 0
        req.on('data', (c: Buffer) => {
          size += c.length
          // 收集 Buffer 最后一次性解码：逐段 toString 会把跨 chunk 的多字节
          // UTF-8 字符（如中文窗口标题/IDN 域名）截断成乱码
          if (size <= 4 * 1024 * 1024) chunks.push(c)
        })
        req.on('end', () => {
          try {
            const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { rows?: unknown }
            if (!this.statsEnabled) {
              // 统计已关：ack 成功让扩展清空积压（关闭期间的数据不留）
              reply(200, { ok: true, inserted: 0, rejected: 0, disabled: true })
              return
            } // stats disabled ack
            const rows = Array.isArray(parsed.rows) ? (parsed.rows as RawVisitRow[]) : []
            const clean: CleanVisitRow[] = []
            for (const r of rows.slice(0, 2000)) {
              const c = sanitizeVisitRow(r)
              if (c) clean.push(c)
            }
            const inserted = clean.length > 0 ? webVisitsRepo.insertBatch(this.deps.db, clean) : 0
            reply(200, { ok: true, inserted, rejected: rows.length - clean.length })
          } catch (e) {
            reply(400, { ok: false, error: 'bad-json' })
          }
        })
        return
      }
      reply(404, { ok: false, error: 'not-found' })
    } catch (e) {
      this.deps.log?.error('[companion] handle error: ' + String(e))
      if (!res.headersSent) reply(500, { ok: false, error: 'internal' })
    }
  }

  /* ---------- 注册表 ---------- */

  private async regKeyExists(key: string): Promise<boolean> {
    try {
      await execFileP('reg', ['query', key, '/ve'], { timeout: 5000, windowsHide: true })
      return true
    } catch {
      return false
    }
  }

  private async regSet(key: string, value: string): Promise<void> {
    await execFileP('reg', ['add', key, '/ve', '/t', 'REG_SZ', '/d', value, '/f'], { timeout: 5000, windowsHide: true })
  }

  private async regDelete(key: string): Promise<void> {
    try {
      await execFileP('reg', ['delete', key, '/f'], { timeout: 5000, windowsHide: true })
    } catch {
      /* 已不存在：视为成功 */
    }
  }

  private async registeredMap(): Promise<{ chrome: boolean; edge: boolean }> {
    const [chrome, edge] = await Promise.all([this.regKeyExists(REG_CHROME), this.regKeyExists(REG_EDGE)])
    return { chrome, edge }
  }

  /** 写注册表（Chrome + Edge），把主机 manifest 挂到本机。幂等。 */
  async register(): Promise<CompanionStatus> {
    if (!fsSync.existsSync(this.bridgeDir)) await this.materializeFiles()
    if (!this.server) await this.start()
    const manifestPath = path.join(this.bridgeDir, COMPANION_HOST_NAME + '.json')
    await this.regSet(REG_CHROME, manifestPath)
    await this.regSet(REG_EDGE, manifestPath)
    this.deps.log?.info('[companion] registered native host for Chrome & Edge')
    return this.status()
  }

  /** 清理注册表（扩展文件保留——浏览器里移除扩展即可）。 */
  async unregister(): Promise<CompanionStatus> {
    await this.regDelete(REG_CHROME)
    await this.regDelete(REG_EDGE)
    this.deps.log?.info('[companion] unregistered native host')
    return this.status()
  }

  status(): CompanionStatus {
    // 注册状态查注册表是异步的；这里给同步近似值由 register/unregister 维护，
    // 设置页用 async statusAsync() 拿准确值。
    return {
      bridgeDir: this.bridgeDir,
      extensionDir: this.extensionDir,
      port: this.port,
      registeredChrome: this._regChrome,
      registeredEdge: this._regEdge,
      lastSeenAt: this.lastSeenAt ? this.lastSeenAt.toISOString() : null,
      connected: this.lastSeenAt ? Date.now() - this.lastSeenAt.getTime() < CONNECTED_WINDOW_MS : false,
      extensionVersion: COMPANION_EXTENSION_VERSION
    }
  }

  /** 异步精确版：现场查注册表 */
  async statusAsync(): Promise<CompanionStatus> {
    const r = await this.registeredMap()
    this._regChrome = r.chrome
    this._regEdge = r.edge
    return this.status()
  }

  private _regChrome = false
  private _regEdge = false
}
