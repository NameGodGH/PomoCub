/**
 * IPC 入参兜底（纯函数，零依赖）
 * 渲染层送来的一切都当不可信输入：非法值不能进 SQL 绑定，也不能让渲染层的 Promise.all 整体 reject。
 */

/** 数字或数字字符串 → 有限数；其余（null/undefined/''/'abc'/对象/NaN/Infinity）→ null */
function finiteOrNull(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v)
    return Number.isFinite(n) ? n : null
  }
  return null
}

/** 正整数 id：0、负数、小数（截断后 ≤0）、空串、非数字一律返回 null */
export function positiveIntOrNull(v: unknown): number | null {
  const n = finiteOrNull(v)
  if (n === null) return null
  const t = Math.trunc(n)
  return t > 0 ? t : null
}

/** 夹到 [min, max] 的整数；非法值退回 fallback（fallback 由调用方保证在区间内） */
export function clampInt(v: unknown, min: number, max: number, fallback: number): number {
  const n = finiteOrNull(v)
  if (n === null) return fallback
  return Math.min(max, Math.max(min, Math.trunc(n)))
}
