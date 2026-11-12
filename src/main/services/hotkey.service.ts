/**
 * 小熊蕃茄 —— 全局快捷键（MVP 固定键位，P1 开放自定义）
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
  constructor(private actions: HotkeyActions) {}

  registerAll(): void {
    try {
      globalShortcut.register('Alt+Shift+S', () => this.actions.onToggle())
      globalShortcut.register('Alt+Shift+Q', () => this.actions.onQuickAdd())
      globalShortcut.register('Alt+Shift+N', () => this.actions.onQuickNote())
      globalShortcut.register('Alt+Shift+M', () => this.actions.onShowMain())
    } catch (e) {
      void e // 快捷键被占用时仅跳过
    }
  }

  unregisterAll(): void {
    globalShortcut.unregisterAll()
  }
}
