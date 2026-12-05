/**
 * 悬浮窗点击穿透模式解析（纯逻辑，FloatApp 与测试共用）
 *
 * 设计：开启穿透后窗口默认 ignoreMouseEvents+forward（点击穿到下层课件），
 * 鼠标移入窗口（forward 转发的 mousemove）→ interactive 恢复可点；
 * 移出（mouseleave）→ passthrough 重新穿透。网课不挡课件的同时悬浮窗仍可操作。
 */
export type ClickThroughMode = 'interactive' | 'passthrough'
export type ClickThroughEvent = 'pointer-move' | 'pointer-leave' | 'feature-on' | 'feature-off'

export function resolveClickThroughMode(event: ClickThroughEvent): ClickThroughMode {
  switch (event) {
    case 'pointer-move':
    case 'feature-off':
      return 'interactive'
    case 'pointer-leave':
    case 'feature-on':
      return 'passthrough'
  }
}
