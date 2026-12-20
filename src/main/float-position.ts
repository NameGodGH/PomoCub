/**
 * 悬浮窗位置恢复的纯逻辑（不依赖 electron，便于单测）
 */

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

/**
 * 计算悬浮窗恢复位置：保存位置若与任一显示器矩形相交（哪怕一个像素）则沿用，
 * 否则（拔了副屏 / 改了分辨率导致位置落在屏外）回退到默认角落。
 */
export function floatRestorePosition(
  saved: { x: number; y: number } | null | undefined,
  displayBounds: Rect[],
  size: { width: number; height: number },
  fallback: { x: number; y: number }
): { x: number; y: number } {
  if (saved) {
    const l = saved.x
    const t = saved.y
    const r = saved.x + size.width
    const b = saved.y + size.height
    const onScreen = displayBounds.some(
      (d) => l < d.x + d.width && r > d.x && t < d.y + d.height && b > d.y
    )
    if (onScreen) return { x: saved.x, y: saved.y }
  }
  return fallback
}
