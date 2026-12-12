/**
 * 小熊番茄 —— 网站访问统计纯函数（伴生扩展一期：只统计，不拦截）
 *
 * 立场（docs/预研-网站拦截.md）：小熊是学伴不是监工。一期只把「刷了多久」
 * 如实写进日报——最好的拦截是让用户自己看见。
 * 本模块只放纯逻辑（主进程与测试共用），不含任何 electron / 网络 API。
 */
import type { WebVisitRecord } from './types'
export type { WebVisitRecord }
import { humanDuration } from './stats'

/** 伴生扩展 Native Messaging 主机名（注册表与 manifest 三处一致） */
export const COMPANION_HOST_NAME = 'com.pomocub.companion'

/** 本地桥接端口候选：主进程从前往后挑第一个空闲端口写进 bridge.json */
export const COMPANION_PORTS = [46920, 46921, 46922, 46923, 46924, 46925, 46926, 46927, 46928, 46929]

/** 域名合法性：小写字母数字、点、连字符（IDN 由扩展侧负责，主进程只接受 ASCII 域名） */
const DOMAIN_RE = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/

/** 单段停留上限：扩展每分钟切片上报，单段超过 1 小时视为异常直接丢弃 */
export const MAX_SEGMENT_SECONDS = 3600

/** 单次上报批量上限：扩展一次最多捎带 200 段，防异常数据撑爆 */
export const MAX_BATCH_ROWS = 200

/**
 * URL → 域名归一。
 * 只接受 http(s)；非网页（chrome://、file://、edge:// 等）返回 null。
 * 保留子域（news.qq.com 与 qq.com 分开，更贴近真实用途），只去掉 www. 前缀。
 */
export function normalizeDomain(rawUrl: string): string | null {
  if (typeof rawUrl !== 'string') return null
  let u: URL
  try {
    u = new URL(rawUrl)
  } catch {
    return null
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null
  const host = u.hostname.toLowerCase().replace(/\.+$/, '')
  if (host === '' || host === 'localhost' || /^\d+\.\d+\.\d+\.\d+$/.test(host)) return null
  const bare = host.startsWith('www.') ? host.slice(4) : host
  if (bare.length < 3 || bare.length > 100 || !DOMAIN_RE.test(bare)) return null
  return bare
}

/** 扩展上报的单条原始访问段 */
export interface RawVisitRow {
  domain?: unknown
  startedAt?: unknown
  durationSec?: unknown
}

export interface CleanVisitRow {
  domain: string
  startedAt: string
  durationSec: number
  dayKey: string
}

/**
 * 校验并归一一条上报段；不合法返回 null（脏数据绝不炸主进程）。
 * dayKey 由主进程按本地时区重算（扩展的 day_key 只做参考，不直接入库）。
 */
export function sanitizeVisitRow(row: RawVisitRow, now = new Date()): CleanVisitRow | null {
  if (typeof row !== 'object' || row === null) return null
  const domain = typeof row.domain === 'string' && row.domain.length <= 100 ? row.domain.toLowerCase() : ''
  if (!DOMAIN_RE.test(domain)) return null
  const startedAt = typeof row.startedAt === 'string' ? row.startedAt : ''
  const t = new Date(startedAt)
  if (Number.isNaN(t.getTime())) return null
  // 只接受最近 48 小时内的记录（拒绝时钟错乱/重放）
  const age = now.getTime() - t.getTime()
  if (age < -30 * 60 * 1000 || age > 48 * 3600 * 1000) return null
  const dur = row.durationSec
  if (typeof dur !== 'number' || !Number.isFinite(dur)) return null
  const durationSec = Math.round(dur)
  if (durationSec < 1 || durationSec > MAX_SEGMENT_SECONDS) return null
  return {
    domain,
    startedAt: t.toISOString(),
    durationSec,
    dayKey: localDayKeyOf(t)
  }
}

/** 本地日期键（与 shared/types.localDayKey 同口径，此处复制避免循环依赖） */
function localDayKeyOf(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/** 伴生服务状态（设置页展示；bridgeDir/extensionDir 为主进程 userData 下的绝对路径） */
export interface CompanionStatus {
  bridgeDir: string
  extensionDir: string
  port: number
  registeredChrome: boolean
  registeredEdge: boolean
  lastSeenAt: string | null
  /** 2 分钟内有过扩展心跳/上报 */
  connected: boolean
  extensionVersion: string
}

/** 按域名聚合并排序（日报/未来统计共用） */
export function topWebDomains(
  visits: WebVisitRecord[],
  limit = 8
): Array<{ domain: string; seconds: number; visits: number }> {
  const map = new Map<string, { seconds: number; visits: number }>()
  for (const v of visits) {
    const cur = map.get(v.domain) ?? { seconds: 0, visits: 0 }
    cur.seconds += v.durationSec
    cur.visits += 1
    map.set(v.domain, cur)
  }
  return [...map.entries()]
    .map(([domain, v]) => ({ domain, ...v }))
    .sort((a, b) => b.seconds - a.seconds)
    .slice(0, limit)
}

/** 日报「网站使用」段的文案数据：top N + 总时长 */
export function webReportSection(
  visits: WebVisitRecord[]
): { top: Array<{ domain: string; text: string }>; totalText: string } | null {
  if (visits.length === 0) return null
  const top = topWebDomains(visits, 3)
  const total = visits.reduce((s, v) => s + v.durationSec, 0)
  return {
    top: top.map((t) => ({ domain: t.domain, text: humanDuration(t.seconds) })),
    totalText: humanDuration(total)
  }
}
