/**
 * 小熊番茄 PomoCub —— 主进程与渲染层共享的类型与常量
 */
import { DEFAULT_REST_REMINDER, type RestReminderConfig } from './rest-reminder'
import { cleanBlocklist } from './web-block'

/* ============ 枚举类型 ============ */

/** 计时模式：标准倒计时番茄 / 正计时秒表 / 一次性倒计时 */
export type TimerMode = 'pomodoro' | 'stopwatch' | 'countdown'

/** 自律模式：严格（不可暂停）/ 宽容（可暂停但记录次数） */
export type Discipline = 'strict' | 'lenient'

/** 防分心档位：温和（提醒+记录）/ 强拦截（全屏遮挡+记录） */
export type GuardMode = 'gentle' | 'strict'

/** 任务级拦截策略：跟随全局 / 强制温和 / 强制强拦截 */
export type TaskIntercept = 'follow' | 'gentle' | 'strict'

/** 番茄状态机状态 */
export type PomoState = 'idle' | 'confirm' | 'focusing' | 'paused' | 'break' | 'long-break'

/** 番茄记录终态 */
export type PomoRecordStatus = 'running' | 'completed' | 'abandoned'

/** 分心类型：走神（温和提醒）/ 强行分心（强拦截下坚持使用）/ 离开 */
export type DistractionKind = 'wander' | 'forced' | 'away'

/* ============ 实体类型 ============ */

export interface Subject {
  id: number
  name: string
  color: string
  sort: number
}

export type RepeatRule = 'daily' | 'weekly' | 'weekday' | 'none'

export interface Task {
  id: number
  subjectId: number | null
  title: string
  note: string
  priority: 'high' | 'mid' | 'low'
  dueDate: string | null
  estimatePomodoros: number
  /** 计划用时（分钟）。null = 旧数据未设置，展示端回退 estimatePomodoros × focusMinutes */
  estimateMinutes: number | null
  actualPomodoros: number
  status: 'active' | 'done'
  intercept: TaskIntercept
  repeatRule: RepeatRule
  /** 是否进入今日待办 */
  isToday: boolean
  /** 今日归属日期（YYYY-MM-DD），顺延即改此值 */
  todayDate: string | null
  sort: number
  createdAt: string
  completedAt: string | null
}

export interface PomodoroRecord {
  id: number
  taskId: number | null
  subjectId: number | null
  mode: TimerMode
  discipline: Discipline
  guardMode: GuardMode
  /** 本地日期键 YYYY-MM-DD */
  dayKey: string
  startedAt: string
  endedAt: string | null
  plannedMinutes: number
  actualSeconds: number
  status: PomoRecordStatus
  pauseCount: number
  abandonReason: string | null
  taskSwitched: boolean
  isManual: boolean
}

export interface DistractionRecord {
  id: number
  pomodoroId: number | null
  processName: string
  windowTitle: string
  dayKey: string
  startedAt: string
  endedAt: string | null
  durationSec: number
  kind: DistractionKind
  isFalsePositive: boolean
}

/** 速记单条上限（主进程落库前截断，渲染层输入框同步限长） */
export const NOTES_MAX_CHARS = 2000

export interface QuickNoteRecord {
  id: number
  pomodoroId: number | null
  content: string
  createdAt: string
}

/** 速记回看用：连带所在番茄的本地日与科目（速记本身只存 pomodoro_id，没挂番茄时两者为 null） */
export interface QuickNoteHistory extends QuickNoteRecord {
  dayKey: string | null
  subjectId: number | null
}

/* ============ 运行时状态（悬浮窗/主界面/托盘共享） ============ */

export interface PomodoroSnapshot {
  state: PomoState
  mode: TimerMode
  discipline: Discipline
  guardMode: GuardMode
  taskId: number | null
  taskTitle: string
  subjectName: string
  subjectColor: string
  /** 剩余秒数（正计时为已计秒数） */
  remainSeconds: number
  totalSeconds: number
  pauseCount: number
  /** 今日已完成番茄数 */
  completedToday: number
  /** 当前长休前的循环序号（1..N） */
  cycleIndex: number
  /** 当前进行中的番茄记录 id —— 速记挂载点；空闲时为 null */
  recordId: number | null
}

export interface TodaySummary {
  focusCount: number
  focusSeconds: number
  abandonCount: number
  wanderCount: number
  wanderSeconds: number
  forcedCount: number
  taskTotal: number
  taskDone: number
}

/* ============ 网站访问（伴生扩展一期：仅统计，不拦截） ============ */

export interface WebVisitRecord {
  id: number
  domain: string
  startedAt: string
  durationSec: number
  dayKey: string
}

/* ============ 主题装扮（v0.2.6） ============ */

export type ColorThemeId = 'cream' | 'sakura' | 'mint' | 'ocean' | 'ink'

export interface ColorThemeDef {
  id: ColorThemeId
  name: string
  /** 两个主色，设置页色板展示用 */
  swatches: [string, string]
}

export const COLOR_THEMES: ColorThemeDef[] = [
  { id: 'cream', name: '奶油橘', swatches: ['#ff6b57', '#ffb65c'] },
  { id: 'sakura', name: '樱花粉', swatches: ['#f27ba6', '#ffc2d6'] },
  { id: 'mint', name: '薄荷绿', swatches: ['#3cae8f', '#a8dcc8'] },
  { id: 'ocean', name: '海盐蓝', swatches: ['#4c8ce8', '#93c2f7'] },
  { id: 'ink', name: '墨染灰', swatches: ['#63636e', '#b6b6c2'] }
]

export type FloatDressId = 'none' | 'cap' | 'scarf' | 'headset' | 'flower'

export interface FloatDressDef {
  id: FloatDressId
  name: string
  emoji: string
}

export const FLOAT_DRESSES: FloatDressDef[] = [
  { id: 'none', name: '素熊', emoji: '' },
  { id: 'cap', name: '学士帽', emoji: '🎓' },
  { id: 'scarf', name: '小围巾', emoji: '🧣' },
  { id: 'headset', name: '耳机', emoji: '🎧' },
  { id: 'flower', name: '小红花', emoji: '🌸' }
]

/* ============ 设置 ============ */

export interface AppSettings {
  /* 计时 */
  focusMinutes: number
  shortBreakMinutes: number
  longBreakMinutes: number
  cyclesBeforeLongBreak: number
  discipline: Discipline
  guardMode: GuardMode
  autoStartNext: boolean
  soundEnabled: boolean
  /** 自律密码哈希（sha256 hex，空=未设置）。只存本机，防的是三分钟冲动 */
  disciplinePasswordHash?: string
  /* 高考与自定义考试（如浙江首考） */
  gaokaoDate: string
  dreamSchool: string
  extraExamName: string
  extraExamDate: string
  /* 防分心 */
  monitorEnabled: boolean
  blacklist: string[]
  whitelist: string[]
  neutral: string[]
  breakGuardCover: boolean
  /* 悬浮窗 */
  floatEnabled: boolean
  floatOpacity: number
  floatMode: 'auto' | 'timer' | 'plan'
  floatClickThrough: boolean
  floatPosition: { x: number; y: number } | null
  /* 每日专注目标（0 = 关闭） */
  dailyGoalPomodoros: number
  /* 休息提醒（20-20-20 护眼 / 喝水 / 站立） */
  restReminder: RestReminderConfig
  /* 系统 */
  autoLaunch: boolean
  /** opt-in：仅查询新版本，不自动下载 */
  checkUpdates: boolean
  /** 就寝锁配置 */
  sleepGuard: SleepGuardConfig
  theme: 'auto' | 'light' | 'dark'
  onboardingDone: boolean
  /* 科目 → 学习软件自动放行 */
  subjectWhitelistMap: Record<string, string[]>
  /** 科目周目标：subjectId(字符串键) → 每周番茄数（0/缺省 = 不设目标） */
  subjectWeeklyGoals: Record<string, number>
  /* 主题装扮（v0.2.6） */
  /** 配色主题，见 COLOR_THEMES */
  colorTheme: ColorThemeId
  /** 悬浮窗小熊装扮，见 FLOAT_DRESSES */
  floatDress: FloatDressId
  /** 网站使用统计总开关（伴生扩展；关闭后桥接拒绝入库并丢弃积压） */
  webStatsEnabled: boolean
  /** 网站拦截总开关（伴生扩展；专注中自动拦名单内网站，休息/空闲放行） */
  webBlockEnabled: boolean
  /** 拦截域名名单（专注中生效，去 www. 后匹配自身及全部子域） */
  webBlocklist: string[]
}


/* ============ 内置名单库（进程名统一小写） ============ */

export const BUILTIN_WHITELIST: string[] = [
  // 网课
  'dingtalk.exe', 'dingtalklauncher.exe', 'wemeetapp.exe', 'classin.exe', 'zoom.exe',
  // Office 与笔记
  'winword.exe', 'excel.exe', 'powerpnt.exe', 'onenote.exe', 'notepad.exe',
  // 词典与工具
  'youdaodict.exe', 'eudic.exe', 'calculatorapp.exe', 'calc.exe',
  'geogebra.exe', 'anki.exe'
]

export const BUILTIN_BLACKLIST: string[] = [
  // 游戏平台与游戏
  'steam.exe', 'steamwebhelper.exe', 'epicgameslauncher.exe', 'wegame.exe',
  'battle.net.exe', 'rockstarerror.exe', 'ubisoftconnect.exe',
  // 视频与直播
  'bilibili.exe', 'qyclient.exe', 'youkuclient.exe', 'qqlive.exe',
  'douyin.exe', 'doyulive.exe', 'hylive.exe',
  // 其他娱乐
  'netease_cloudmusic.exe', 'cloudmusic.exe', 'kugou.exe', 'qqmusic.exe'
]

/** 系统与中性进程：永不监测（任务栏/桌面/输入法/系统 UI） */
export interface SleepGuardConfig {
  enabled: boolean
  /** HH:mm 起始（就寝时间） */
  start: string
  /** HH:mm 结束（起床时间） */
  end: string
}

export const DEFAULT_SLEEP_GUARD: SleepGuardConfig = {
  enabled: false,
  start: '22:30',
  end: '06:30'
}

export const NEUTRAL_PROCESSES: string[] = [
  'explorer.exe', 'searchapp.exe', 'searchhost.exe', 'startmenuexperiencehost.exe',
  'shellexperiencehost.exe', 'applicationframehost.exe', 'textinputhost.exe',
  'msedgewebview2.exe', 'ctfmon.exe', 'sogouctrl.exe', 'sgtool.exe',
  'fontdrvhost.exe', 'dwm.exe', 'sihost.exe', 'taskhostw.exe',
  'runtimebroker.exe', 'backgroundtaskhost.exe', 'python.exe', 'cmd.exe',
  'powershell.exe', 'windowsterminal.exe', 'devenv.exe', 'code.exe'
]

/** 浏览器进程：Onboarding 由学生自选放白或放黑，默认中性不监测 */
export const BROWSER_PROCESSES: string[] = [
  'msedge.exe', 'chrome.exe', 'firefox.exe', '360se.exe', '360chrome.exe',
  'qqbrowser.exe', 'sogou_explorer.exe', 'opera.exe'
]

/** 科目 → 学习软件自动放行映射（强拦截按科目推断白名单） */
export const SUBJECT_WHITELIST_MAP: Record<string, string[]> = {
  '数学': ['calculatorapp.exe', 'calc.exe', 'geogebra.exe'],
  '物理': ['geogebra.exe'],
  '地理': ['geogebra.exe'],
  '英语': ['youdaodict.exe', 'eudic.exe'],
  '语文': ['youdaodict.exe', 'eudic.exe']
}

/** 默认科目模板（理科组合，Onboarding 可换文科/自定义） */
export const DEFAULT_SUBJECTS_GAOKAO: Array<{ name: string; color: string }> = [
  { name: '语文', color: '#E85D4C' },
  { name: '数学', color: '#4C7EE8' },
  { name: '英语', color: '#52A054' },
  { name: '物理', color: '#8E5AC8' },
  { name: '化学', color: '#E8A23C' },
  { name: '生物', color: '#3CB8B4' }
]

export const DEFAULT_SUBJECTS_WENKE: Array<{ name: string; color: string }> = [
  { name: '语文', color: '#E85D4C' },
  { name: '数学', color: '#4C7EE8' },
  { name: '英语', color: '#52A054' },
  { name: '政治', color: '#D45A9E' },
  { name: '历史', color: '#7A6B5D' },
  { name: '地理', color: '#5D7AE0' }
]

/**
 * 浙江 7 选 3：语数外固定 + 物理/化学/生物/政治/历史/地理/技术 任选三门
 */
export const BASE_SUBJECTS: Array<{ name: string; color: string }> = [
  { name: '语文', color: '#E85D4C' },
  { name: '数学', color: '#4C7EE8' },
  { name: '英语', color: '#52A054' }
]

export const ELECTIVE_SUBJECTS: Array<{ name: string; color: string }> = [
  { name: '物理', color: '#8E5AC8' },
  { name: '化学', color: '#E8A23C' },
  { name: '生物', color: '#3CB8B4' },
  { name: '政治', color: '#D45A9E' },
  { name: '历史', color: '#7A6B5D' },
  { name: '地理', color: '#5D7AE0' },
  { name: '技术', color: '#6BB8D2' }
]

/** 常见选科预设（浙江 7 选 3 为主，兼容 3+1+2 省份常见组合） */
export const SUBJECT_PRESETS: Array<{ label: string; subjects: string[] }> = [
  { label: '物化生', subjects: ['物理', '化学', '生物'] },
  { label: '物化技', subjects: ['物理', '化学', '技术'] },
  { label: '物生技', subjects: ['物理', '生物', '技术'] },
  { label: '史政地', subjects: ['历史', '政治', '地理'] },
  { label: '史地技', subjects: ['历史', '地理', '技术'] },
  { label: '政史技', subjects: ['政治', '历史', '技术'] }
]

/* ============ 默认设置 ============ */

/** 下一个高考日（次年 6 月 7 日） */
export function nextGaokaoDate(from = new Date()): string {
  const y = from.getFullYear()
  const candidate = new Date(y, 5, 7) // 6 月 7 日
  const gaokao = candidate.getTime() > from.getTime() ? candidate : new Date(y + 1, 5, 7)
  const m = String(gaokao.getMonth() + 1).padStart(2, '0')
  const d = String(gaokao.getDate()).padStart(2, '0')
  return `${gaokao.getFullYear()}-${m}-${d}`
}

export function defaultSettings(): AppSettings {
  return {
    focusMinutes: 25,
    shortBreakMinutes: 5,
    longBreakMinutes: 20,
    cyclesBeforeLongBreak: 4,
    discipline: 'lenient',
    guardMode: 'gentle',
    autoStartNext: false,
    soundEnabled: true,
    gaokaoDate: nextGaokaoDate(),
    dreamSchool: '',
    extraExamName: '',
    extraExamDate: '',
    monitorEnabled: true,
    blacklist: [...BUILTIN_BLACKLIST],
    whitelist: [...BUILTIN_WHITELIST],
    neutral: [...NEUTRAL_PROCESSES, ...BROWSER_PROCESSES],
    breakGuardCover: false,
    floatEnabled: true,
    floatOpacity: 0.65,
    floatMode: 'auto',
    floatClickThrough: false,
    floatPosition: null,
    autoLaunch: false,
    checkUpdates: false,
    sleepGuard: { ...DEFAULT_SLEEP_GUARD },
    dailyGoalPomodoros: 0,
    restReminder: { ...DEFAULT_REST_REMINDER },
    theme: 'auto',
    onboardingDone: false,
    subjectWhitelistMap: { ...SUBJECT_WHITELIST_MAP },
    subjectWeeklyGoals: {},
    colorTheme: 'cream',
    floatDress: 'none',
    webStatsEnabled: true,
    webBlockEnabled: false,
    webBlocklist: []
  }
}

/**
 * 设置全量归一化：输入框清空会落 ''（v-model.number）、误触可出界，
 * 备份导入可能带来结构残缺/类型错乱的旧数据。不兜底的话引擎会算出 0/NaN
 * 时长（plannedMinutes*60_000、cycles 取模全炸），名单会混进非字符串条目。
 * load/save 双侧都过一遍：旧库里已写入的脏值在下次读取时自愈。
 */
export function normalizeSettings(s: AppSettings): AppSettings {
  const clamp = (v: unknown, min: number, max: number, def: number): number => {
    const n = typeof v === 'number' ? Math.round(v) : Number.NaN
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def
  }
  const clampF = (v: unknown, min: number, max: number, def: number): number => {
    const n = typeof v === 'number' ? v : Number.NaN
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def
  }
  const bool = (v: unknown, def: boolean): boolean => (typeof v === 'boolean' ? v : def)
  const str = (v: unknown, def: string): string => (typeof v === 'string' ? v : def)
  const pick = <T extends string>(v: unknown, allowed: readonly T[], def: T): T =>
    (allowed as readonly string[]).includes(v as string) ? (v as T) : def
  /** 进程名单清洗：字符串过滤 + 小写 + 去重 + 上限（防御异常载荷/旧库混合大小写） */
  const cleanList = (v: unknown, cap: number): string[] => {
    if (!Array.isArray(v)) return []
    const seen = new Set<string>()
    const out: string[] = []
    for (const item of v) {
      const n = typeof item === 'string' ? item.trim().toLowerCase() : ''
      if (!n || seen.has(n)) continue
      seen.add(n)
      out.push(n)
      if (out.length >= cap) break
    }
    return out
  }
  const finitePos = (v: unknown): { x: number; y: number } | null => {
    const p = v as { x?: unknown; y?: unknown } | null | undefined
    if (!p || typeof p !== 'object') return null
    const x = typeof p.x === 'number' ? p.x : Number.NaN
    const y = typeof p.y === 'number' ? p.y : Number.NaN
    return Number.isFinite(x) && Number.isFinite(y) ? { x: Math.round(x), y: Math.round(y) } : null
  }
  const mapOfLists = (v: unknown): Record<string, string[]> => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return {}
    const out: Record<string, string[]> = {}
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
      if (typeof k !== 'string' || !k) continue
      const arr = cleanList(val, 100)
      if (arr.length > 0) out[k] = arr
    }
    return out
  }
  const mapOfNums = (v: unknown, max: number): Record<string, number> => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return {}
    const out: Record<string, number> = {}
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
      const n = typeof val === 'number' ? Math.round(val) : Number.NaN
      if (typeof k === 'string' && k && Number.isFinite(n) && n > 0) out[k] = Math.min(max, n)
    }
    return out
  }
  const sleep = (v: unknown): SleepGuardConfig => {
    const g = (typeof v === 'object' && v !== null ? v : {}) as Partial<SleepGuardConfig>
    const hhmm = (x: unknown, def: string): string =>
      typeof x === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(x) ? x : def
    return {
      enabled: bool(g.enabled, DEFAULT_SLEEP_GUARD.enabled),
      start: hhmm(g.start, DEFAULT_SLEEP_GUARD.start),
      end: hhmm(g.end, DEFAULT_SLEEP_GUARD.end)
    }
  }
  const rest = (v: unknown): RestReminderConfig => {
    const r = (typeof v === 'object' && v !== null ? v : {}) as Partial<RestReminderConfig>
    return {
      enabled: bool(r.enabled, DEFAULT_REST_REMINDER.enabled),
      eyeEnabled: bool(r.eyeEnabled, DEFAULT_REST_REMINDER.eyeEnabled),
      eyeIntervalMin: clamp(r.eyeIntervalMin, 5, 240, DEFAULT_REST_REMINDER.eyeIntervalMin),
      waterEnabled: bool(r.waterEnabled, DEFAULT_REST_REMINDER.waterEnabled),
      waterIntervalMin: clamp(r.waterIntervalMin, 10, 480, DEFAULT_REST_REMINDER.waterIntervalMin),
      standEnabled: bool(r.standEnabled, DEFAULT_REST_REMINDER.standEnabled),
      standIntervalMin: clamp(r.standIntervalMin, 15, 480, DEFAULT_REST_REMINDER.standIntervalMin)
    }
  }
  return {
    ...s,
    focusMinutes: clamp(s.focusMinutes, 5, 180, 25),
    shortBreakMinutes: clamp(s.shortBreakMinutes, 1, 30, 5),
    longBreakMinutes: clamp(s.longBreakMinutes, 10, 60, 20),
    cyclesBeforeLongBreak: clamp(s.cyclesBeforeLongBreak, 2, 8, 4),
    dailyGoalPomodoros: clamp(s.dailyGoalPomodoros, 0, 48, 0),
    discipline: pick(s.discipline, ['strict', 'lenient'] as const, 'lenient'),
    guardMode: pick(s.guardMode, ['gentle', 'strict'] as const, 'gentle'),
    autoStartNext: bool(s.autoStartNext, false),
    soundEnabled: bool(s.soundEnabled, true),
    gaokaoDate: str(s.gaokaoDate, ''),
    dreamSchool: str(s.dreamSchool, ''),
    extraExamName: str(s.extraExamName, ''),
    extraExamDate: str(s.extraExamDate, ''),
    monitorEnabled: bool(s.monitorEnabled, true),
    blacklist: cleanList(s.blacklist, 500),
    whitelist: cleanList(s.whitelist, 500),
    neutral: cleanList(s.neutral, 500),
    breakGuardCover: bool(s.breakGuardCover, false),
    floatEnabled: bool(s.floatEnabled, true),
    floatOpacity: clampF(
      Math.round((typeof s.floatOpacity === 'number' ? s.floatOpacity : Number.NaN) * 100) / 100,
      0.3,
      1,
      0.65
    ),
    floatMode: pick(s.floatMode, ['auto', 'timer', 'plan'] as const, 'auto'),
    floatClickThrough: bool(s.floatClickThrough, false),
    floatPosition: finitePos(s.floatPosition),
    autoLaunch: bool(s.autoLaunch, false),
    checkUpdates: bool(s.checkUpdates, false),
    sleepGuard: sleep(s.sleepGuard),
    theme: pick(s.theme, ['auto', 'light', 'dark'] as const, 'auto'),
    onboardingDone: bool(s.onboardingDone, false),
    subjectWhitelistMap: mapOfLists(s.subjectWhitelistMap),
    subjectWeeklyGoals: mapOfNums(s.subjectWeeklyGoals, 200),
    colorTheme: pick(s.colorTheme, COLOR_THEMES.map((c) => c.id), 'cream'),
    floatDress: pick(s.floatDress, FLOAT_DRESSES.map((d) => d.id), 'none'),
    webStatsEnabled: bool(s.webStatsEnabled, true),
    webBlockEnabled: bool(s.webBlockEnabled, false),
    webBlocklist: cleanBlocklist(s.webBlocklist),
    restReminder: rest(s.restReminder)
  }
}

/* ============ 工具 ============ */

/** 科目名长度上限（科目标签、统计图例、悬浮窗都按这个长度排版） */
export const SUBJECT_NAME_MAX = 24

/**
 * 规范化科目名：折叠中间连续空白、去首尾空格、按上限截断。
 * 返回 null 表示不可用（非字符串、空串或纯空白）——调用方据此拒绝写入。
 */
export function normalizeSubjectName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const name = raw.replace(/\s+/g, ' ').trim()
  if (!name) return null
  return name.slice(0, SUBJECT_NAME_MAX)
}

/** 本地日期键 YYYY-MM-DD */
export function localDayKey(date = new Date()): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}


/** 两位补零（本地时间格式化内部用） */
function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

/**
 * ISO 时间串 → 本地「YYYY-MM-DD HH:mm:ss」。
 * 库里一律存 UTC ISO（跨时区/排序都安全），只在给人看的地方（CSV 导出等）转成本地时间。
 * 解析失败时原样返回，避免导出出现 Invalid Date。
 */
export function localDateTime(input: string | Date | null | undefined): string {
  if (input === null || input === undefined || input === '') return ''
  const d = input instanceof Date ? input : new Date(input)
  if (Number.isNaN(d.getTime())) return typeof input === 'string' ? input : ''
  return (
    `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ` +
    `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`
  )
}

/**
 * 本地时间戳「YYYYMMDD-HHmmss」，用于导出文件名。
 * 原来用 toISOString() 会按 UTC 取名，东八区下文件名比本地时间早 8 小时，容易和别的导出混淆。
 */
export function localStamp(date = new Date()): string {
  const d = Number.isNaN(date.getTime()) ? new Date() : date
  return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}-${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}`
}

/** 距高考天数（含当天为 0） */
export function daysUntilGaokao(gaokaoDate: string, from = new Date()): number | null {
  if (!gaokaoDate) return null
  const target = new Date(gaokaoDate + 'T00:00:00')
  if (Number.isNaN(target.getTime())) return null // 日期被清空/损坏：调用方显示降级而不是 NaN
  const today = new Date(localDayKey(from) + 'T00:00:00')
  return Math.round((target.getTime() - today.getTime()) / 86400000)
}

/* ============ 时段统计（热力图 / 走神来源） ============ */

export interface HourStat {
  hour: number
  /** 该时段完成的番茄数 */
  done: number
  /** 该时段全部已结束番茄数(含放弃) */
  total: number
  distractCount: number
  distractSec: number
}

export interface DistractionSource {
  process: string
  count: number
  sec: number
}

export interface HeatmapStats {
  byHour: HourStat[]
  topSources: DistractionSource[]
  bestHour: number | null
  totalDone: number
  totalDistractSec: number
}

/* ============ 共享载荷（IPC） ============ */

/** 开始专注的 IPC 载荷 */
export interface StartPayload {
  mode: TimerMode
  taskId?: number | null
  plannedMinutes?: number
  discipline?: Discipline
  guardMode?: GuardMode
}

/** 前台窗口信息（监测服务产出，设置页调试用） */
export interface ForegroundInfo {
  hwnd: bigint
  processName: string
  windowTitle: string
  pid: number
}
