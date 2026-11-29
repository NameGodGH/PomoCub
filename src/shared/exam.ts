/**
 * 模拟考 —— 长时间整卷模拟 + 考纪回顾
 * 理念：小熊是学伴不是监工。考纪只陈述事实，不评判不训话。
 */
export interface ExamPreset {
  min: number
  label: string
}

/** 常见整卷时长预设 */
export const EXAM_PRESETS: ExamPreset[] = [
  { min: 45, label: '45 分钟（一节课）' },
  { min: 60, label: '60 分钟' },
  { min: 90, label: '90 分钟' },
  { min: 120, label: '120 分钟（整卷）' }
]

/** 一场考试的考纪数据（主进程聚合后交给渲染层） */
export interface ExamReport {
  /** 是否找到了这场考试的记录 */
  found: boolean
  plannedMinutes: number
  actualSeconds: number
  /** completed | abandoned */
  status: string
  abandonReason: string | null
  /** 走神段数（剔除误报） */
  distractionCount: number
  /** 走神总秒数 */
  distractionSeconds: number
}

export function emptyExamReport(): ExamReport {
  return {
    found: false,
    plannedMinutes: 0,
    actualSeconds: 0,
    status: 'abandoned',
    abandonReason: null,
    distractionCount: 0,
    distractionSeconds: 0
  }
}

function fmtMinutes(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60)
  return m >= 1 ? m + ' 分钟' : '不到 1 分钟'
}

/** 把考纪数据转成温和的中文报告（纯函数，可测） */
export function formatExamReport(r: ExamReport): string {
  if (!r.found) return '这场考试没有留下记录，可能是刚坐下就结束了。没关系，重新开始就好 🐻'
  const lines: string[] = []
  if (r.status === 'completed') {
    lines.push('考完了！坚持了 ' + fmtMinutes(r.actualSeconds) + '。')
  } else {
    lines.push('这场考了 ' + fmtMinutes(r.actualSeconds) + ' 后中断了（' + (r.abandonReason || '主动结束') + '）。')
    lines.push('放弃不丢人，敢再考一次就是进步。')
  }
  if (r.distractionCount === 0) {
    lines.push('全程没有一次走神记录，专注力非常稳 👏')
  } else {
    lines.push(
      '期间走神 ' + r.distractionCount + ' 次，共 ' + fmtMinutes(r.distractionSeconds) +
      '。被小熊挡回来就好，考场上可没有这只小熊帮你看路哦。'
    )
  }
  return lines.join('\n')
}
