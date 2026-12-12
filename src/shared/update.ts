/**
 * 小熊番茄 —— 版本比较（纯函数，渲染层与主进程共用）
 *
 * 只关心「主.次.补丁」三段数字；忽略 v 前缀、预发布与构建后缀。
 * 不做完整 semver 语义（本项目发版不使用预发布标签，保持简单诚实）。
 */
export function parseVersion(v: string): number[] {
  const core = v.trim().replace(/^v/i, '').split(/[-+]/)[0]
  const parts = core.split('.').map((n) => parseInt(n, 10) || 0)
  while (parts.length < 3) parts.push(0)
  return parts.slice(0, 3)
}

/** a < b → -1；a = b → 0；a > b → 1 */
export function compareVersions(a: string, b: string): number {
  const pa = parseVersion(a)
  const pb = parseVersion(b)
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] < pb[i] ? -1 : 1
  }
  return 0
}

export function isNewerVersion(candidate: string, current: string): boolean {
  return compareVersions(candidate, current) > 0
}
