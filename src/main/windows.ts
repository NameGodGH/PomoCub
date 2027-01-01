/**
 * 小熊番茄 —— 窗口管理（主窗 / 悬浮窗 / 强拦截遮挡层 / 快速捕捉）
 */
import type { RestRemindPayload } from '../shared/rest-reminder'
import { BrowserWindow, Menu, screen, shell } from 'electron'
import { join } from 'node:path'
import { existsSync } from 'node:fs'
import type { AppSettings } from '../shared/types'
import { floatRestorePosition } from './float-position'

export type BroadcastEvent =
  | { type: 'snapshot'; data: unknown }
  | { type: 'bear'; data: { kind: string; message: string } }
  | { type: 'shield'; data: { action: 'show' | 'hide'; processName?: string } }
  | { type: 'settings-changed'; data: AppSettings }
  | { type: 'tasks-changed'; data?: unknown }
  | { type: 'note-added'; data: { content: string } }
  | { type: 'rest-remind'; data: RestRemindPayload }
  | { type: 'quickadd-done'; data?: unknown }
  | { type: 'day-changed'; data: { dayKey: string } }

const PRELOAD = join(__dirname, '../preload/index.js')

function rendererUrl(hash?: string): string {
  // electron-vite dev server
  if (process.env['ELECTRON_RENDERER_URL']) {
    const base = process.env['ELECTRON_RENDERER_URL'] as string
    return hash ? `${base}/#${hash}` : base
  }
  const file = join(__dirname, '../renderer/index.html')
  return hash ? `file://${file}#${hash}` : `file://${file}`
}

/**
 * 右键菜单：选中文本→复制；输入框→粘贴/全选（配合全局 user-select: text）
 */
function attachContextMenu(win: BrowserWindow): void {
  win.webContents.on('context-menu', (_e, params) => {
    const items: Electron.MenuItemConstructorOptions[] = []
    if (params.selectionText) items.push({ role: 'copy', label: '复制' })
    if (params.isEditable) items.push({ role: 'paste', label: '粘贴' }, { role: 'selectAll', label: '全选' })
    if (items.length > 0) Menu.buildFromTemplate(items).popup({ window: win })
  })
}

function iconPath(): string | null {
  for (const p of [
    join(__dirname, '../../assets/icon-32.png'),
    join(process.cwd(), 'assets/icon-32.png')
  ]) {
    if (existsSync(p)) return p
  }
  return null
}

export class WindowManager {
  private main: BrowserWindow | null = null
  private float: BrowserWindow | null = null
  private quickadd: BrowserWindow | null = null
  private shields: BrowserWindow[] = []
  private settings: AppSettings | null = null
  private onCloseToTray: () => void = () => {}

  setSettings(s: AppSettings): void {
    this.settings = s
  }

  setCloseToTrayHandler(fn: () => void): void {
    this.onCloseToTray = fn
  }

  /* ---------- 主窗 ---------- */

  mainWindow(): BrowserWindow {
    if (this.main && !this.main.isDestroyed()) return this.main
    const win = new BrowserWindow({
      width: 1180,
      height: 780,
      minWidth: 960,
      minHeight: 620,
      show: false,
      autoHideMenuBar: true,
      icon: iconPath() ?? undefined,
      webPreferences: {
        preload: PRELOAD,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false
      }
    })
    win.on('ready-to-show', () => win.show())
    win.on('close', (e) => {
      // 关闭即最小化到托盘
      e.preventDefault()
      win.hide()
      this.onCloseToTray()
    })
    win.webContents.setWindowOpenHandler((details) => {
      void shell.openExternal(details.url)
      return { action: 'deny' }
    })
    void win.loadURL(rendererUrl())
    attachContextMenu(win)
    this.main = win
    return win
  }

  showMain(): void {
    const w = this.mainWindow()
    if (w.isMinimized()) w.restore()
    w.show()
    w.focus()
  }

  /* ---------- 悬浮窗 ---------- */

  floatWindow(): BrowserWindow {
    if (this.float && !this.float.isDestroyed()) return this.float
    const s = this.settings
    const win = new BrowserWindow({
      width: 252,
      height: 188,
      show: false,
      frame: false,
      transparent: true,
      resizable: false,
      skipTaskbar: true,
      hasShadow: false,
      alwaysOnTop: true,
      webPreferences: {
        preload: PRELOAD,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false
      }
    })
    win.setAlwaysOnTop(true, 'screen-saver')
    // 恢复保存位置前做显示器钳制：位置落在任何屏幕之外（拔副屏/改分辨率）则回默认角落
    const primary = screen.getPrimaryDisplay()
    const fallback = {
      x: primary.workArea.x + primary.workArea.width - 268,
      y: primary.workArea.y + 16
    }
    const pos = floatRestorePosition(
      s?.floatPosition,
      screen.getAllDisplays().map((d) => d.bounds),
      { width: 252, height: 188 },
      fallback
    )
    win.setPosition(pos.x, pos.y, false)
    // 初始按设置应用点击穿透（此前只在改设置时应用，启动时不生效）
    if (s?.floatClickThrough) win.setIgnoreMouseEvents(true, { forward: true })
    win.on('ready-to-show', () => {
      if (this.settings?.floatEnabled !== false) win.show()
    })
    win.on('moved', () => {
      if (!this.onFloatMoved) return
      const [x, y] = win.getPosition()
      this.onFloatMoved(x, y)
    })
    void win.loadURL(rendererUrl('float'))
    attachContextMenu(win)
    this.float = win
    return win
  }

  private onFloatMoved: ((x: number, y: number) => void) | null = null
  setFloatMovedHandler(fn: (x: number, y: number) => void): void {
    this.onFloatMoved = fn
  }

  showFloat(): void {
    const f = this.floatWindow()
    f.show()
  }

  hideFloat(): void {
    if (this.float && !this.float.isDestroyed()) this.float.hide()
  }

  setFloatClickThrough(on: boolean): void {
    if (this.float && !this.float.isDestroyed()) {
      this.float.setIgnoreMouseEvents(on, { forward: true })
    }
  }

  /* ---------- 快速捕捉 ---------- */

  quickAdd(mode: 'task' | 'note'): void {
    if (this.quickadd && !this.quickadd.isDestroyed()) {
      this.quickadd.close()
    }
    const win = new BrowserWindow({
      width: 460,
      height: 132,
      show: false,
      frame: false,
      resizable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      webPreferences: {
        preload: PRELOAD,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false
      }
    })
    win.setAlwaysOnTop(true, 'screen-saver')
    win.on('ready-to-show', () => {
      win.show()
      win.focus()
    })
    win.on('blur', () => {
      if (!win.isDestroyed()) win.close()
    })
    void win.loadURL(rendererUrl(mode === 'note' ? 'quickadd-note' : 'quickadd'))
    attachContextMenu(win)
    this.quickadd = win
  }

  /* ---------- 强拦截遮挡层（每个显示器铺满） ---------- */

  showShield(processName: string): void {
    if (this.shields.length > 0) {
      this.broadcast('shield', { action: 'show', processName })
      return
    }
    for (const display of screen.getAllDisplays()) {
      const win = new BrowserWindow({
        x: display.bounds.x,
        y: display.bounds.y,
        width: display.bounds.width,
        height: display.bounds.height,
        show: false,
        frame: false,
        fullscreen: true,
        skipTaskbar: true,
        resizable: false,
        movable: false,
        enableLargerThanScreen: true,
        alwaysOnTop: true,
        backgroundColor: '#00000000',
        webPreferences: {
          preload: PRELOAD,
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false
        }
      })
      win.setAlwaysOnTop(true, 'screen-saver')
      win.on('ready-to-show', () => win.show())
      win.setFullScreen(true)
      void win.loadURL(rendererUrl(`shield?p=${encodeURIComponent(processName)}`))
      attachContextMenu(win)
      this.shields.push(win)
    }
  }

  hideShield(): void {
    for (const w of this.shields) {
      if (!w.isDestroyed()) w.destroy()
    }
    this.shields = []
  }

  get shieldVisible(): boolean {
    return this.shields.length > 0
  }

  /* ---------- 广播 ---------- */

  broadcast(type: BroadcastEvent['type'], data?: unknown): void {
    const targets = [this.main, this.float, this.quickadd, ...this.shields]
    for (const w of targets) {
      if (w && !w.isDestroyed()) {
        w.webContents.send('pc:event', { type, data })
      }
    }
  }

  /* ---------- 任务栏进度 ---------- */

  setTaskbarProgress(remain: number, total: number): void {
    const w = this.main
    if (!w || w.isDestroyed() || total <= 0) return
    w.setProgressBar(Math.max(0, Math.min(1, remain / total)), { mode: 'normal' })
  }

  clearTaskbarProgress(): void {
    const w = this.main
    if (w && !w.isDestroyed()) w.setProgressBar(-1)
  }

  destroyAll(): void {
    this.hideShield()
    for (const w of [this.main, this.float, this.quickadd]) {
      if (w && !w.isDestroyed()) w.destroy()
    }
    this.main = null
    this.float = null
    this.quickadd = null
  }
}
