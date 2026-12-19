/**
 * 小熊番茄 —— 系统托盘（常驻：倒计时 tooltip + 快捷菜单）
 */
import { Tray, Menu, nativeImage, app } from 'electron'
import { join } from 'node:path'
import { existsSync } from 'node:fs'
import type { PomodoroSnapshot } from '../../shared/types'
import { daysUntilGaokao } from '../../shared/types'

export interface TrayActions {
  showMain(): void
  toggleFloat(show: boolean): void
  startOrPause(): void
  openQuickAdd(): void
  quit(): void
  toggleFloatClickThrough(): void
}

export class TrayService {
  private tray: Tray | null = null
  private lastSnapshot: PomodoroSnapshot | null = null
  private gaokaoDate = ''
  private floatVisible = true
  private floatClickThrough = false
  /** 每日专注目标（0 = 关闭） */
  private dailyGoal = 0

  constructor(private actions: TrayActions) {}

  private iconFile(): string {
    const focus = this.isFocusState(this.lastSnapshot?.state)
    const candidates = focus
      ? [join(process.cwd(), 'assets/tray-16.png'), join(__dirname, '../../assets/tray-16.png')]
      : [join(process.cwd(), 'assets/tray-16-bw.png'), join(__dirname, '../../assets/tray-16-bw.png')]
    for (const p of candidates) if (existsSync(p)) return p
    return candidates[0]
  }

  init(gaokaoDate: string): void {
    this.gaokaoDate = gaokaoDate
    this.tray = new Tray(nativeImage.createFromPath(this.iconFile()))
    this.tray.setToolTip(this.tooltipText())
    this.rebuildMenu()
    this.tray.on('double-click', () => this.actions.showMain())
  }

  setGaokaoDate(d: string): void {
    this.gaokaoDate = d
    this.updateTooltip()
  }

  setFloatVisible(v: boolean): void {
    this.floatVisible = v
    this.rebuildMenu()
  }

  setClickThroughActive(v: boolean): void {
    this.floatClickThrough = v
    this.rebuildMenu()
  }

  setDailyGoal(n: number): void {
    this.dailyGoal = n
    this.updateTooltip()
  }

  onSnapshot(s: PomodoroSnapshot): void {
    const stateChanged =
      !this.lastSnapshot || this.lastSnapshot.state !== s.state || this.lastSnapshot.remainSeconds - s.remainSeconds > 60
    const iconFlipped = this.isFocusState(this.lastSnapshot?.state) !== this.isFocusState(s.state)
    this.lastSnapshot = s
    this.updateTooltip()
    if (iconFlipped) this.refreshIcon() // 专注/暂停 ↔ 其他状态：彩色 ↔ 黑白图标
    if (stateChanged) this.rebuildMenu()
  }

  private isFocusState(state?: PomodoroSnapshot['state']): boolean {
    return state === 'focusing' || state === 'paused'
  }

  private refreshIcon(): void {
    if (!this.tray) return
    this.tray.setImage(nativeImage.createFromPath(this.iconFile()))
  }

  private tooltipText(): string {
    const s = this.lastSnapshot
    const days = this.gaokaoDate ? daysUntilGaokao(this.gaokaoDate) : null
    const goal =
      this.dailyGoal > 0 && s ? ` · 🍅 ${s.completedToday}/${this.dailyGoal}` : ''
    if (s && (s.state === 'focusing' || s.state === 'paused')) {
      const mm = String(Math.floor(s.remainSeconds / 60)).padStart(2, '0')
      const ss = String(s.remainSeconds % 60).padStart(2, '0')
      const state = s.state === 'paused' ? '已暂停' : '剩余'
      return `小熊番茄 · ${state} ${mm}:${ss}${days !== null ? ` · 距高考 ${days} 天` : ''}${goal}`
    }
    if (s && (s.state === 'break' || s.state === 'long-break')) {
      const mm = String(Math.floor(s.remainSeconds / 60)).padStart(2, '0')
      const ss = String(s.remainSeconds % 60).padStart(2, '0')
      return `小熊番茄 · 休息中 ${mm}:${ss}${days !== null ? ` · 距高考 ${days} 天` : ''}${goal}`
    }
    return `小熊番茄 · 准备好了吗${days !== null ? ` · 距高考 ${days} 天` : ''}${goal}`
  }

  private updateTooltip(): void {
    if (this.tray) this.tray.setToolTip(this.tooltipText())
  }

  private rebuildMenu(): void {
    if (!this.tray) return
    const s = this.lastSnapshot
    let toggleLabel = '开始专注 (Alt+Shift+S)'
    if (s?.state === 'focusing') toggleLabel = '暂停专注'
    else if (s?.state === 'paused') toggleLabel = '继续专注'
    else if (s?.state === 'break' || s?.state === 'long-break') toggleLabel = '跳过休息'

    const menu = Menu.buildFromTemplate([
      { label: toggleLabel, click: () => this.actions.startOrPause() },
      { label: '快速添加任务 (Alt+Shift+Q)', click: () => this.actions.openQuickAdd() },
      { type: 'separator' },
      {
        label: this.floatVisible ? '隐藏悬浮窗' : '显示悬浮窗',
        click: () => this.actions.toggleFloat(!this.floatVisible)
      },
      {
        label: this.floatClickThrough
          ? '悬浮窗点击穿透：已开启（点击关闭）'
          : '悬浮窗点击穿透：已关闭（点击开启）',
        click: () => this.actions.toggleFloatClickThrough()
      },
      { label: '打开主界面', click: () => this.actions.showMain() },
      { type: 'separator' },
      { label: '退出小熊番茄', click: () => this.actions.quit() }
    ])
    this.tray.setContextMenu(menu)
  }

  destroy(): void {
    if (this.tray) {
      this.tray.destroy()
      this.tray = null
    }
  }
}

export { app }
