/**
 * 小熊蕃茄 —— 网站拦截二期(DNR 规则构建,纯函数)
 *
 * 伴生扩展定时 GET /rules 拉取载荷,chrome.declarativeNetRequest.updateDynamicRules 生效。
 * 温和哲学:只在「开关开 + 专注中 + 名单非空」时下发规则;休息/空闲一律放行。
 */

/** 下发给扩展的动态规则(declarativeNetRequest.Rule 的 JSON 子集) */
export interface DnrRuleJson {
  id: number
  priority: number
  action: { type: 'redirect'; redirect: { extensionPath: string } }
  condition: { urlFilter: string; resourceTypes: string[] }
}

/** GET /rules 的响应载荷 */
export interface BlockRulePayload {
  /** true = 扩展应加载 rules;false = 应清空全部动态规则 */
  enabled: boolean
  rules: DnrRuleJson[]
}

/** 被拦后的提示页(扩展内置) */
export const BLOCKED_PAGE_PATH = '/blocked.html'

/** 名单与规则 id 上限(扩展侧按 1..BLOCK_RULE_ID_MAX 固定清理) */
export const BLOCK_RULE_ID_MAX = 200
const MAX_DOMAIN_LEN = 100

/**
 * 规范化一个用户输入的域名:小写、去协议/路径/端口/尾点、去 www.。
 * 拒绝:本机/局域网/纯 IP、无点、非法字符、超长。非法输入返回 null。
 */
export function normalizeBlockDomain(raw: string): string | null {
  if (typeof raw !== 'string') return null
  let s = raw.trim().toLowerCase()
  if (!s) return null
  s = s.replace(/^[a-z][a-z0-9+.-]*:\/\//, '') // 协议头
  s = s.split('/')[0].split('?')[0].split('#')[0]
  s = s.split(':')[0] // 端口
  s = s.replace(/\.$/, '') // 尾点
  if (!s) return null
  if (s === 'localhost' || s.endsWith('.localhost')) return null
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(s)) return null // IPv4
  if (s.startsWith('www.')) s = s.slice(4)
  if (!s || s.length > MAX_DOMAIN_LEN) return null
  if (!/^[a-z0-9.-]+$/.test(s)) return null
  if (!s.includes('.') || s.includes('..') || s.startsWith('.') || s.endsWith('.')) return null
  return s
}

/** 域名列表 → 规范化去重后的干净名单(上限 BLOCK_RULE_ID_MAX 条) */
export function cleanBlocklist(domains: string[]): string[] {
  if (!Array.isArray(domains)) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const d of domains.slice(0, BLOCK_RULE_ID_MAX * 3)) {
    const n = normalizeBlockDomain(String(d))
    if (n && !seen.has(n)) {
      seen.add(n)
      out.push(n)
      if (out.length >= BLOCK_RULE_ID_MAX) break
    }
  }
  return out
}

/** 干净名单 → DNR 动态规则(id 从 1 递增;||domain 匹配自身及全部子域) */
export function buildBlockRules(domains: string[]): DnrRuleJson[] {
  return cleanBlocklist(domains).map((d, i) => ({
    id: i + 1,
    priority: 1,
    action: { type: 'redirect', redirect: { extensionPath: BLOCKED_PAGE_PATH } },
    condition: { urlFilter: '||' + d, resourceTypes: ['main_frame'] }
  }))
}

/** 当前应下发的拦截载荷(温和联动:enabled && focusActive 才拦) */
export function buildBlockPayload(ctx: { enabled: boolean; domains: string[]; focusActive: boolean }): BlockRulePayload {
  const on = !!(ctx && ctx.enabled && ctx.focusActive && Array.isArray(ctx.domains) && ctx.domains.length > 0)
  return { enabled: on, rules: on ? buildBlockRules(ctx.domains) : [] }
}

