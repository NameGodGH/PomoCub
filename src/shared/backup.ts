/**
 * 小熊蕃茄 —— 全量备份格式与校验（纯逻辑，主进程与测试共用）
 */

export const BACKUP_SCHEMA = 1

export interface BackupPayload {
  app: 'pomocub'
  schema: number
  exportedAt: string
  counts: Record<string, number>
  settings: unknown
  subjects: unknown[]
  tasks: unknown[]
  pomodoros: unknown[]
  distractions: unknown[]
  quickNotes: unknown[]
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function isArr(v: unknown): v is unknown[] {
  return Array.isArray(v)
}

/**
 * 校验备份文件内容。合法返回强类型 payload；不合法抛中文错误（直接展示给用户）。
 */
export function validateBackup(raw: unknown): BackupPayload {
  if (!isObj(raw)) throw new Error('备份文件格式不对：不是有效的 JSON 对象')
  if (raw.app !== 'pomocub') throw new Error('这不是小熊蕃茄的备份文件（缺少 app 标识）')
  const schema = raw.schema
  if (typeof schema !== 'number' || schema > BACKUP_SCHEMA) {
    throw new Error(`备份版本过新（schema=${String(schema)}），请先把小熊蕃茄升级到最新版`)
  }
  if (typeof raw.exportedAt !== 'string') throw new Error('备份文件缺少导出时间')
  const seg = (name: string, v: unknown): unknown[] => {
    if (!isArr(v)) throw new Error(`备份文件缺少数据段：${name}`)
    return v
  }
  const subjects = seg('subjects', raw.subjects)
  const tasks = seg('tasks', raw.tasks)
  const pomodoros = seg('pomodoros', raw.pomodoros)
  const distractions = seg('distractions', raw.distractions)
  const quickNotes = seg('quickNotes', raw.quickNotes)
  if (!isObj(raw.settings)) throw new Error('备份文件缺少设置段')
  return {
    app: 'pomocub',
    schema,
    exportedAt: raw.exportedAt,
    counts: isObj(raw.counts) ? (raw.counts as Record<string, number>) : {},
    settings: raw.settings,
    subjects,
    tasks,
    pomodoros,
    distractions,
    quickNotes
  }
}

/** 备份文件默认名（不含扩展名） */
export function backupFileName(dayKey: string): string {
  return `pomocub-备份-${dayKey}`
}
