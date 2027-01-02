/**
 * 小熊番茄 —— 渲染层 IPC 封装
 */
import type {
  AppSettings,
  DistractionRecord,
  PomodoroRecord,
  PomodoroSnapshot,
  QuickNoteHistory,
  QuickNoteRecord,
  Subject,
  Task,
  TodaySummary
} from '../../shared/types'
import type { ForegroundInfo, HeatmapStats, StartPayload } from '../../shared/types'
import type { WebVisitRecord, CompanionStatus } from '../../shared/web-visit'

export const api = {
  /* 设置 */
  getSettings: () => window.pc.invoke<AppSettings>('pc:settings:get'),
  patchSettings: (patch: Partial<AppSettings>) =>
    window.pc.invoke<AppSettings>('pc:settings:patch', patch),
  setFloatClickThrough: (on: boolean) => window.pc.invoke<void>('pc:float:set-click-through', on),

  /* 科目 */
  listSubjects: () => window.pc.invoke<Subject[]>('pc:subjects:list'),
  createSubject: (name: string, color: string) =>
    window.pc.invoke<Subject | null>('pc:subjects:create', { name, color }),
  renameSubject: (id: number, name: string, color?: string) =>
    window.pc.invoke<Subject | null>('pc:subjects:rename', { id, name, color }),
  removeSubject: (id: number) => window.pc.invoke<void>('pc:subjects:remove', id),

  /* 任务 */
  listTasks: () => window.pc.invoke<Task[]>('pc:tasks:list'),
  listToday: () => window.pc.invoke<Task[]>('pc:tasks:today'),
  createTask: (t: Partial<Task> & { title: string }) =>
    window.pc.invoke<Task>('pc:tasks:create', t),
  updateTask: (id: number, patch: Partial<Task>) =>
    window.pc.invoke<Task | undefined>('pc:tasks:update', { id, patch }),
  completeTask: (id: number) => window.pc.invoke<Task | undefined>('pc:tasks:complete', id),
  reopenTask: (id: number) => window.pc.invoke<void>('pc:tasks:reopen', id),
  removeTask: (id: number) => window.pc.invoke<void>('pc:tasks:remove', id),
  postponeToday: () => window.pc.invoke<void>('pc:tasks:postpone-today'),
  addToToday: (id: number) => window.pc.invoke<void>('pc:tasks:add-to-today', id),

  /* 番茄 */
  snapshot: () => window.pc.invoke<PomodoroSnapshot>('pc:pomodoro:snapshot'),
  start: (p: StartPayload) => window.pc.invoke<PomodoroSnapshot>('pc:pomodoro:start', p),
  pause: () => window.pc.invoke<boolean>('pc:pomodoro:pause'),
  resume: () => window.pc.invoke<boolean>('pc:pomodoro:resume'),
  abandon: (reason: string) => window.pc.invoke<PomodoroSnapshot>('pc:pomodoro:abandon', { reason }),
  skipBreak: () => window.pc.invoke<PomodoroSnapshot>('pc:pomodoro:skip-break'),
  switchTask: (taskId: number) => window.pc.invoke<boolean>('pc:pomodoro:switch-task', taskId),

  /* 速记 / 快速添加 */
  quickAdd: (mode: 'task' | 'note', text: string) =>
    window.pc.invoke<{ ok: boolean }>('pc:quickadd:submit', { mode, text }),
  notesByPomodoro: (id: number) =>
    window.pc.invoke<QuickNoteRecord[]>('pc:notes:by-pomodoro', id),
  /** 手动补一条速记（挂当前番茄；无进行中记录时挂 null） */
  addNote: (content: string) => window.pc.invoke<number>('pc:notes:add', content),
  /** 删除一条速记；返回是否删成功 */
  removeNote: (id: number) => window.pc.invoke<boolean>('pc:notes:remove', id),
  /** 最近的速记（跨番茄跨天），统计页速记回看用 */
  notesRecent: (limit = 50) => window.pc.invoke<QuickNoteHistory[]>('pc:notes:recent', limit),

  /* 分心 */
  setPassword: (pw: string | null) => window.pc.invoke<AppSettings>('pc:settings:set-password', pw),
  verifyPassword: (pw: string) => window.pc.invoke<boolean>('pc:settings:verify-password', pw),
  sleepSnooze: (minutes: number) => window.pc.invoke<void>('pc:sleep:snooze', minutes),
  sleepDismiss: () => window.pc.invoke<void>('pc:sleep:dismiss'),
  examReport: (fromIso: string, toIso: string) =>
    window.pc.invoke<import('../../shared/exam').ExamReport>('pc:exam:report', { fromIso, toIso }),
  distractionsToday: () => window.pc.invoke<DistractionRecord[]>('pc:distractions:today'),
  distractionsByPomodoro: (id: number) =>
    window.pc.invoke<DistractionRecord[]>('pc:distractions:by-pomodoro', id),
  markFalsePositive: (id: number, flag: boolean) =>
    window.pc.invoke<void>('pc:distractions:mark-fp', { id, flag }),
  foregroundNow: () => window.pc.invoke<ForegroundInfo | null>('pc:monitor:foreground'),
  /** 最近一次非自身前台窗口（设置页「拾取刚才的窗口」） */
  lastForeign: () => window.pc.invoke<{ info: ForegroundInfo | null; at: string | null }>('pc:monitor:foreign-foreground'),

  /* 名单 */
  editList: (list: 'blacklist' | 'whitelist' | 'neutral', add?: string, remove?: string) =>
    window.pc.invoke<AppSettings>('pc:list:edit', { list, add, remove }),

  /* 统计 */
  statsToday: () =>
    window.pc.invoke<{ summary: TodaySummary; intercepted: number; records: PomodoroRecord[] }>(
      'pc:stats:today'
    ),
  statsSubject: () =>
    window.pc.invoke<{
      distribution: Array<{ subjectId: number | null; seconds: number; count: number }>
      subjects: Subject[]
    }>('pc:stats:subject'),
  statsTrend: (days = 7) =>
    window.pc.invoke<{
      trend: Array<{ dayKey: string; seconds: number; count: number; abandoned: number }>
    }>('pc:stats:trend', days),
  statsPersonal: () =>
    window.pc.invoke<{ longestFocusSec: number; maxPomodorosInDay: number; totalPomodoros: number }>('pc:stats:personal'),
  statsHeatmap: () => window.pc.invoke<HeatmapStats>('pc:stats:heatmap'),
  statsCalendar: () =>
    window.pc.invoke<{
      days: Array<{ dayKey: string; count: number; seconds: number; abandoned: number }>
      streak: number
      stat: {
        totalPomodoros: number
        totalSeconds: number
        currentStreak: number
        /** 历史最长连续打卡天数（成就判定用） */
        bestStreak: number
        maxPomodorosInDay: number
        longestFocusSec: number
      }
      achievements: Array<{
        def: { id: string; icon: string; name: string; desc: string; goal: number; metric: string }
        unlocked: boolean
        progress: number
      }>
    }>('pc:stats:calendar'),
  statsWeb: () => window.pc.invoke<{ records: WebVisitRecord[] }>('pc:stats:web'),
  companionStatus: () => window.pc.invoke<CompanionStatus>('pc:companion:status'),
  companionRegister: () => window.pc.invoke<CompanionStatus>('pc:companion:register'),
  companionUnregister: () => window.pc.invoke<CompanionStatus>('pc:companion:unregister'),
  companionOpenFolder: () => window.pc.invoke<string>('pc:companion:open-folder'),
  exportCsv: () => window.pc.invoke<{ ok: boolean; path?: string; error?: string }>('pc:export:csv'),

  /* 补记 */
  addManual: (taskId: number | null, subjectId: number | null, minutes: number, startedAt: string) =>
    window.pc.invoke<number>('pc:manual:add', { taskId, subjectId, minutes, startedAt }),

  /* 系统 */
  getVersion: () => window.pc.invoke<string>('pc:app:version'),
  backupExport: () => window.pc.invoke<{ ok: boolean; path?: string }>('pc:backup:export'),
  backupImport: () =>
    window.pc.invoke<{ ok: boolean; counts?: { subjects: number; tasks: number; pomodoros: number; distractions: number }; error?: string }>('pc:backup:import'),
  statsWeek: () =>
    window.pc.invoke<{ rows: { subjectId: number; subjectName: string; subjectColor: string; done: number; goal: number; pct: number | null }[]; weekStart: string }>('pc:stats:week'),
  exportDiagnostics: () => window.pc.invoke<{ ok: boolean; path?: string }>('pc:diagnostics:export'),
  checkUpdate: () =>
    window.pc.invoke<{
      ok: boolean
      current: string
      latest?: string
      hasUpdate?: boolean
      url?: string
      error?: string
    }>('pc:update:check'),
  openUpdateUrl: (url: string) => window.pc.invoke<boolean>('pc:update:open-url', { url }),
  floatPosition: (x: number, y: number) => window.pc.invoke<void>('pc:float:position', { x, y }),
  shieldBack: () => window.pc.invoke<void>('pc:shield:back'),
  showMain: () => window.pc.invoke<void>('pc:window:show-main')
}

export function onPcEvent(callback: (e: { type: string; data?: unknown }) => void): () => void {
  return window.pc.onEvent(callback)
}
