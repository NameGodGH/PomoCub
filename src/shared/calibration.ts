/**
 * 小熊蕃茄 —— 估时校准洞察（纯逻辑：预估番茄 vs 实际番茄）
 */
import type { Subject, Task } from './types'

export interface CalibrationRow {
  subjectId: number | null
  subjectName: string
  subjectColor: string
  /** 已完成任务数 */
  tasks: number
  estimatedTotal: number
  actualTotal: number
  /** actual / estimated，估 0 保护为 null */
  ratio: number | null
}

export interface CalibrationReport {
  rows: CalibrationRow[]
  /** 全部完成任务的总体倍率 */
  overallRatio: number | null
  /** 一句话结论（无数据时为空串） */
  verdict: string
}

/**
 * 只统计「已完成且预估>0」的任务，按科目聚合。
 * 未分配科目的任务归入 subjectId=null（名「未分科目」）。
 */
export function calibrateEstimates(tasks: Task[], subjects: Subject[]): CalibrationReport {
  const nameOf = (id: number | null): { name: string; color: string } => {
    const s = subjects.find((x) => x.id === id)
    return s ? { name: s.name, color: s.color } : { name: '未分科目', color: '#999999' }
  }
  const map = new Map<number | null, CalibrationRow>()
  let estAll = 0
  let actAll = 0
  for (const t of tasks) {
    if (t.status !== 'done') continue
    if (t.estimatePomodoros <= 0) continue
    const cur = map.get(t.subjectId) ?? {
      subjectId: t.subjectId,
      subjectName: nameOf(t.subjectId).name,
      subjectColor: nameOf(t.subjectId).color,
      tasks: 0,
      estimatedTotal: 0,
      actualTotal: 0,
      ratio: null
    }
    cur.tasks += 1
    cur.estimatedTotal += t.estimatePomodoros
    cur.actualTotal += t.actualPomodoros
    map.set(t.subjectId, cur)
    estAll += t.estimatePomodoros
    actAll += t.actualPomodoros
  }
  const rows = [...map.values()].map((r) => ({
    ...r,
    ratio: r.estimatedTotal > 0 ? round2(r.actualTotal / r.estimatedTotal) : null
  }))
  rows.sort((a, b) => b.tasks - a.tasks)
  const overallRatio = estAll > 0 ? round2(actAll / estAll) : null
  return { rows, overallRatio, verdict: verdictOf(overallRatio) }
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

export function verdictOf(ratio: number | null): string {
  if (ratio === null) return ''
  if (ratio > 1.3) return `整体超出预估 ${Math.round((ratio - 1) * 100)}%——拆小任务、每次少排一点更稳`
  if (ratio < 0.7) return '实际总比预估少——可以把目标排得更满一些'
  return '估得很准，保持这个手感 👏'
}
