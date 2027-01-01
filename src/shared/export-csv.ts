/**
 * 小熊番茄 —— CSV 导出格式化纯函数
 *
 * Excel 中文兼容：调用方写入文件时前置 BOM（\uFEFF）。
 * 转义规则：含逗号/引号/换行的字段用双引号包裹，内部引号翻倍。
 * 公式注入防护：= + - @ 开头的文本前置单引号，防止在 Excel 中被当公式执行（纯数字除外）。
 */
import { localDateTime } from './types'
import type { DistractionRecord, PomodoroRecord, Subject, Task } from './types'

export function csvEscape(value: unknown): string {
  const s = value === null || value === undefined ? '' : String(value)
  const guarded = /^[=+@-]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? "'" + s : s
  if (/[",\r\n]/.test(guarded)) return '"' + guarded.replace(/"/g, '""') + '"'
  return guarded
}

/** 行 → CSV 行文本 */
export function csvRow(cells: unknown[]): string {
  return cells.map(csvEscape).join(',')
}

/** 多行 → CSV 文本（含表头，行尾 \r\n——Excel 兼容） */
export function toCsv(headers: string[], rows: unknown[][]): string {
  return [csvRow(headers), ...rows.map(csvRow)].join('\r\n') + '\r\n'
}

/**
 * 枚举 → 中文标签。
 *
 * 导出是给学生看的：`completed` / `wander` / `gentle` 这种内部枚举直出，等于把代码词汇塞进 Excel。
 * 遇到映射表里没有的值（以后加了新状态）原样返回，宁可露出英文也不要把格子里弄成空白。
 */
const label = <T extends string>(table: Record<string, string>, value: T): string => table[value] ?? value

const TIMER_MODE_CN: Record<string, string> = { pomodoro: '番茄钟', stopwatch: '正计时', countdown: '倒计时' }
const DISCIPLINE_CN: Record<string, string> = { strict: '严格', lenient: '宽松' }
const GUARD_MODE_CN: Record<string, string> = { strict: '强拦截', gentle: '温和' }
const POMO_STATUS_CN: Record<string, string> = { running: '进行中', completed: '已完成', abandoned: '已放弃' }
const DISTRACTION_KIND_CN: Record<string, string> = { wander: '走神', forced: '强行分心', away: '离开' }
const TASK_PRIORITY_CN: Record<string, string> = { high: '高', mid: '中', low: '低' }

/**
 * 番茄记录表。
 *
 * 任务/科目除 ID 外一并输出名称：只给 ID 的话，导出后没法在 Excel 里直接按科目做透视，
 * 而「每个科目投入了多少番茄」恰恰是这张表最常见的用途。名称取不到时留空，ID 列保留供机器对账。
 */
export function pomodorosToCsv(
  records: PomodoroRecord[],
  subjects: Subject[] = [],
  tasks: Array<Pick<Task, 'id' | 'title'>> = []
): string {
  const subjectName = (id: number | null): string => (id === null ? '' : subjects.find((s) => s.id === id)?.name ?? '')
  const taskTitle = (id: number | null): string => (id === null ? '' : tasks.find((t) => t.id === id)?.title ?? '')
  return toCsv(
    ['日期', '开始时间', '结束时间', '任务', '科目', '任务ID', '科目ID', '模式', '自律', '拦截档位', '计划分钟', '实际秒', '状态', '暂停次数', '放弃原因', '补记'],
    records.map((p) => [
      p.dayKey, localDateTime(p.startedAt), localDateTime(p.endedAt),
      taskTitle(p.taskId), subjectName(p.subjectId), p.taskId ?? '', p.subjectId ?? '',
      label(TIMER_MODE_CN, p.mode), label(DISCIPLINE_CN, p.discipline), label(GUARD_MODE_CN, p.guardMode),
      p.plannedMinutes, p.actualSeconds,
      label(POMO_STATUS_CN, p.status), p.pauseCount, p.abandonReason ?? '', p.isManual ? '是' : '否'
    ])
  )
}

/** 任务表 */
export function tasksToCsv(tasks: Task[], subjects: Subject[]): string {
  const nameOf = (id: number | null): string => (id === null ? '' : subjects.find((s) => s.id === id)?.name ?? '')
  return toCsv(
    ['任务', '科目', '优先级', '状态', '预计番茄', '实际番茄', '截止', '今日待办', '创建时间', '完成时间'],
    tasks.map((t) => [
      t.title, nameOf(t.subjectId), label(TASK_PRIORITY_CN, t.priority),
      t.status === 'done' ? '已完成' : '进行中',
      t.estimatePomodoros, t.actualPomodoros, t.dueDate ?? '',
      t.isToday ? '是' : '否', localDateTime(t.createdAt), localDateTime(t.completedAt)
    ])
  )
}

/**
 * 分心记录表。
 *
 * 和番茄表同一个理由：只给「番茄ID」的话，导出后想知道「哪个科目最容易走神」得三表连查。
 * 这里顺着 番茄ID → 番茄记录 → 科目 把名字带出来，取不到就留空（不抛错，不影响其余列）。
 */
export function distractionsToCsv(
  rows: DistractionRecord[],
  subjects: Subject[] = [],
  pomodoros: Array<Pick<PomodoroRecord, 'id' | 'subjectId'>> = []
): string {
  const subjectNameOf = (pomodoroId: number | null): string => {
    if (pomodoroId === null) return ''
    const subjectId = pomodoros.find((p) => p.id === pomodoroId)?.subjectId ?? null
    if (subjectId === null) return ''
    return subjects.find((s) => s.id === subjectId)?.name ?? ''
  }
  return toCsv(
    ['日期', '开始', '软件', '窗口标题', '时长秒', '类型', '标记为需要', '科目', '番茄ID'],
    rows.map((d) => [
      d.dayKey, localDateTime(d.startedAt), d.processName, d.windowTitle, d.durationSec,
      label(DISTRACTION_KIND_CN, d.kind), d.isFalsePositive ? '是' : '否', subjectNameOf(d.pomodoroId), d.pomodoroId ?? ''
    ])
  )
}

/** 单个 CSV 文件由多段组成（一份导出含全部表，段间空行+段标题） */
export function multiSectionCsv(sections: Array<{ title: string; csv: string }>): string {
  return sections.map((s) => ['# ' + s.title + '\r\n' + s.csv]).join('\r\n')
}
