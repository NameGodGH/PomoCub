/**
 * 小熊番茄 —— 全局状态（Pinia）
 */
import { defineStore } from 'pinia'
import { api, onPcEvent } from '../api'
import type { RestRemindPayload } from '../../../shared/rest-reminder'
import type { AppSettings, PomodoroSnapshot, Subject, Task } from '../../../shared/types'
import type { WeekSubjectRow } from '../../../shared/stats'
import { defaultSettings, localDayKey } from '../../../shared/types'

export interface BearBubble {
  kind: 'cheer' | 'remind' | 'comfort' | 'info' | 'away-ask'
  message: string
  at: number
}

export const useAppStore = defineStore('app', {
  state: () => ({
    settings: defaultSettings() as AppSettings,
    snapshot: null as PomodoroSnapshot | null,
    subjects: [] as Subject[],
    weekRows: [] as WeekSubjectRow[],
    weekStart: '',
    todayTasks: [] as Task[],
    allTasks: [] as Task[],
    bubble: null as BearBubble | null,
    bubbleTimer: 0 as ReturnType<typeof setTimeout> | 0,
    lastSnapshotState: 'idle' as string,
    prevCompletedToday: null as number | null,
    shieldProcess: '' as string,
    /** 本地日（YYYY-MM-DD）：由主进程跨天广播更新，页面据此换天，不再各自轮询 */
    dayKey: localDayKey() as string
  }),

  getters: {
    isFocusing: (s) => s.snapshot?.state === 'focusing' || s.snapshot?.state === 'paused',
    inBreak: (s) => s.snapshot?.state === 'break' || s.snapshot?.state === 'long-break',
    bearMood(): 'idle' | 'focus' | 'rest' | 'doubt' {
      const st = this.snapshot?.state ?? 'idle'
      if (st === 'focusing') return 'focus'
      if (st === 'paused') return 'doubt'
      if (st === 'break' || st === 'long-break') return 'rest'
      return 'idle'
    }
  },

  actions: {
    async loadAll() {
      const [settings, subjects, today, all] = await Promise.all([
        api.getSettings(),
        api.listSubjects(),
        api.listToday(),
        api.listTasks()
      ])
      this.settings = settings
      this.subjects = subjects
      this.todayTasks = today
      this.allTasks = all
      this.snapshot = await api.snapshot()
      await this.loadWeek()
    },

    /** 本周科目目标进度（无目标时 rows 为空） */
    async loadWeek() {
      const wk = await api.statsWeek()
      this.weekRows = wk.rows
      this.weekStart = wk.weekStart
    },

    async refreshTasks() {
      const [today, all] = await Promise.all([api.listToday(), api.listTasks()])
      this.todayTasks = today
      this.allTasks = all
    },

    async patchSettings(patch: Partial<AppSettings>) {
      this.settings = await api.patchSettings(patch)
      // 周目标可能在设置里被改过，顺手刷新
      await this.loadWeek()
    },

    say(kind: BearBubble['kind'], message: string, ttl = 4200) {
      this.bubble = { kind, message, at: Date.now() }
      if (this.bubbleTimer) clearTimeout(this.bubbleTimer)
      this.bubbleTimer = setTimeout(() => (this.bubble = null), ttl)
    },

    playChime(kind: 'start' | 'done' | 'break-end') {
      if (!this.settings.soundEnabled) return
      try {
        const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
        const ctx = new Ctx()
        const notes = kind === 'done' ? [523, 659, 784] : kind === 'start' ? [523] : [659, 523]
        notes.forEach((freq, i) => {
          const osc = ctx.createOscillator()
          const gain = ctx.createGain()
          osc.type = 'sine'
          osc.frequency.value = freq
          gain.gain.setValueAtTime(0.001, ctx.currentTime + i * 0.18)
          gain.gain.exponentialRampToValueAtTime(0.2, ctx.currentTime + i * 0.18 + 0.02)
          gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.18 + 0.35)
          osc.connect(gain).connect(ctx.destination)
          osc.start(ctx.currentTime + i * 0.18)
          osc.stop(ctx.currentTime + i * 0.18 + 0.4)
        })
        setTimeout(() => void ctx.close(), 1600)
      } catch {
        /* 音频不可用时静默 */
      }
    },

    /** 订阅主进程事件（App 挂载时调用一次） */
    listen() {
      onPcEvent((e) => {
        switch (e.type) {
          case 'snapshot': {
            const s = e.data as PomodoroSnapshot
            const prevState = this.lastSnapshotState
            this.snapshot = s
            if (prevState !== 'focusing' && prevState !== 'paused' && s.state === 'focusing') this.playChime('start')
            if (prevState !== 'break' && prevState !== 'long-break' && (s.state === 'break' || s.state === 'long-break')) {
              this.playChime('done')
            }
            if ((prevState === 'break' || prevState === 'long-break') && s.state === 'idle') {
              this.playChime('break-end')
            }
            this.lastSnapshotState = s.state
            /* 每日目标达成庆祝（只庆祝一次：跨过阈值沿） */
            const goal = this.settings.dailyGoalPomodoros ?? 0
            const prev = this.prevCompletedToday
            if (goal > 0 && prev !== null && prev < goal && s.completedToday >= goal) {
              this.say('cheer', `🎉 今日目标 ${goal} 个番茄达成！小熊为你鼓掌～`, 6000)
            }
            if (prev !== null && s.completedToday !== prev) void this.loadWeek() // 今日页周目标 chips 实时更新
            this.prevCompletedToday = s.completedToday
            break
          }
          case 'bear': {
            const d = e.data as { kind: BearBubble['kind']; message: string }
            this.say(d.kind, d.message, d.kind === 'remind' || d.kind === 'away-ask' ? 6000 : 4200)
            break
          }
          case 'shield': {
            const d = e.data as { action: 'show' | 'hide'; processName?: string }
            this.shieldProcess = d.action === 'show' ? (d.processName ?? '') : ''
            break
          }
          case 'settings-changed':
            this.settings = e.data as AppSettings
            break
          case 'tasks-changed':
            void this.refreshTasks()
            break
          case 'day-changed': {
            const d = e.data as { dayKey: string }
            this.dayKey = d.dayKey
            /* 换天：今日待办要按新的 today_date 重取，周进度也要跟着换周（周一零点） */
            void this.refreshTasks()
            void this.loadWeek()
            break
          }
          case 'note-added': {
            const d = e.data as { content: string }
            this.say('info', `已速记：${d.content.slice(0, 24)}`)
            break
          }
          case 'rest-remind': {
            const d = e.data as RestRemindPayload
            this.say('remind', d.message, 6000)
            break
          }
        }
      })
    }
  }
})
