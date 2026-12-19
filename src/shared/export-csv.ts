/**
 * 小熊番茄 —— CSV 导出格式化纯函数
 *
 * Excel 中文兼容：调用方写入文件时前置 BOM（\uFEFF）。
 * 转义规则：含逗号/引号/换行的字段用双引号包裹，内部引号翻倍。
 * 公式注入防护：= + - @ 开头的文本前置单引号，防止在 Excel 中被当公式执行（纯数字除外）。
 */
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

/** 番茄记录表 */
export function pomodorosToCsv(records: PomodoroRecord[]): string {
  return toCsv(
    ['日期', '开始时间', '结束时间', '任务ID', '科目ID', '模式', '自律', '拦截档位', '计划分钟', '实际秒', '状态', '暂停次数', '放弃原因', '补记'],
    records.map((p) => [
      p.dayKey, p.startedAt, p.endedAt ?? '', p.taskId ?? '', p.subjectId ?? '',
      p.mode, p.discipline, p.guardMode, p.plannedMinutes, p.actualSeconds,
      p.status, p.pauseCount, p.abandonReason ?? '', p.isManual ? '是' : '否'
    ])
  )
}

/** 任务表 */
export function tasksToCsv(tasks: Task[], subjects: Subject[]): string {
  const nameOf = (id: number | null): string => (id === null ? '' : subjects.find((s) => s.id === id)?.name ?? '')
  return toCsv(
    ['任务', '科目', '优先级', '状态', '预计番茄', '实际番茄', '截止', '今日待办', '创建时间', '完成时间'],
    tasks.map((t) => [
      t.title, nameOf(t.subjectId), t.priority,
      t.status === 'done' ? '已完成' : '进行中',
      t.estimatePomodoros, t.actualPomodoros, t.dueDate ?? '',
      t.isToday ? '是' : '否', t.createdAt, t.completedAt ?? ''
    ])
  )
}

/** 分心记录表 */
export function distractionsToCsv(rows: DistractionRecord[]): string {
  return toCsv(
    ['日期', '开始', '软件', '窗口标题', '时长秒', '类型', '标记为需要', '番茄ID'],
    rows.map((d) => [
      d.dayKey, d.startedAt, d.processName, d.windowTitle, d.durationSec,
      d.kind, d.isFalsePositive ? '是' : '否', d.pomodoroId ?? ''
    ])
  )
}

/** 单个 CSV 文件由多段组成（一份导出含全部表，段间空行+段标题） */
export function multiSectionCsv(sections: Array<{ title: string; csv: string }>): string {
  return sections.map((s) => ['# ' + s.title + '\r\n' + s.csv]).join('\r\n')
}
