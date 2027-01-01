/**
 * 小熊番茄 PomoCub —— 主进程入口
 *
 * 装配顺序：单实例锁 → 日志 → 数据库 → 设置 → 窗口管理 → 状态机 →
 *           窗口监测 → 托盘 → 快捷键 → IPC → 启动窗口 → 恢复状态
 */
import { app, dialog } from 'electron'
import { openDatabase, closeDatabase, localDayKey } from './db'
import { distractionsRepo, settingsRepo, subjectsRepo, tasksRepo } from './db/repos'
import { createSqliteStore } from './store.sqlite'
import { PomodoroEngine } from './services/pomodoro.service'
import { MonitorService } from './services/monitor.service'
import { SleepGuardService } from './services/sleep-guard.service'
import { CompanionService } from './services/companion.service'
import { RestReminderService } from './services/rest-reminder.service'
import { DayRolloverService } from './services/day-rollover.service'
import { nowMinutes } from '../shared/sleep'
import { TrayService } from './services/tray.service'
import { HotkeyService } from './services/hotkey.service'
import { WindowManager } from './windows'
import { registerIpc } from './ipc'
import { initLogger, log } from './logger'
import { checkForUpdate, type UpdateCheckResult } from './services/update.service'
import type { AppSettings, PomodoroSnapshot } from '../shared/types'
import { daysUntilGaokao } from '../shared/types'

/* ---------- 测试隔离（仅自动化验证使用：POMOCUB_DATA_DIR 指向临时库，绝不触碰用户数据） ---------- */
const testDataDir = process.env.POMOCUB_DATA_DIR
if (testDataDir) {
  app.setPath('userData', testDataDir)
}

/* ---------- 全局引用（Electron 禁止在模块顶层之后使用 GC 敏感对象） ---------- */
let settings: AppSettings
let windows: WindowManager
let engine: PomodoroEngine
/** 网站拦截专注状态同步桥(registerApp 里指向 companion.setBlockContext) */
let syncBlockFocus: ((focusing: boolean) => void) | null = null
/** 最近一次快照是否专注中(变化才推) */
let blockFocusing = false
let monitor: MonitorService
let tray: TrayService
let restReminder: RestReminderService | null = null
let hotkey: HotkeyService
let tickTimer: ReturnType<typeof setInterval> | null = null
let updateTimer: NodeJS.Timeout | null = null

/* ---------- 单实例 ---------- */
const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    windows?.showMain()
  })

  void app.whenReady().then(main)
}

async function main(): Promise<void> {
  // 启动链路任何一步失败（数据库损坏/FFI 加载失败等）都要可见：日志 + 弹窗，而不是静默白屏
  try {
    await mainInner()
  } catch (err) {
    log.error('启动失败', err)
    dialog.showErrorBox('小熊番茄启动失败', String(err))
    app.quit()
  }
}

async function mainInner(): Promise<void> {
  initLogger(app.getPath('userData'))
  const db = openDatabase(app.getPath('userData'))
  ;(globalThis as Record<string, unknown>).__pomocubDb = db
  settings = settingsRepo.load(db)

  windows = new WindowManager()
  windows.setSettings(settings)
  windows.setCloseToTrayHandler(() => {
    windows.broadcast('bear', { kind: 'info', message: '小熊还在托盘陪着你哦～' })
  })
  windows.setFloatMovedHandler((x, y) => {
    settings.floatPosition = { x, y }
    scheduleFloatSave()
  })

  /* ---------- 番茄状态机 ---------- */
  const store = createSqliteStore(getDb())
  engine = new PomodoroEngine(
    store,
    () => settings,
    {
      onSnapshot: (s) => onSnapshot(s),
      onStarted: () => {
        windows.broadcast('bear', { kind: 'cheer', message: '我们开始吧！小熊陪你一起加油～' })
      },
      onPaused: () => {
        windows.broadcast('bear', { kind: 'info', message: '休息一下也没关系，记得回来哦。' })
      },
      onResumed: () => {
        windows.broadcast('bear', { kind: 'cheer', message: '欢迎回来！我们继续。' })
      },
      onCompleted: (rec, next) => {
        windows.broadcast('bear', {
          kind: 'cheer',
          message:
            next === 'idle'
              ? '完成一个专注！小熊为你鼓掌🎉'
              : '这个番茄完成得漂亮！去休息一下吧～'
        })
        void rec
      },
      onAbandoned: () => {
        windows.broadcast('bear', { kind: 'comfort', message: '没关系，下一个我们再一起努力。' })
      },
      onBreakFinished: () => {
        windows.broadcast('bear', { kind: 'cheer', message: '休息结束，准备好了就继续吧！' })
      }
    }
  )
  engine.setSubjectResolver((subjectId) => {
    const s = subjectsRepo.list(getDb()).find((x) => x.id === subjectId)
    return s ? { name: s.name, color: s.color } : { name: '', color: '' }
  })

  /* ---------- 窗口监测 ---------- */
  monitor = new MonitorService({
    getSettings: () => settings,
    shouldMonitor: () => {
      const st = engine.currentState
      if (st === 'focusing') return { active: settings.monitorEnabled, guardMode: engine.currentGuardMode ?? settings.guardMode }
      // paused：用户主动暂停＝主动歇一下，不监测分心、不弹提醒（分心统计只属于专注中的时间）
      if (st === 'break' || st === 'long-break') {
        // 强拦截休息期可选保持拦截
        if (settings.breakGuardCover && settings.guardMode === 'strict') {
          return { active: settings.monitorEnabled, guardMode: 'strict' }
        }
      }
      return { active: false, guardMode: 'gentle' }
    },
    isShielding: () => windows.shieldVisible,
    onEvent: (e) => {
      if (e.type === 'wander-start') {
        windows.broadcast('bear', {
          kind: 'remind',
          message: `小熊看到你打开了「${e.info.processName.replace('.exe', '')}」，我们回到任务上吧！`
        })
      } else if (e.type === 'forced-start') {
        windows.showShield(e.info.processName)
      } else if (e.type === 'forced-end') {
        if (!engine.isFocusing) {
          // 放弃/结束：立刻撤遮挡
          windows.hideShield()
        } else {
          // 回到合法窗口：稍等一拍再撤，避免误闪
          setTimeout(() => {
            if (engine.isFocusing) windows.hideShield()
          }, 1500)
        }
      } else if (e.type === 'away-end') {
        windows.broadcast('bear', {
          kind: 'away-ask',
          message: `刚才离开了一小会儿（${Math.round(e.durationSec / 60)} 分钟），去休息了吗？`
        })
      }
    },
    recordDistraction: (kind, info, startedAt) => {
      return distractionsRepo.insert(getDb(), {
        pomodoroId: engine.currentRecordId,
        processName: info?.processName ?? '(离开)',
        windowTitle: info?.windowTitle ?? '',
        dayKey: localDayKey(),
        startedAt,
        endedAt: null,
        durationSec: 0,
        kind,
        isFalsePositive: false
      })
    },
    closeDistraction: (id, endedAt, durationSec) => {
      distractionsRepo.close(getDb(), id, endedAt, durationSec)
    }
  })

  /* ---------- 托盘 / 快捷键 ---------- */
  tray = new TrayService({
    showMain: () => windows.showMain(),
    toggleFloat: (show) => {
      settings = { ...settings, floatEnabled: show }
      settingsRepo.save(getDb(), settings)
      windows.setSettings(settings)
      tray.setFloatVisible(show)
      if (show) windows.showFloat()
      else windows.hideFloat()
      windows.broadcast('settings-changed', settings)
    },
    startOrPause: () => toggleStartPause(),
    openQuickAdd: () => windows.quickAdd('task'),
    quit: () => quitApp(),
    toggleFloatClickThrough: () => {
      const next = !settings.floatClickThrough
      settings = { ...settings, floatClickThrough: next }
      settingsRepo.save(getDb(), settings)
      windows.setSettings(settings)
      windows.setFloatClickThrough(next)
      tray.setClickThroughActive(next)
      windows.broadcast('settings-changed', settings)
    }
  })
  tray.init(settings.gaokaoDate)
  tray.setDailyGoal(settings.dailyGoalPomodoros)
  tray.setFloatVisible(settings.floatEnabled)
  tray.setClickThroughActive(settings.floatClickThrough === true)

  hotkey = new HotkeyService({
    onToggle: () => toggleStartPause(),
    onQuickAdd: () => windows.quickAdd('task'),
    onQuickNote: () => windows.quickAdd('note'),
    onShowMain: () => windows.showMain()
  }, log)
  hotkey.registerAll()

  /* ---------- IPC ---------- */
/* ---------- 就寝锁 ---------- */
  const sleepGuard = new SleepGuardService({
    getSettings: () => settings,
    showSleepShield: () => windows.showShield('__sleep__'),
    hideShield: () => windows.hideShield(),
    log
  })
  const sleepGuardTimer = setInterval(() => {
    sleepGuard.tick(nowMinutes(), localDayKey())
  }, 60_000)
  sleepGuardTimer.unref()

  /* ---------- 休息提醒（护眼/喝水/站立，60s 调度；休息段不提醒） ---------- */
  restReminder = new RestReminderService({
    getConfig: () => settings.restReminder,
    isResting: () => engine.currentState === 'break' || engine.currentState === 'long-break',
    broadcast: (payload) => windows.broadcast('rest-remind', payload)
  })
  restReminder.apply(settings.restReminder)

  /* ---------- 浏览器伴生（网站统计桥；注册动作留给设置页显式触发） ---------- */
  const companion = new CompanionService({ db: getDb(), userDataDir: () => app.getPath('userData'), log })
  companion.setEnabled(settings.webStatsEnabled !== false)
  await companion.start().catch((e) => log.warn('[companion] start failed: ' + String(e)))
  syncBlockFocus = (focusing) => {
    companion.setBlockContext({
      enabled: settings.webBlockEnabled === true,
      domains: Array.isArray(settings.webBlocklist) ? settings.webBlocklist : [],
      focusActive: focusing
    })
  }

  registerIpc({
    db: getDb(),
    engine,
    monitor,
    windows,
    companion,
    getSettings: () => settings,
    saveSettings: (patch) => {
      settings = { ...settings, ...patch }
      settingsRepo.save(getDb(), settings)
      return settings
    },
    sleepGuard,
    onSettingsChanged: (s) => {
      // 内存变量必须回写：备份导入等不经 saveSettings 的路径，闭包（拦截名单/就寝锁/白名单/更新检查）才能读到新值
      settings = s
      windows.setSettings(s)
      tray.setGaokaoDate(s.gaokaoDate)
      tray.setClickThroughActive(s.floatClickThrough === true)
      tray.setDailyGoal(s.dailyGoalPomodoros)
      restReminder?.apply(s.restReminder)
      companion.setEnabled(s.webStatsEnabled !== false)
      companion.setBlockContext({
        enabled: s.webBlockEnabled === true,
        domains: Array.isArray(s.webBlocklist) ? s.webBlocklist : [],
        focusActive: blockFocusing
      })
      // 副作用统一收拢在这里，设置页 patch 与备份导入走同一套：
      // 开机自启显式传 openAtLogin（Electron 缺省 false，不传等于移除登录项——曾经「开启自启」从未生效）
      app.setLoginItemSettings({ openAtLogin: s.autoLaunch === true, openAsHidden: true, path: process.execPath, args: ['--hidden'] })
      if (s.floatEnabled === true) windows.showFloat()
      if (s.floatEnabled === false) windows.hideFloat()
      windows.setFloatClickThrough(s.floatClickThrough === true)
      windows.broadcast('settings-changed', s)
    },
    checkUpdate: (manual) => runUpdateCheck(manual)
  })

  /* ---------- 启动窗口 ---------- */
  windows.mainWindow()
  if (settings.floatEnabled) windows.floatWindow()
  if (settings.autoLaunch) {
    // openAtLogin 必须显式 true（缺省 false 会移除登录项）
    app.setLoginItemSettings({ openAtLogin: true, openAsHidden: true, path: process.execPath, args: ['--hidden'] })
  }
  if (!process.argv.includes('--hidden')) windows.showMain()

  /* ---------- 恢复 + 驱动 ---------- */
  if (engine.restore()) {
    // 崩溃恢复继续专注时，内存里的科目白名单已丢：按恢复的任务重算
    const tid = engine.currentTaskId
    if (tid) {
      const t = tasksRepo.byId(db, tid)
      const subj = t?.subjectId ? subjectsRepo.list(db).find((s) => s.id === t.subjectId) : undefined
      if (subj) monitor.setSubjectExtras(tid, settings.subjectWhitelistMap[subj.name] ?? [])
    }
  }
  monitor.start(1000)

  /* ---------- 跨天：应用常挂着过夜，本地日一变就通知全窗口换天 ---------- */
  const dayRollover = new DayRolloverService({
    onChange: (dayKey) => {
      // 渲染层收到后刷新今日待办/周进度/统计页高亮（Tasks 页原先没人守望，会停在前一天）
      windows.broadcast('day-changed', { dayKey })
      // 重推快照：completedToday 按新本地日重算，托盘/悬浮窗/今日页的「今日番茄数」一起归零
      onSnapshot(engine.snapshot())
      log.info('跨天：进入 ' + dayKey)
    }
  })

  tickTimer = setInterval(() => {
    engine.tick()
    dayRollover.check()
  }, 1000)
  /* ---------- 检查更新（opt-in：设置开启才查；发现新版用小熊气泡提醒一次） ---------- */
  const runUpdateCheck = (manual: boolean): Promise<UpdateCheckResult> => {
    if (!manual && !settings.checkUpdates) {
      return Promise.resolve({ ok: false, current: app.getVersion(), error: '未开启自动检查' })
    }
    return checkForUpdate(app.getVersion()).then((r) => {
      if (r.ok && r.hasUpdate) {
        windows.broadcast('bear', { kind: 'info', message: '发现新版本 ' + r.latest + '！到 设置 → 关于 获取下载链接 🎉' })
        log.info('发现新版本：' + r.latest + '（当前 ' + r.current + '）')
      }
      return r
    })
  }
  if (settings.checkUpdates) void runUpdateCheck(false)
  updateTimer = setInterval(() => void runUpdateCheck(false), 24 * 60 * 60 * 1000)
  updateTimer.unref?.()


  log.info('小熊番茄已就绪')

  app.on('activate', () => {
    windows.showMain()
  })
}

/* ---------- 快捷键：开始/暂停/继续/跳过 ---------- */
function toggleStartPause(): void {
  const st = engine.currentState
  if (st === 'focusing') {
    const ok = engine.pause()
    if (!ok) windows.broadcast('bear', { kind: 'remind', message: '严格模式不能暂停，坚持就是胜利！' })
  } else if (st === 'paused') {
    engine.resume()
  } else if (st === 'break' || st === 'long-break') {
    engine.skipBreak()
  } else {
    // idle：以上次模式快速开始（无任务绑定，先清掉上一次的科目放行名单）
    monitor?.setSubjectExtras(null, [])
    void engine.start({ mode: 'pomodoro', discipline: settings.discipline, guardMode: settings.guardMode })
  }
}

/* ---------- 快照广播 ---------- */
function onSnapshot(s: PomodoroSnapshot): void {
  windows.broadcast('snapshot', s)
  const focusing = s.state === 'focusing'
  if (focusing !== blockFocusing) {
    blockFocusing = focusing
    syncBlockFocus?.(focusing)
  }
  tray.onSnapshot(s)
  if (s.state === 'focusing' && s.mode !== 'stopwatch' && s.totalSeconds > 0) {
    windows.setTaskbarProgress(s.remainSeconds, s.totalSeconds)
  } else {
    windows.clearTaskbarProgress()
  }
}

function getDb() {
  return (globalThis as Record<string, unknown>).__pomocubDb as ReturnType<typeof openDatabase>
}

/* ---------- 退出 ---------- */
let isQuitting = false // app.quit() 会再次触发 before-quit，防重入死循环/僵尸进程
function quitApp(): void {
  if (isQuitting) return
  isQuitting = true
  flushFloatSave() // 防抖窗口期内的最后一次拖动位置，退出前如实落库
  if (tickTimer) clearInterval(tickTimer)
  monitor?.stop()
  hotkey?.unregisterAll()
  tray?.destroy()
  engine?.abandon('应用退出', false) // 进行中记录如实关闭；退出不再广播安慰气泡
  windows?.destroyAll()
  closeDatabase()
  app.quit()
}

app.on('before-quit', (e) => {
  if (isQuitting) return // quitApp 主动发起的退出，放行
  e.preventDefault()
  quitApp()
})

app.on('window-all-closed', () => {
  // 托盘常驻，不退出
})

/* ---------- 浮窗位置落库防抖：moved 每帧都触发，直接写库太密 ---------- */
let floatSaveTimer: ReturnType<typeof setTimeout> | null = null
function scheduleFloatSave(): void {
  if (floatSaveTimer) clearTimeout(floatSaveTimer)
  floatSaveTimer = setTimeout(() => {
    floatSaveTimer = null
    settingsRepo.save(getDb(), settings)
  }, 400)
}
function flushFloatSave(): void {
  if (!floatSaveTimer) return
  clearTimeout(floatSaveTimer)
  floatSaveTimer = null
  settingsRepo.save(getDb(), settings)
}
