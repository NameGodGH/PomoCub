/**
 * 小熊番茄 —— 全局快捷键（MVP 固定键位，P1 开放自定义）
 *
 *  Alt+Shift+S  开始 / 暂停 / 继续 / 跳过休息
 *  Alt+Shift+Q  快速添加任务（迷你窗）
 *  Alt+Shift+N  专注速记（迷你窗·速记模式）
 *  Alt+Shift+M  呼出主界面
 */
import { globalShortcut } from 'electron'

export interface HotkeyActions {
  onToggle(): void
  onQuickAdd(): void
  onQuickNote(): void
  onShowMain(): void
}

export class HotkeyService {
  constructor(private actions: HotkeyActions, private log?: { warn(msg: string): void }) {}

  registerAll(): void {
    const bindings: Array<[string, () => void]> = [
      ['Alt+Shift+S', () => this.actions.onToggle()],
      ['Alt+Shift+Q', () => this.actions.onQuickAdd()],
      ['Alt+Shift+N', () => this.actions.onQuickNote()],
      ['Alt+Shift+M', () => this.actions.onShowMain()]
    ]
    for (const [accelerator, fn] of bindings) {
      try {
        // 注意：register 被占用时返回 false 而不是抛异常，必须检查返回值
        const ok = globalShortcut.register(accelerator, fn)
        if (!ok) this.log?.warn('[hotkey] 快捷键注册失败（可能被其他软件占用）：' + accelerator)
      } catch (e) {
        this.log?.warn('[hotkey] 快捷键注册异常：' + accelerator + ' ' + String(e))
      }
    }
  }

  unregisterAll(): void {
    globalShortcut.unregisterAll()
  }
}
