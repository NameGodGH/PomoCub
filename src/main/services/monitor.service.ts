/**
 * 小熊番茄 —— 前台窗口监测服务（防分心核心）
 *
 * 通过 koffi FFI 调用 Win32：
 *   GetForegroundWindow / GetWindowTextW / GetWindowThreadProcessId
 *   OpenProcess / QueryFullProcessImageNameW / CloseHandle
 *   GetLastInputInfo（离开检测）
 *
 * 隐私承诺：仅记录「进程名 + 窗口标题（截断）+ 时间」，不截屏、不记录输入内容、不联网。
 */
import koffi from 'koffi'
import { basename } from 'node:path'
import type { AppSettings, DistractionKind } from '../../shared/types'
import { localDayKey } from '../../shared/types'

// ForegroundInfo 定义位于 shared/types（渲染层与主进程共享）
export type { ForegroundInfo } from '../../shared/types'
import type { ForegroundInfo } from '../../shared/types'

export type MonitorEvent =
  | { type: 'wander-start'; info: ForegroundInfo }
  | { type: 'wander-end'; info: ForegroundInfo; durationSec: number }
  | { type: 'forced-start'; info: ForegroundInfo }
  | { type: 'forced-end'; info: ForegroundInfo; durationSec: number }
  | { type: 'away-start' }
  | { type: 'away-end'; durationSec: number }

export interface MonitorDeps {
  getSettings: () => AppSettings
  /** 当前是否处于可监测状态（专注中且非休息；强拦截休息期可选覆盖） */
  shouldMonitor: () => { active: boolean; guardMode: 'gentle' | 'strict' }
  onEvent: (e: MonitorEvent) => void
  /** 分心记录落库，返回记录 id */
  recordDistraction: (kind: DistractionKind, info: ForegroundInfo | null, startedAt: string) => number
  closeDistraction: (id: number, endedAt: string, durationSec: number) => void
  /** 强拦截遮挡层当前是否可见（盖屏时前台是自己，不算分心结束） */
  isShielding?: () => boolean
}

const IDLE_THRESHOLD_SEC = 300 // 5 分钟无输入视为离开
const REMIND_INTERVAL_SEC = 90 // 温和模式同一进程提醒间隔

export class MonitorService {
  private timer: ReturnType<typeof setInterval> | null = null
  private wanderId: number | null = null
  private wanderKey = ''
  private wanderStart = 0
  private lastRemindAt = 0
  private awayId: number | null = null
  private awayStart = 0
  private lastForeground: ForegroundInfo | null = null
  /** 最近一次非自身前台窗口（设置页「拾取刚才的窗口」数据源） */
  private lastForeign: { info: ForegroundInfo; at: string } | null = null
  private lastTickAt = 0
  private selfProcess = basename(process.execPath).toLowerCase()
  /** FFI 函数组；测试注入假实现以脱离 user32.dll 依赖 */
  private fns: Win32Fns

  constructor(private deps: MonitorDeps, fns: Win32Fns = loadWin32()) {
    this.fns = fns
  }

  start(intervalMs = 1000): void {
    if (this.timer) return
    this.lastTickAt = Date.now()
    this.timer = setInterval(() => this.safeTick(), intervalMs)
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
    this.closeWander(0)
    this.closeAway()
  }

  private safeTick(): void {
    try {
      this.tick()
    } catch (e) {
      // 监测出错不影响主流程
      void e
    }
  }

  private tick(): void {
    const now = Date.now()
    const dt = Math.max(0, Math.min(10_000, now - this.lastTickAt)) / 1000
    this.lastTickAt = now

    const { active, guardMode } = this.deps.shouldMonitor()
    const settings = this.deps.getSettings()

    /* --- 离开检测（两种档位均启用） --- */
    const idleSec = this.idleSeconds()
    if (active && idleSec >= IDLE_THRESHOLD_SEC) {
      if (this.awayId === null) {
        // 离开即结段：锁屏/挂机期间 wander 不再计时，避免与 away 双计同一段时间
        this.closeWander(dt)
        this.awayStart = now
        this.awayId = this.deps.recordDistraction('away', null, new Date(now).toISOString())
        this.deps.onEvent({ type: 'away-start' })
      }
    } else if (this.awayId !== null) {
      const dur = Math.round((now - this.awayStart) / 1000)
      this.deps.closeDistraction(this.awayId, new Date(now).toISOString(), dur)
      this.awayId = null
      this.deps.onEvent({ type: 'away-end', durationSec: dur })
    }

    /* --- 前台窗口检测 --- */
    const fg = this.foreground()
    if (!fg) return
    this.lastForeground = fg

    const name = fg.processName
    // 非自身前台 → 记录「最近外来窗口」，供设置页拾取白/黑名单进程名（无论 active 与否）
    if (name !== this.selfProcess && name !== 'electron.exe') {
      this.lastForeign = { info: fg, at: new Date(now).toISOString() }
    }

    if (this.awayId !== null) return // 离开计时中：分心段已结且不再新开（挂机不算分心）

    if (!active) {
      this.closeWander(dt)
      return
    }

    if (name === this.selfProcess || name === 'electron.exe') {
      // 自己盖的遮挡层占着前台，不算分心结束
      if (!this.deps.isShielding?.()) this.closeWander(dt)
      return
    }

    const inBlack = settings.blacklist.includes(name)
    const inWhite = settings.whitelist.includes(name) || this.subjectExtraWhite().includes(name)
    const inNeutral = settings.neutral.includes(name)

    let violating = false
    if (guardMode === 'gentle') {
      violating = inBlack // 温和：只提醒黑名单
    } else {
      // 强拦截：仅白名单可用（黑名单与未知进程都遮挡；中性进程除外）
      violating = !inWhite && !inNeutral
    }

    if (violating) {
      const key = `${guardMode}:${name}`
      if (this.wanderId === null || this.wanderKey !== key) {
        // 切换了违规软件：结上一段。strict 有遮挡层要保持盖屏（不发 forced-end，文案由随后的
        // forced-start 更新）；gentle 无遮挡层，照常发 wander-end
        if (this.wanderId !== null) this.closeWander(dt, guardMode !== 'strict')
        this.wanderKey = key
        this.wanderStart = now
        const kind: DistractionKind = guardMode === 'gentle' ? 'wander' : 'forced'
        this.wanderId = this.deps.recordDistraction(kind, fg, new Date(now).toISOString())
        if (guardMode === 'gentle') {
          this.deps.onEvent({ type: 'wander-start', info: fg })
          this.lastRemindAt = now
        } else {
          this.deps.onEvent({ type: 'forced-start', info: fg })
        }
      } else if (guardMode === 'gentle' && now - this.lastRemindAt > REMIND_INTERVAL_SEC * 1000) {
        this.deps.onEvent({ type: 'wander-start', info: fg }) // 再次轻提醒
        this.lastRemindAt = now
      }
    } else {
      this.closeWander(dt)
    }
  }

  private closeWander(_dt: number, notify = true): void {
    if (this.wanderId === null) return
    const dur = Math.max(1, Math.round((Date.now() - this.wanderStart) / 1000))
    this.deps.closeDistraction(this.wanderId, new Date().toISOString(), dur)
    const kind = this.wanderKey.startsWith('gentle:') ? 'wander' : 'forced'
    if (notify && this.lastForeground) {
      this.deps.onEvent({
        type: kind === 'wander' ? 'wander-end' : 'forced-end',
        info: this.lastForeground,
        durationSec: dur
      })
    }
    this.wanderId = null
    this.wanderKey = ''
  }

  private closeAway(): void {
    if (this.awayId === null) return
    const dur = Math.round((Date.now() - this.awayStart) / 1000)
    this.deps.closeDistraction(this.awayId, new Date().toISOString(), dur)
    this.awayId = null
  }

  /** 当前任务科目的自动放行名单 */
  private subjectExtraCache: { taskId: number | null; list: string[] } | null = null
  setSubjectExtras(taskId: number | null, list: string[]): void {
    this.subjectExtraCache = { taskId, list }
  }
  private subjectExtraWhite(): string[] {
    return this.subjectExtraCache?.list ?? []
  }

  /** 立即取一次前台信息（供 UI 调试白名单配置） */
  getForegroundNow(): ForegroundInfo | null {
    return this.foreground()
  }

  /** 最近一次监测到的非自身前台窗口（时间戳为监测采样时刻） */
  getLastForeignForeground(): { info: ForegroundInfo | null; at: string | null } {
    if (!this.lastForeign) return { info: null, at: null }
    return { info: this.lastForeign.info, at: this.lastForeign.at }
  }

  private foreground(): ForegroundInfo | null {
    try {
      const hwnd = this.fns.GetForegroundWindow()
      if (!hwnd || hwnd === 0n) return null
      const title = this.fns.getWindowTitle(hwnd)
      const pid = this.fns.getPid(hwnd)
      if (!pid) return null
      const exePath = this.fns.getProcessName(pid)
      if (!exePath) return null
      return {
        hwnd,
        pid,
        processName: basename(exePath).toLowerCase(),
        windowTitle: title.slice(0, 120)
      }
    } catch {
      return null
    }
  }

  private idleSeconds(): number {
    try {
      return this.fns.getIdleSeconds()
    } catch {
      return 0
    }
  }
}

/* ===================== Win32 FFI（koffi） ===================== */

interface Win32Fns {
  GetForegroundWindow(): bigint
  getWindowTitle(hwnd: bigint): string
  getPid(hwnd: bigint): number
  getProcessName(pid: number): string | null
  getIdleSeconds(): number
}

function loadWin32(): Win32Fns {
  const user32 = koffi.load('user32.dll')
  const kernel32 = koffi.load('kernel32.dll')

  const GetForegroundWindow = user32.func('void *GetForegroundWindow()')
  const GetWindowTextW = user32.func('int32 __stdcall GetWindowTextW(void *hWnd, void *lpString, int32_t nMaxCount)')
  const GetWindowThreadProcessId = user32.func('uint32 __stdcall GetWindowThreadProcessId(void *hWnd, void *lpdwProcessId)')
  const OpenProcess = kernel32.func('void *OpenProcess(uint32_t dwAccess, int32_t bInherit, uint32_t dwPid)')
  const QueryFullProcessImageNameW = kernel32.func(
    'int32 __stdcall QueryFullProcessImageNameW(void *hProcess, uint32_t dwFlags, void *lpExeName, void *lpSize)'
  )
  const CloseHandle = kernel32.func('int32 __stdcall CloseHandle(void *hObject)')
  const GetTickCount = kernel32.func('uint32 GetTickCount()')
  const GetLastInputInfo = user32.func('int32 __stdcall GetLastInputInfo(void *plii)')

  const PROCESS_QUERY_LIMITED_INFORMATION = 0x1000

  const titleBuf = Buffer.alloc(512 * 2)
  const nameBuf = Buffer.alloc(1024 * 2)
  const sizeBuf = new Uint32Array(1)
  const pidBuf = new Uint32Array(1)
  // LASTINPUTINFO { UINT cbSize; DWORD dwTime; }
  const liiBuf = Buffer.alloc(8)

  return {
    GetForegroundWindow(): bigint {
      const h = GetForegroundWindow()
      // koffi 指针返回 BigInt 或 pointer 对象
      if (typeof h === 'bigint') return h
      if (h === null || h === undefined) return 0n
      try {
        return BigInt(h as unknown as number)
      } catch {
        return 0n
      }
    },
    getWindowTitle(hwnd: bigint): string {
      const len = GetWindowTextW(hwnd, titleBuf, 512)
      if (len <= 0) return ''
      return titleBuf.toString('utf16le', 0, len * 2)
    },
    getPid(hwnd: bigint): number {
      pidBuf[0] = 0
      GetWindowThreadProcessId(hwnd, pidBuf)
      return pidBuf[0]
    },
    getProcessName(pid: number): string | null {
      const h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid)
      if (!h || h === 0n) return null
      try {
        sizeBuf[0] = 1024
        const ok = QueryFullProcessImageNameW(h, 0, nameBuf, sizeBuf)
        if (!ok) return null
        return nameBuf.toString('utf16le', 0, sizeBuf[0] * 2)
      } finally {
        CloseHandle(h)
      }
    },
    getIdleSeconds(): number {
      liiBuf.writeUInt32LE(8, 0)
      liiBuf.writeUInt32LE(0, 4)
      const ok = GetLastInputInfo(liiBuf)
      if (!ok) return 0
      const lastInput = liiBuf.readUInt32LE(4)
      const tick = Number(GetTickCount())
      let diff = tick - lastInput
      if (diff < 0) diff += 0x100000000 // GetTickCount 回绕
      return diff / 1000
    }
  }
}

/** 进程名归类：'black' | 'white' | 'neutral' | 'unknown'（设置页白名单配置助手） */
export function classifyProcess(
  name: string,
  settings: AppSettings
): 'black' | 'white' | 'neutral' | 'unknown' {
  const n = name.toLowerCase()
  if (settings.blacklist.includes(n)) return 'black'
  if (settings.whitelist.includes(n)) return 'white'
  if (settings.neutral.includes(n)) return 'neutral'
  return 'unknown'
}

export { localDayKey }
