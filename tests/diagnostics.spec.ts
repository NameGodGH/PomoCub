/**
 * 诊断报告单元测试：重点验证隐私承诺（脱敏）与必要信息齐全
 */
import { describe, expect, it } from 'vitest'
import { buildDiagnosticsReport, sanitizeSettings } from '../src/main/services/diagnostics.service'
import { defaultSettings } from '../src/shared/types'
import type { DiagnosticsInput } from '../src/main/services/diagnostics.service'

function input(over: Partial<DiagnosticsInput> = {}): DiagnosticsInput {
  const settings = { ...defaultSettings(), dreamSchool: '清华大学', extraExamName: '某某附中三模', extraExamDate: '2027-05-20', gaokaoDate: '2027-06-07', disciplinePasswordHash: 'a'.repeat(64) }
  return {
    now: '2026-11-29T04:00:00.000Z',
    appVersion: '0.2.0',
    electronVersion: '33.4.11',
    nodeVersion: '20.18.0',
    platform: 'win32',
    arch: 'x64',
    osRelease: '10.0.22631',
    settings,
    counts: { tasks: 12, subjects: 5, pomodoros: 34, distractions: 7, notes: 3, webVisits: 2 },
    logTailLines: ['[log] 第一行', '[log] 第二行'],
    ...over
  }
}

describe('sanitizeSettings', () => {
  it('去掉学校/考试名/考试日期/高考日期', () => {
    const s = sanitizeSettings(input().settings) as Record<string, unknown>
    expect(s.dreamSchool).toBeUndefined()
    expect(s.extraExamName).toBeUndefined()
    expect(s.extraExamDate).toBeUndefined()
    expect(s.gaokaoDate).toBeUndefined()
    expect(s.disciplinePasswordHash).toBeUndefined() // 密码哈希也不出报告（防弱口令离线爆破）
    expect(s.focusMinutes).toBe(25)
    expect(Array.isArray(s.whitelist)).toBe(true)
  })
})

describe('buildDiagnosticsReport', () => {
  it('包含版本/系统/条数/日志', () => {
    const r = buildDiagnosticsReport(input())
    expect(r).toContain('应用版本：0.2.0')
    expect(r).toContain('win32 x64 · 10.0.22631')
    expect(r).toContain('任务 12 条')
    expect(r).toContain('网站 2 条')
    expect(r).toContain('[log] 第一行')
    expect(r).toContain('Electron 33.4.11 · Node 20.18.0')
  })

  it('隐私：绝不出现学校与考试名', () => {
    const r = buildDiagnosticsReport(input())
    expect(r).not.toContain('清华大学')
    expect(r).not.toContain('某某附中三模')
    expect(r).not.toContain('2027-05-20')
    expect(r).not.toContain('2027-06-07')
    expect(r).not.toContain('a'.repeat(64)) // 哈希泄露回归
  })
})
