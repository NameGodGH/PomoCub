/**
 * 小熊番茄 —— 诊断报告拼装（纯函数，便于单元测试）
 *
 * 隐私承诺（与产品页一致，说到做到）：
 *  - 只包含：版本信息、设置开关（已脱敏）、数据库条数、日志文本尾部
 *  - 不包含：学校/考试名与日期、任务标题、笔记内容、任何窗口标题历史
 */
import type { AppSettings } from '../../shared/types'

export interface DbCounts {
  tasks: number
  subjects: number
  pomodoros: number
  distractions: number
  notes: number
  webVisits: number
}

export interface DiagnosticsInput {
  now: string
  appVersion: string
  electronVersion: string
  nodeVersion: string
  platform: string
  arch: string
  osRelease: string
  settings: AppSettings
  counts: DbCounts
  logTailLines: string[]
}

/** 脱敏设置：去掉 dreamSchool / extraExamName / extraExamDate / gaokaoDate / disciplinePasswordHash（哈希也不出报告，防弱口令离线爆破） */
export function sanitizeSettings(s: AppSettings): Record<string, unknown> {
  const { dreamSchool: _ds, extraExamName: _en, extraExamDate: _ed, gaokaoDate: _gd, disciplinePasswordHash: _pw, ...rest } = s
  return rest
}

export function buildDiagnosticsReport(input: DiagnosticsInput): string {
  const lines: string[] = []
  lines.push('小熊番茄 PomoCub 诊断报告')
  lines.push('='.repeat(40))
  lines.push(`生成时间：${input.now}`)
  lines.push(`应用版本：${input.appVersion}`)
  lines.push(`运行环境：Electron ${input.electronVersion} · Node ${input.nodeVersion}`)
  lines.push(`操作系统：${input.platform} ${input.arch} · ${input.osRelease}`)
  lines.push('')
  lines.push('—— 设置（已脱敏：不含学校/考试名/日期）——')
  lines.push(JSON.stringify(sanitizeSettings(input.settings), null, 2))
  lines.push('')
  lines.push('—— 数据规模（仅条数，不含内容）——')
  lines.push(
    `任务 ${input.counts.tasks} 条 · 科目 ${input.counts.subjects} 条 · 番茄 ${input.counts.pomodoros} 条 · ` +
      `分心记录 ${input.counts.distractions} 条 · 速记 ${input.counts.notes} 条 · 网站 ${input.counts.webVisits} 条`
  )
  lines.push('')
  lines.push('—— 日志尾部（最近 200 行）——')
  lines.push(...input.logTailLines)
  return lines.join('\n')
}
